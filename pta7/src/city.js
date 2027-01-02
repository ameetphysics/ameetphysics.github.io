// Builds the city: ground, roads, rivers, blocks of buildings, street furniture, glow lights.
import * as THREE from 'three';
import { leafSSS } from './shading.js';
import { X_LINES, Z_LINES, SIDEWALK, roadHalf, allBlocks, firstBlocks, wasType, LOTS, lotAt, SCHUYLKILL, DELAWARE, BRIDGES_Z, BOUNDS, WATER_Y, colliders, seededRng, POI, ATMS } from './map.js';
import { dressWalls } from './shops.js';
import { SOLIDS } from './solids.js';
import { furnish } from './furniture.js';
import { buildStreets, curbDepth } from './streets.js';
import { PIERS, railOpen, riverColliders, riverHeight, inRiver } from './river.js';
import { facadeMaterial, groundMaterial, glowPointsMaterial, MAT, U, getLeaf } from './materials.js';
import { FACADE_STYLES as FS } from './textures.js';
import { Builder, G } from './kit.js';
import { buildLandmarks } from './landmarks.js';
import { rng } from './util.js';
import { Scatter } from './scatter.js';
import { markStill, drawWithin } from './still.js';

const r = seededRng;

// Split a city-wide InstancedMesh into square cells so the camera and the shadow pass only draw the cells they can see
// (one big InstancedMesh is always drawn in full). Shares the base vertex data; slices the per-instance attributes.
// Only for the facades: things that repeat by the thousand go through scatter.js, which also lowers detail with distance.
function chunked(scene, mesh, cell = 320) {
  const cells = new Map(), m = new THREE.Matrix4(), src = mesh.geometry;
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); const k = Math.floor(m.elements[12] / cell) + ',' + Math.floor(m.elements[14] / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  const g = new THREE.Group();
  for (const ids of cells.values()) {
    const geo = new THREE.BufferGeometry(); geo.setIndex(src.index);
    for (const [n, a] of Object.entries(src.attributes)) {
      if (!a.isInstancedBufferAttribute) { geo.setAttribute(n, a); continue; }
      const s = a.itemSize, arr = new Float32Array(ids.length * s); ids.forEach((id, j) => { for (let q = 0; q < s; q++) arr[j * s + q] = a.array[id * s + q]; }); geo.setAttribute(n, new THREE.InstancedBufferAttribute(arr, s));
    }
    const c = new THREE.InstancedMesh(geo, mesh.material, ids.length); const col = new THREE.Color();
    ids.forEach((id, j) => { mesh.getMatrixAt(id, m); c.setMatrixAt(j, m); if (mesh.instanceColor) { mesh.getColorAt(id, col); c.setColorAt(j, col); } });
    c.castShadow = mesh.castShadow; c.receiveShadow = mesh.receiveShadow; c.computeBoundingSphere(); c.matrixAutoUpdate = false; g.add(c);
  }
  scene.add(g); return g;
}

export function buildCity(scene, quality, progress = () => {}) {
  const city = { lamps: [], glow: [], updaters: [], trafficLights: [], parkedSpots: [], benches: [], crowdSpots: [], hoops: [], pretzels: [] };
  const blocks = allBlocks(), before = scene.children.length;
  // blocks that changed shape are dealt twice: once as they were, which only uses up the random numbers, and at the end as they are
  const laid = firstBlocks().concat(blocks.filter((b) => !lotAt(b.cx, b.cz) && wasType(b.cx, b.cz)).concat(blocks.filter((b) => lotAt(b.cx, b.cz))).map((b) => ({ ...b, own: true })));
  const own = rng(1020); let ghost = false;

  // ---------- zone map (2 m per pixel) ----------
  const ZW = Math.ceil((BOUNDS.x1 - BOUNDS.x0) / 2), ZH = Math.ceil((BOUNDS.z1 - BOUNDS.z0) / 2);
  const zc = document.createElement('canvas'); zc.width = ZW; zc.height = ZH; const zg = zc.getContext('2d');
  zg.fillStyle = 'rgb(0,0,0)'; zg.fillRect(0, 0, ZW, ZH);
  const zrect = (x0, z0, x1, z1, v) => { zg.fillStyle = `rgb(${v},0,0)`; zg.fillRect((x0 - BOUNDS.x0) / 2, (z0 - BOUNDS.z0) / 2, (x1 - x0) / 2, (z1 - z0) / 2); };
  const zpoly = (pts, v) => { zg.fillStyle = `rgb(${v},0,0)`; zg.beginPath(); pts.forEach(([x, z], i) => { const X = (x - BOUNDS.x0) / 2, Z = (z - BOUNDS.z0) / 2; i ? zg.lineTo(X, Z) : zg.moveTo(X, Z); }); zg.fill(); };
  const zcircle = (x, z, rad, v) => { zg.fillStyle = `rgb(${v},0,0)`; zg.beginPath(); zg.arc((x - BOUNDS.x0) / 2, (z - BOUNDS.z0) / 2, rad / 2, 0, 7); zg.fill(); };
  city.zone = { rect: zrect, poly: zpoly, circle: zcircle };

  // riverbanks and edge parks
  zrect(-690, BOUNDS.z0, -612, BOUNDS.z1, 1); // Schuylkill east bank park (Kelly Drive)
  zrect(-688, BOUNDS.z0, -676, BOUNDS.z1, 9); // stone bank edge
  zrect(-1000, BOUNDS.z0, -800, BOUNDS.z1, 0);
  zrect(712, BOUNDS.z0, 780, BOUNDS.z1, 7);   // Penn's Landing promenade
  zrect(BOUNDS.x0, 812, BOUNDS.x1, BOUNDS.z1, 0); zrect(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1, -812, 0);
  // Kelly Drive (road along the Schuylkill) as plain asphalt
  zrect(-640, -800, -626, 800, 5);
  // Parkway: diagonal boulevard LOVE Park -> Art Museum
  const pw = (k) => { const d = k / Math.SQRT2; return d; };
  zpoly([[-210, -190], [-190, -210], [-505, -525], [-525, -505]], 1);       // lawns
  zpoly([[-204, -196], [-196, -204], [-498, -506], [-506, -498]], 5);       // road (14 m)
  zcircle(-300, -300, 64, 5); zcircle(-300, -300, 34, 1);                   // Logan Circle
  zrect(-612, -698, -588, -502, 10); zrect(-612, -612, -502, -588, 10); // Art Museum hill replaces these streets
  zcircle(-512, -512, 30, 7);
  void pw;

  const facades = []; // {x,z,w,d,h,y,style,tint}
  const add = (x0, z0, x1, z1, h, style, tint = [1, 1, 1], y = 0, collide = true) => {
    const f = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h, y, style, tint }; facades.push(f); if (ghost) { f.ghost = true; return f; }
    if (collide) colliders.add({ x0, z0, x1, z1, h: h + y, kind: 'bldg' });
    return f;
  };
  add.was = (...a) => { const k = ghost; ghost = true; const f = add(...a); ghost = k; return f; };
  city.addFacade = add;
  const props = new Builder(), spare = new Builder();

  // tints
  const brickTints = [[1, 1, 1], [1.06, 0.95, 0.9], [0.9, 0.88, 0.86], [1.1, 1.02, 0.95], [0.95, 0.85, 0.8]];
  const paintTints = [[1, 1, 1], [1.15, 1.05, 0.9], [0.85, 0.95, 1.1], [1.1, 0.95, 0.95], [0.95, 1.08, 0.95]];
  const T = (arr, q = r) => q.pick(arr);

  // rows of narrow houses along each edge of a lot rect
  function rowhouses(rc, { minW = 5, maxW = 6.5, depth = 13, h0 = 9, h1 = 12, styles = [FS.rowhouse], storefront = 0, sides = 'nsew', r = seededRng }) {
    const out = [];
    const edge = (axis, fixed, a0, a1, dir) => {
      let a = a0;
      while (a < a1 - minW * 0.8) {
        const w = Math.min(r.range(minW, maxW), a1 - a); const h = r.range(h0, h1);
        const st = storefront && r() < storefront ? FS.painted : r.pick(styles);
        const tint = st === FS.painted ? T(paintTints, r) : T(brickTints, r); let f;
        if (axis === 'x') f = add(a, dir > 0 ? fixed : fixed - depth, a + w, dir > 0 ? fixed + depth : fixed, h, st, tint);
        else f = add(dir > 0 ? fixed : fixed - depth, a, dir > 0 ? fixed + depth : fixed, a + w, h, st, tint);
        if (r !== seededRng) { f.seed = r() * 100; f.own = true; }
        out.push({ axis, a, w, h, fixed, dir });
        a += w;
      }
    };
    if (sides.includes('n')) edge('x', rc.z0, rc.x0, rc.x1, 1);
    if (sides.includes('s')) edge('x', rc.z1, rc.x0, rc.x1, -1);
    if (sides.includes('w')) edge('z', rc.x0, rc.z0 + depth, rc.z1 - depth, 1);
    if (sides.includes('e')) edge('z', rc.x1, rc.z0 + depth, rc.z1 - depth, -1);
    return out;
  }
  function midrise(rc, opts = {}) {
    const n = r.int(2, 3), w = (rc.x1 - rc.x0) / n;
    for (let i = 0; i < n; i++) {
      const x0 = rc.x0 + i * w, h = r.range(opts.h0 || 16, opts.h1 || 44);
      const st = r.pick(opts.styles || [FS.stone, FS.deco, FS.rowhouse, FS.stone]);
      add(x0, rc.z0, x0 + w, rc.z0 + 26, h, st, T(brickTints));
      add(x0, rc.z1 - 26, x0 + w, rc.z1, r.range(opts.h0 || 16, opts.h1 || 44), r.pick(opts.styles || [FS.stone, FS.deco, FS.rowhouse]), T(brickTints));
    }
    add(rc.x0, rc.z0 + 26, rc.x0 + 24, rc.z1 - 26, r.range(14, 30), FS.stone, T(brickTints));
    add(rc.x1 - 24, rc.z0 + 26, rc.x1, rc.z1 - 26, r.range(14, 30), FS.rowhouse, T(brickTints));
  }
  function towers(rc, cx, cz) {
    const tall = Math.max(0, 1 - Math.hypot(cx + 120, cz + 30) / 420); // skyline peaks near 17th & Market
    const n = r.int(1, 2);
    if (n === 1 || tall > 0.5) {
      const h = 40 + tall * r.range(120, 240) + r.range(0, 40);
      const inset = r.range(4, 12);
      const st = r.pick([FS.glass, FS.deco, FS.glass, FS.stone]);
      add(rc.x0 + inset, rc.z0 + inset, rc.x1 - inset, rc.z1 - inset, h, st, [1, 1, 1]);
      add(rc.x0, rc.z0, rc.x1, rc.z1, 9, FS.deco, [1, 1, 1], 0, true); // podium (shopfronts)
      // setback crown
      if (h > 120) {
        const s = (rc.x1 - rc.x0 - 2 * inset) * 0.28;
        const ch = r.range(12, 30), sh = r.range(20, 50);
        add(rc.x0 + inset + s, rc.z0 + inset + s, rc.x1 - inset - s, rc.z1 - inset - s, ch, st, [1, 1, 1], h, false);
        if (r() < 0.6) (ghost ? spare : props).add('metal', G.cone((rc.x1 - rc.x0 - 2 * inset - 2 * s) * 0.7, sh, 4), '#8fb0d0', { pos: [cx, h + ch + sh / 2, cz], rot: [0, Math.PI / 4, 0] });
      }
    } else {
      const w = (rc.x1 - rc.x0) / 2;
      for (let i = 0; i < 2; i++) add(rc.x0 + i * w + 2, rc.z0 + 2, rc.x0 + (i + 1) * w - 2, rc.z1 - 2, 30 + tall * r.range(40, 130), r.pick([FS.glass, FS.deco, FS.stone]), [1, 1, 1]);
    }
  }

  // ---------- blocks ----------
  for (const b of laid) {
    const rc = b.rect, { cx, cz } = b; ghost = !!b.ghost; if (b.own) zrect(rc.x0, rc.z0, rc.x1, rc.z1, 0);
    switch (b.type) {
      case 'lombard': rowhouses(rc, { styles: [FS.rowhouse, FS.rowhouse, FS.colonial], h0: 10.4, h1: 14, minW: 4.3, maxW: 5.6, depth: 11, r: own }); zrect(rc.x0 + 14, rc.z0 + 14, rc.x1 - 14, rc.z1 - 14, 1); break; // sizes as mapped in OpenStreetMap
      case 'richies': { const q = { styles: [FS.rowhouse, FS.rowhouse, FS.painted], depth: 13, r: own }; rowhouses(rc, { ...q, sides: 'nse' }); rowhouses({ ...rc, z1: -747.3 }, { ...q, sides: 'w' }); zrect(rc.x0 + 17, rc.z0 + 14, rc.x1 - 14, rc.z1 - 14, 4); break; } // around Richie's Cafe (places.js)
      case 'magicgardens': { const q = { styles: [FS.painted, FS.mosaic, FS.rowhouse], h0: 9, h1: 13, r: own }, out = rowhouses({ ...rc, x1: 164.6 }, { ...q, storefront: 0.8, sides: 'n' }).concat(rowhouses(rc, { ...q, sides: 'swe' })); (city.southSt ||= []).push(...out.filter((o) => o.axis === 'x').map((o) => ({ ...o, cx, cz }))); break; }
      case 'northbroad': zrect(rc.x0, rc.z0, rc.x1, rc.z1, 1); break;
      case 'tower': towers(rc, cx, cz); break;
      case 'midrise': midrise(rc); break;
      case 'rowhouse': {
        const south = cz > 550;
        rowhouses(rc, { styles: south ? [FS.rowhouse, FS.painted, FS.rowhouse] : [FS.rowhouse, FS.rowhouse, FS.painted], storefront: 0.12, sides: 'ns' + (r() < 0.6 ? 'ew' : '') });
        zrect(rc.x0 + 14, rc.z0 + 14, rc.x1 - 14, rc.z1 - 14, r() < 0.5 ? 4 : 0);
        break;
      }
      case 'colonial': rowhouses(rc, { styles: [FS.colonial, FS.colonial, FS.rowhouse], h0: 10, h1: 13, minW: 6, maxW: 8, depth: 15 }); zrect(rc.x0 + 16, rc.z0 + 16, rc.x1 - 16, rc.z1 - 16, 1); break;
      case 'oldcity': rowhouses(rc, { styles: [FS.warehouse, FS.colonial, FS.rowhouse], h0: 12, h1: 22, minW: 8, maxW: 14, depth: 20 }); break;
      case 'warehouse': {
        const w = (rc.x1 - rc.x0) / 2;
        add(rc.x0, rc.z0, rc.x0 + w - 3, rc.z1, r.range(12, 24), FS.warehouse, T(brickTints));
        add(rc.x0 + w + 3, rc.z0, rc.x1, rc.z0 + 34, r.range(10, 20), FS.warehouse, T(brickTints));
        rowhouses({ x0: rc.x0 + w + 3, x1: rc.x1, z0: rc.z1 - 14, z1: rc.z1 }, { sides: 's', styles: [FS.rowhouse, FS.painted] });
        break;
      }
      case 'southst': {
        const out = rowhouses(rc, { styles: [FS.painted, FS.mosaic, FS.painted, FS.rowhouse], h0: 9, h1: 14, minW: 6, maxW: 9, depth: 14, storefront: 0.8, sides: 'nsew', r: b.own ? own : r }); if (b.ghost) break;
        city.southSt = city.southSt || []; city.southSt.push(...out.filter(o => (o.axis === 'x')).map(o => ({ ...o, cx, cz })));
        break;
      }
      case 'parkside': {
        // trimmed block: only the half away from the diagonal
        const awayNE = cx > cz; // block is north-east of the diagonal
        if (awayNE) { add(rc.x0 + 30, rc.z0, rc.x1, rc.z0 + 30, r.range(20, 60), r.pick([FS.stone, FS.deco]), [1, 1, 1]); }
        else { add(rc.x0, rc.z1 - 30, rc.x1 - 30, rc.z1, r.range(20, 60), r.pick([FS.stone, FS.deco]), [1, 1, 1]); }
        zpoly(awayNE ? [[rc.x0, rc.z1], [rc.x1, rc.z1], [rc.x0, rc.z0]] : [[rc.x1, rc.z0], [rc.x1, rc.z1], [rc.x0, rc.z0]], 1);
        break;
      }
      case 'parkway': case 'park': case 'museumback': zrect(rc.x0 - 0, rc.z0, rc.x1, rc.z1, 1); break;
      case 'rittenhouse': break;
      case 'gas': {
        zrect(rc.x0, rc.z0, rc.x1, rc.z1, 5);
        add(rc.x0 + 4, rc.z0 + 4, rc.x0 + 26, rc.z0 + 18, 5, FS.painted, [1.2, 1.1, 1]);
        props.box('vc', 22, 0.8, 14, '#c8201e', b.cx, 6, b.cz, 0); props.box('emissive', 22.2, 0.3, 14.2, '#ffe9b0', b.cx, 5.5, b.cz, 0);
        for (const dx of [-6, 6]) { props.box('vc', 0.5, 5.6, 0.5, '#ddd', b.cx + dx, 2.8, b.cz - 6, 0); props.box('vc', 0.5, 5.6, 0.5, '#ddd', b.cx + dx, 2.8, b.cz + 6, 0); props.box('vc', 1, 1.6, 0.7, '#2a6fcf', b.cx + dx, 0.8, b.cz, 0); }
        break;
      }
      case 'plaza': {
        const away = 46;
        const sx = Math.sign(cx), sz = Math.sign(cz);
        // buildings only on the outer L of the block
        const ox0 = sx > 0 ? Math.max(rc.x0, away) : rc.x0, ox1 = sx > 0 ? rc.x1 : Math.min(rc.x1, -away);
        const oz0 = sz > 0 ? Math.max(rc.z0, away) : rc.z0, oz1 = sz > 0 ? rc.z1 : Math.min(rc.z1, -away);
        if (sz > 0) add(ox0, rc.z1 - 26, ox1, rc.z1, r.range(60, 140), r.pick([FS.glass, FS.deco]), [1, 1, 1]); else add(ox0, rc.z0, ox1, rc.z0 + 26, r.range(60, 140), r.pick([FS.glass, FS.deco]), [1, 1, 1]);
        if (sx > 0) add(rc.x1 - 22, oz0, rc.x1, oz1, r.range(30, 70), FS.stone, [1, 1, 1]); else add(rc.x0, oz0, rc.x0 + 22, oz1, r.range(30, 70), FS.stone, [1, 1, 1]);
        zrect(rc.x0, rc.z0, rc.x1, rc.z1, 3);
        break;
      }
      default: break; // special landmark blocks are filled by buildLandmarks
    }
  }
  ghost = false;
  progress(0.45, 'Laying brick in Society Hill…');

  // Backdrop: rowhouse fringe beyond the north/south boundary streets + west bank University City
  for (let x = -600; x < 700; x += 100) {
    rowhouses({ x0: x + 12, x1: x + 88, z0: -880, z1: -812 }, { sides: 's', styles: [FS.rowhouse, FS.painted] });
    rowhouses({ x0: x + 12, x1: x + 88, z0: 812, z1: 880 }, { sides: 'n', styles: [FS.rowhouse, FS.painted] });
    add(x + 12, -900, x + 88, -880, 14, FS.rowhouse); add(x + 12, 880, x + 88, 900, 14, FS.rowhouse);
  }
  for (let z = -800; z < 800; z += 100) {
    const isBridge = (zz) => BRIDGES_Z.some(b => Math.abs(zz - b) < 20);
    for (let k = 0; k < 2; k++) {
      const z0 = z + 12 + k * 40, z1 = z0 + 32; if (isBridge(z0) || isBridge(z1)) continue;
      ghost = z1 > -306 && z0 < -28; // 30th Street Station and Cira Centre stand here
      add(-985, z0, -930, z1, r.range(18, 70), r.pick([FS.glass, FS.stone, FS.deco, FS.rowhouse]));
      add(-920, z0, -805, z1, r.range(10, 30), r.pick([FS.stone, FS.rowhouse, FS.warehouse])); ghost = false;
    }
  }
  // invisible boundary walls
  colliders.add({ x0: BOUNDS.x0 - 10, z0: BOUNDS.z0 - 10, x1: BOUNDS.x1 + 10, z1: BOUNDS.z0, h: 99 });
  colliders.add({ x0: BOUNDS.x0 - 10, z0: BOUNDS.z1, x1: BOUNDS.x1 + 10, z1: BOUNDS.z1 + 10, h: 99 });
  colliders.add({ x0: BOUNDS.x0 - 10, z0: BOUNDS.z0, x1: BOUNDS.x0, z1: BOUNDS.z1, h: 99 });

  // ---------- landmarks ----------
  buildLandmarks(scene, city, { add, props, zrect, zpoly, zcircle, r });
  for (const f of facades) f.seed ??= r() * 100; // the building's number: it picks the windows, doors and shops
  const dealt = facades.splice(0); facades.push(...dealt.filter((f) => !f.ghost));
  progress(0.6, 'Polishing the LOVE sculpture…');

  // ---------- zone texture ----------
  // canvas shapes are anti-aliased, which leaves in-between zone ids along their edges (stray patches of cobble,
  // brick or dirt); snap every pixel that no neighbor agrees with to its most common neighbor value
  {
    const id = zg.getImageData(0, 0, ZW, ZH), d = id.data, src = new Uint8Array(ZW * ZH);
    for (let i = 0; i < ZW * ZH; i++) src[i] = d[i * 4];
    const cnt = new Uint8Array(256);
    for (let y = 1; y < ZH - 1; y++) for (let x = 1; x < ZW - 1; x++) {
      const i = y * ZW + x, v = src[i]; let same = 0;
      const nb = [i - 1, i + 1, i - ZW, i + ZW, i - ZW - 1, i - ZW + 1, i + ZW - 1, i + ZW + 1];
      for (const j of nb) if (src[j] === v) same++;
      if (same >= 2) continue;
      let best = v, bc = 0; for (const j of nb) { const c = ++cnt[src[j]]; if (c > bc) { bc = c; best = src[j]; } }
      for (const j of nb) cnt[src[j]] = 0;
      d[i * 4] = best;
    }
    for (const l of LOTS) for (let y = Math.ceil((l.iz0 - BOUNDS.z0) / 2); y < (l.iz1 - BOUNDS.z0) / 2; y++) for (let x = Math.ceil((l.ix0 - BOUNDS.x0) / 2); x < (l.ix1 - BOUNDS.x0) / 2; x++) { // streets that a lot closes (see groundMaterial)
      const lx = Math.round((BOUNDS.x0 + x * 2 + 1) / 100) * 100, lz = Math.round((BOUNDS.z0 + y * 2 + 1) / 100) * 100; d[(y * ZW + x) * 4 + 1] = (lx > l.x0 && lx < l.x1 ? 1 : 0) + (lz > l.z0 && lz < l.z1 ? 2 : 0);
    }
    zg.putImageData(id, 0, 0);
  }
  const zoneTex = new THREE.CanvasTexture(zc); zoneTex.magFilter = zoneTex.minFilter = THREE.NearestFilter; zoneTex.generateMipmaps = false; zoneTex.colorSpace = THREE.NoColorSpace;
  city.zoneCanvas = zc;

  // ---------- ground ----------
  const gmat = groundMaterial(zoneTex);
  buildStreets(scene, gmat, MAT.vc); scene.traverse((o) => { if (o.material === gmat && !o.renderOrder) o.renderOrder = 1; }); // ground after the things standing on it
  // river walls
  const wallB = new Builder();
  for (const [x, s] of [[SCHUYLKILL.x1, 1], [SCHUYLKILL.x0, -1], [DELAWARE.x0, 1]]) {
    wallB.box('vc', 2, 4, BOUNDS.z1 - BOUNDS.z0 + 80, '#6e645a', x + s * -1, -2, 0, 0);
  }
  // bridges over the Schuylkill
  for (const z of BRIDGES_Z) {
    const half = roadHalf('z', z) + SIDEWALK;
    // deck is part of the walkable surface (heightAt returns 0 on bridges)
    const g = new THREE.PlaneGeometry(SCHUYLKILL.x1 - SCHUYLKILL.x0 + 4, half * 2); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, gmat); m.renderOrder = 1; m.position.set((SCHUYLKILL.x0 + SCHUYLKILL.x1) / 2, 0.02, z); m.receiveShadow = true; scene.add(m);
    wallB.box('vc', SCHUYLKILL.x1 - SCHUYLKILL.x0 + 4, 0.46, half * 2, '#8a7a68', (SCHUYLKILL.x0 + SCHUYLKILL.x1) / 2, -0.25, z); // slim enough for a small boat to pass under
    for (const s of [-1, 1]) {
      wallB.box('vc', SCHUYLKILL.x1 - SCHUYLKILL.x0 + 4, 1.1, 0.6, '#b8a58e', (SCHUYLKILL.x0 + SCHUYLKILL.x1) / 2, 0.55, z + s * (half - 0.3));
      colliders.add({ x0: SCHUYLKILL.x0 - 2, x1: SCHUYLKILL.x1 + 2, z0: z + s * half - (s > 0 ? 0 : 0.8), z1: z + s * half + (s > 0 ? 0.8 : 0), h: 1.1, y0: -0.5 });
      for (let x = SCHUYLKILL.x0 + 10; x < SCHUYLKILL.x1; x += 20) { wallB.box('vc', 0.4, 4, 0.4, '#2a2a2a', x, 2, z + s * (half - 0.3)); city.lamps.push({ x, y: 4.2, z: z + s * (half - 0.3) }); }
    }
    for (const x of PIERS) { wallB.box('vc', 3, 7, half * 2 - 2, '#7a6a58', x, -3.98, z); wallB.box('vc', 4.6, 0.3, half * 2 - 1, '#93836f', x, -0.62, z); }
  }
  // river colliders (can't drive into the water except at edges where there are no bridges)
  riverColliders(colliders);
  // railings along Penn's Landing / Kelly Drive: the water's collider starts at the rail
  { const b = new Builder(), k = '#23272a', rails = []; for (const y of [0.18, 1.08]) b.add('a', G.box(0.06, 0.05, 4), k, { pos: [0, y, 0] }); b.add('a', G.box(0.09, 0.05, 4), k, { pos: [0, 1.12, 0] }); b.add('a', G.box(0.1, 1.2, 0.1), k, { pos: [0, 0.6, -1.95] }); b.add('a', G.sphere(0.075, 8, 6), k, { pos: [0, 1.24, -1.95] }); for (let i = 1; i < 26; i++) b.add('a', G.box(0.022, 0.9, 0.022), k, { pos: [0, 0.63, -1.95 + i * 0.156] });
    for (let z = BOUNDS.z0; z < BOUNDS.z1; z += 4) { const rail = (x) => { colliders.add({ x0: x - 0.08, x1: x + 0.08, z0: z, z1: z + 4, h: 0.8, kind: 'water', rail: rails.length + 1 }); rails.push([x, z + 2]); }; if (!railOpen('d', z + 2)) rail(DELAWARE.x0 - 1.5); if (!railOpen('e', z + 2) && !BRIDGES_Z.some((v) => Math.abs(z - v) < 14)) rail(SCHUYLKILL.x1 + 1.5); }
    const im = new THREE.InstancedMesh(b.merge(b.parts.a), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 }), rails.length), m = new THREE.Matrix4(); rails.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, 0, z))); im.receiveShadow = true;
    const far = new Builder(); for (const y of [0.18, 1.1]) far.add('a', G.box(0.07, 0.07, 4), k, { pos: [0, y, 0] }); far.add('a', G.box(0.1, 1.2, 0.1), k, { pos: [0, 0.6, -1.95] }); for (let i = 1; i < 5; i++) far.add('a', G.box(0.03, 0.9, 0.05), k, { pos: [0, 0.63, -1.95 + i * 0.8] });
    const lo = far.merge(far.parts.a); city.rails = new Scatter(scene, im, [{ to: 30, shadow: true }, { to: 90, geo: lo, shadow: true }, { to: 380, geo: lo }]); }
  scene.add(drawWithin(wallB.build({ ...MAT, vc: MAT.grain }), 330));

  // ---------- facade instanced mesh ----------
  const fm = facadeMaterial();
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const inst = new THREE.InstancedMesh(box, fm, facades.length);
  const aStyle = new Float32Array(facades.length), aTint = new Float32Array(facades.length * 3), aSeed = new Float32Array(facades.length);
  const m4 = new THREE.Matrix4();
  facades.forEach((f, i) => {
    // box geometry spans y in [0,1]; but the facade shader expects position.y in [-0.5,0.5]: we pre-translate, so compensate via shader using (position.y+0.5) -> we offset below
    m4.makeScale(f.w, f.h, f.d).setPosition(f.x, f.y, f.z);
    inst.setMatrixAt(i, m4);
    aStyle[i] = f.style; aTint.set(f.tint, i * 3); aSeed[i] = f.seed;
  });
  box.setAttribute('aStyle', new THREE.InstancedBufferAttribute(aStyle, 1));
  box.setAttribute('aTint', new THREE.InstancedBufferAttribute(aTint, 3));
  box.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 1));
  // shader uses position in [-0.5,0.5]; shift geometry back and move instances up instead
  box.translate(0, -0.5, 0);
  facades.forEach((f, i) => { m4.makeScale(f.w, f.h, f.d).setPosition(f.x, f.y + f.h / 2, f.z); inst.setMatrixAt(i, m4); });
  inst.castShadow = true; inst.receiveShadow = true; inst.computeBoundingSphere();
  chunked(scene, inst);
  city.facadeCount = facades.length; city.facades = facades;

  city.dress = dressWalls(scene, facades, MAT, (x, z) => heightAt(x, z) < 0.2 && !colliders.query(x, z, 0.5).some((c) => c.kind === 'bldg' && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1));

  // cornices on short buildings + rooftop clutter
  const roofs = new Builder(), junk = new Builder();
  for (const f of dealt) {
    const corn = f.ghost ? junk : roofs;
    if (f.h < 16 && f.y === 0 && (f.style === FS.rowhouse || f.style === FS.painted || f.style === FS.colonial)) corn.box('vc', f.w + 0.5, 0.7, f.d + 0.5, f.style === FS.colonial ? '#efe6d2' : '#5b3a2a', f.x, f.h - 0.1, f.z);
    else if (f.own) continue;
    else if (f.h > 18 && r() < 0.25 && f.y === 0) { corn.box('vc', 3, 2, 3, '#7f7a72', f.x + r.range(-f.w / 4, f.w / 4), f.h + 1, f.z + r.range(-f.d / 4, f.d / 4)); }
    if (!f.own && f.h > 14 && f.h < 40 && r() < 0.06) { // wooden water tower
      const x = f.x + r.range(-f.w / 4, f.w / 4), z = f.z + r.range(-f.d / 4, f.d / 4);
      corn.add('wood', G.cyl(2, 2, 3.5, 10), '#8a6244', { pos: [x, f.h + 4.6, z] }); corn.add('vc', G.cone(2.3, 1.6, 10), '#3a2a20', { pos: [x, f.h + 7.2, z] });
      for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) corn.box('vc', 0.2, 3, 0.2, '#3a3a3a', x + dx, f.h + 1.5, z + dz);
    }
  }
  scene.add(drawWithin(roofs.build({ ...MAT, vc: MAT.grain }, { shadows: false }), 600));
  progress(0.7, 'Planting trees on the Parkway…');

  // ---------- street furniture ----------
  const real = { lampPosts: [], treesAt: [], hydrants: [] }, { lampPosts, treesAt, hydrants } = real, tlights = [];
  for (const b of laid) {
    const rc = b.rect, t = b.type, r = b.own ? own : seededRng, { lampPosts, treesAt, hydrants } = b.ghost ? { lampPosts: [], treesAt: [], hydrants: [] } : real;
    const skipFurn = ['artmuseum', 'museumback'].includes(t);
    if (skipFurn) continue;
    // lamps & trees along north/south sidewalks
    const sides = [
      { z: rc.z0 - SIDEWALK + 1, ax: 'x', a0: rc.x0, a1: rc.x1 }, { z: rc.z1 + SIDEWALK - 1, ax: 'x', a0: rc.x0, a1: rc.x1 },
      { x: rc.x0 - SIDEWALK + 1, ax: 'z', a0: rc.z0, a1: rc.z1 }, { x: rc.x1 + SIDEWALK - 1, ax: 'z', a0: rc.z0, a1: rc.z1 },
    ];
    for (const s of sides) {
      for (let a = s.a0 + 8; a < s.a1 - 4; a += 24) {
        const x = s.ax === 'x' ? a : s.x, z = s.ax === 'x' ? s.z : a;
        if (Math.abs(x) < 50 && Math.abs(z) < 50) continue;
        lampPosts.push(b.own ? { x, z, ry: s.ax === 'x' ? Math.PI / 2 : 0 } : { x, z });
        if (['lombard', 'colonial', 'rittenhouse', 'tower', 'midrise', 'parkside', 'plaza', 'oldcity'].includes(t) && r() < 0.55) treesAt.push({ x: s.ax === 'x' ? a + 12 : x, z: s.ax === 'x' ? z : a + 12, s: r.range(0.8, 1.15) });
        if (r() < 0.08) hydrants.push({ x: s.ax === 'x' ? a + 6 : x, z: s.ax === 'x' ? z : a + 6 });
      }
    }
    if (t === 'rowhouse' && r() < 0.5) for (let i = 0; i < 4; i++) treesAt.push({ x: r.range(rc.x0 + 18, rc.x1 - 18), z: r.range(rc.z0 + 18, rc.z1 - 18), s: r.range(0.9, 1.3) });
    if (t === 'parkway' || t === 'park' || t === 'parkside') for (let i = 0; i < 18; i++) { const x = r.range(rc.x0, rc.x1), z = r.range(rc.z0, rc.z1); if (Math.abs(x - z) > 26 || t !== 'parkway') treesAt.push({ x, z, s: r.range(1, 1.5) }); }
    if (t === 'rittenhouse' && b.own) { for (let i = 0; i < 84; i++) { const x = r.range(rc.x0 + 3, rc.x1 - 3), z = r.range(rc.z0 + 3, rc.z1 - 3), u = x - b.cx, v = z - b.cz, d = Math.hypot(u, v); if (d > 28 && Math.abs(d - 59.5) > 4 && Math.abs(Math.abs(u) - Math.abs(v)) > 6) treesAt.push({ x, z, s: r.range(1.1, 1.6) }); } continue; }
    if (t === 'rittenhouse') for (let i = 0; i < 26; i++) { const x = r.range(rc.x0 + 3, rc.x1 - 3), z = r.range(rc.z0 + 3, rc.z1 - 3); if (Math.hypot(x - b.cx, z - b.cz) > 18) treesAt.push({ x, z, s: r.range(1.1, 1.6) }); }
  }
  treesAt.push(...(city.treeSpots || []));
  // Parkway: flags & trees along the diagonal
  for (let k = 204; k < 500; k += 18) for (const s of [-1, 1]) { const x = -k + s * 11 / Math.SQRT2 * 1.0, z = -k - s * 11 / Math.SQRT2; treesAt.push({ x: x - s * 3, z: z + s * 3, s: 1.2 }); }
  // Kelly Drive trees
  for (let z = -780; z < 780; z += 22) if (!BRIDGES_Z.some(b => Math.abs(z - b) < 20)) { treesAt.push({ x: -655 + r.range(-8, 8), z, s: r.range(1.1, 1.5) }); lampPosts.push({ x: -644, z: z + 11 }); }
  for (let z = -780; z < 780; z += 30) { lampPosts.push({ x: 716, z }); if (r() < 0.5) treesAt.push({ x: 740, z: z + 15, s: 1.1 }); }

  // Trees: tapered trunk with limbs + a canopy of ~40 alpha-tested leaf-spray cards. Card normals point away from the
  // canopy center so the crown shades like a soft volume, and inner cards are darkened as cheap self-occlusion.
  const trunkGeo = (() => {
    const b = new Builder();
    b.add('a', G.cyl(0.14, 0.26, 4.4, 9), '#4b3a2c', { pos: [0, 2.2, 0] });
    b.add('a', G.cyl(0.26, 0.34, 0.35, 9), '#3e3024', { pos: [0, 0.17, 0] });
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4; b.add('a', G.cyl(0.05, 0.11, 2.4, 6), '#4b3a2c', { pos: [Math.cos(a) * 0.55, 3.9, Math.sin(a) * 0.55], rot: [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75] }); }
    return b.merge(b.parts.a);
  })();
  const canopyGeo = (per, grow) => {
    const P = [], Nn = [], UV = [], C = [], I = [];
    // seven overlapping clumps of small leaf sprays: a broken outline, gaps you can see sky through, dark hollows inside
    const cr = rng(911), q = new THREE.Quaternion(), e = new THREE.Euler(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), d = new THREE.Vector3(), all = new THREE.Vector3(0, 5.2, 0);
    const clumps = [[0, 6.5, 0, 1.35], [1.35, 5.4, 0.5, 1.3], [-1.2, 5.6, 0.75, 1.25], [0.25, 5.3, -1.45, 1.3], [-0.95, 4.7, -0.85, 1.05], [0.75, 4.55, 1.3, 1.05], [0.1, 5.2, 0.1, 1.3]];
    clumps.forEach(([cx, cy, cz, cr0], ci) => { for (let i = 0; i < (ci === 6 ? per >> 1 : per); i++) {
      do d.set(cr() * 2 - 1, cr() * 2 - 1, cr() * 2 - 1); while (d.lengthSq() > 1 || d.lengthSq() < 0.01);
      const k = 0.5 + 0.5 * Math.cbrt(cr()); d.normalize(); const c = new THREE.Vector3(cx + d.x * cr0 * k, cy + d.y * cr0 * k * 0.82, cz + d.z * cr0 * k), sz = (1.05 + cr() * 0.8) * grow;
      e.set(cr() * Math.PI, cr() * Math.PI * 2, cr() * Math.PI); q.setFromEuler(e); ax.set(1, 0, 0).applyQuaternion(q).multiplyScalar(sz / 2); ay.set(0, 1, 0).applyQuaternion(q).multiplyScalar(sz / 2);
      const out = c.clone().sub(all);
      const ao = Math.min(1, out.length() / 2.3), shade = (0.36 + 0.5 * ao * ao + 0.2 * Math.max(0, d.y)) * (0.88 + cr() * 0.22), warm = cr() * 0.12, base = P.length / 3;
      for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { const X = c.x + ax.x * sx + ay.x * sy, Y = c.y + ax.y * sx + ay.y * sy, Z = c.z + ax.z * sx + ay.z * sy; P.push(X, Y, Z); const m = new THREE.Vector3(X - cx, (Y - cy) * 1.2, Z - cz).multiplyScalar(0.6 / cr0).add(new THREE.Vector3(X, Y - 5.1, Z).multiplyScalar(0.35)); m.y += 0.25; m.normalize(); Nn.push(m.x, m.y, m.z); UV.push(u, v); C.push(shade * (0.86 + warm), shade * 0.86, shade * 0.8); }
      I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    return g;
  };
  const leafMat = new THREE.MeshStandardMaterial({ map: getLeaf(), vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
  leafMat.onBeforeCompile = (sh) => { // light leaking through leaves: brighten back-lit cards a little
    // both sides of a leaf card use the crown's outward normal, so the crown shades as one soft volume
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.06;');
  };
  leafSSS(leafMat, 0.5);
  const trunks = new THREE.InstancedMesh(trunkGeo, MAT.vc, treesAt.length);
  const canopy = new THREE.InstancedMesh(canopyGeo(30, 1), leafMat, treesAt.length);
  const q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tc = new THREE.Color();
  treesAt.forEach((t, i) => {
    q.setFromAxisAngle(up, r() * 6.28); sv.set(t.s * r.range(0.9, 1.1), t.s * r.range(0.9, 1.12), t.s * r.range(0.9, 1.1)); pv.set(t.x, 0, t.z); m4.compose(pv, q, sv);
    trunks.setMatrixAt(i, m4); canopy.setMatrixAt(i, m4);
    tc.setRGB(r.range(0.82, 1.08), r.range(0.9, 1.08), r.range(0.75, 0.98)); canopy.setColorAt(i, tc);
    const tr = 0.3 * t.s; colliders.add({ x0: t.x - tr, x1: t.x + tr, z0: t.z - tr, z1: t.z + tr, h: 4, kind: 'tree' });
  });
  canopy.receiveShadow = true; trunks.receiveShadow = true;
  const tb = new Builder(); tb.add('a', new THREE.CylinderGeometry(0.13, 0.3, 4.6, 5, 1, true), '#463628', { pos: [0, 2.3, 0] }); const tl = tb.merge(tb.parts.a), cl = canopyGeo(9, 1.7), cf = canopyGeo(4, 2.5);
  new Scatter(scene, trunks, [{ to: 40, shadow: true }, { to: 120, geo: tl, shadow: true }, { to: 500, geo: tl }]);
  new Scatter(scene, canopy, [{ to: 40, shadow: true }, { to: 120, geo: cl, shadow: true }, { to: 260, geo: cl }, { to: 900, geo: cf }]);

  // Traffic lights at intersections (pole on each corner + 3-lamp head), state colors via instanceColor
  for (const x of X_LINES) for (const z of Z_LINES) {
    if (lotAt(x, z) || x === 700 || x === -600 || Math.abs(z) === 800) continue;
    const hx = roadHalf('x', x) + 1.2, hz = roadHalf('z', z) + 1.2;
    // NE corner faces southbound/northbound traffic, etc.: two poles per intersection
    tlights.push({ x: x + hx, z: z + hz, axis: 'x', ix: x, iz: z }); // serves northbound (on N–S street)
    tlights.push({ x: x - hx, z: z - hz, axis: 'z', ix: x, iz: z }); // serves eastbound
    tlights.push({ x: x - hx, z: z + hz, axis: 'z', ix: x, iz: z });
    tlights.push({ x: x + hx, z: z - hz, axis: 'x', ix: x, iz: z });
  }
  furnish(scene, city, { blocks: laid, lampPosts, hydrants, tlights, MAT, clear: (x, z) => curbDepth(x, z) === 0 && heightAt(x, z) < 0.05 && !(city.keepClear || []).some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) });
  city.tl = { list: tlights };

  // solids.js still lists the first versions of Seger Park and of the landmarks in places.js, which make their own colliders: those are skipped
  const gone = [[111, 191, 411, 479], [-100, 100, -100, 100], [400, 500, 100, 200], [200, 300, -800, -700], [-1010, -790, -60, -16], [-610, -540, -600, -530]];
  for (const [x0, x1, z0, z1, h] of SOLIDS) if (!gone.some(([a, b, c, d]) => x0 > a && x1 < b && z0 > c && z1 < d)) colliders.add({ x0, x1, z0, z1, h, kind: 'prop', ...(x0 < -787 && x1 > -690 ? { y0: -0.5 } : {}) }); // bridge parapets: boats pass below
  // ATMs
  const atm = new Builder();
  for (const a of ATMS) { atm.box('vc', 0.9, 1.7, 0.6, '#2a5aa8', a.x, 0.85, a.z); atm.box('emissive', 0.6, 0.4, 0.05, '#7fd0ff', a.x, 1.35, a.z - 0.31); atm.box('emissive', 0.6, 0.4, 0.05, '#7fd0ff', a.x, 1.35, a.z + 0.31); colliders.add({ x0: a.x - 0.45, x1: a.x + 0.45, z0: a.z - 0.3, z1: a.z + 0.3, h: 2, kind: 'atm' }); }
  scene.add(drawWithin(atm.build(MAT), 250));
  scene.add(drawWithin(props.build(MAT), 420));

  // ---------- glow points (lamps, string lights, neon bokeh) ----------
  const glow = city.glow; // {x,y,z,c:[r,g,b],s,day}
  for (const l of city.lamps) l.gi = glow.push({ x: l.x, y: l.y, z: l.z, c: [1.0, 0.72, 0.38], s: 1.7 }) - 1;
  const n = glow.length, gp = new Float32Array(n * 3), gc = new Float32Array(n * 3), gs = new Float32Array(n), gd = new Float32Array(n);
  glow.forEach((g, i) => { gp.set([g.x, g.y, g.z], i * 3); gc.set(g.c, i * 3); gs[i] = g.s; gd[i] = g.day || 0; });
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.setAttribute('size', new THREE.BufferAttribute(gs, 1)); gg.setAttribute('aDay', new THREE.BufferAttribute(gd, 1));
  const points = new THREE.Points(gg, glowPointsMaterial()); points.frustumCulled = false; points.renderOrder = 5;
  scene.add(points); city.glowPoints = points;

  // pooled real point lights placed at the nearest lamps at night (cheap "many lights" look)
  city.pool = [];
  for (let i = 0; i < quality.pointLights; i++) { const L = new THREE.PointLight(0xffb066, 0, 24, 1.6); scene.add(L); city.pool.push(L); }
  city.lightSources = city.lamps.concat(city.extraLights || []);
  city._poolT = 0;

  city.update = (dt, cam, night, time) => {
    U.uNight.value = night; U.uTime.value = time;
    MAT.lamp.emissiveIntensity = night * 3.5;
    for (const f of city.updaters) f(dt, time, night);
    city._poolT -= dt;
    if (city._poolT <= 0) {
      city._poolT = 0.25;
      const src = city.roomLights || city.lightSources; const best = [];
      for (const s of src) { if (s.off) continue; const d = (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2; if (d < 8000) best.push([d, s]); }
      best.sort((a, b) => a[0] - b[0]);
      city.pool.forEach((L, i) => { const s = best[i]?.[1]; if (s) { L.position.set(s.x, s.y - (s.k ? 0 : 0.5), s.z); L.userData.k = s.k || 0; L.color.setRGB(...(s.c || [1, 0.69, 0.4])); L.userData.on = 1; } else L.userData.on = 0; });
    }
    for (const L of city.pool) L.intensity = !L.userData.on ? 0 : L.userData.k || night * (L.userData.boost || 30);
  };
  markStill(scene, before);
  return city;
}

// Walkable height, down to the river bed (Art Museum plinth + steps, rotated 45° facing the Parkway). Values > 20 mean "solid".
const MC = { x: POI.artMuseum.x, z: POI.artMuseum.z };
export const floors = { under: null }; // the ground of a place built off the map (the subway sets it while you are down there)
export function heightAt(x, z) {
  if (z > 2000) return floors.under ? floors.under(x, z) : 0;
  if (inRiver(x)) return riverHeight(x, z) ?? 0;
  const dx = x - MC.x, dz = z - MC.z;
  if (dx * dx + dz * dz > 80 * 80) return -curbDepth(x, z);
  const u = (dx + dz) / Math.SQRT2, v = (dx - dz) / Math.SQRT2; // u: toward City Hall (SE), v: across
  const av = Math.abs(v);
  if (u > -38 && u < 5 && av < 34 && !(u > -16 && av < 14)) return 40;   // U-shaped museum building
  if (u > -40 && u < 15 && av < 38) return 10;                              // plinth / terrace
  if (u >= 15 && u < 45 && av < 15) return 10 * (1 - (u - 15) / 30);        // the steps
  return -curbDepth(x, z);
}
export const museumFrame = { ...MC };
