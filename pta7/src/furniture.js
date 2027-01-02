// Places everything that stands on the sidewalk and hands it to the props system, so all of it is solid and most of it breaks.
import * as THREE from 'three';
import { Props, GEO, KIND, LO } from './props.js';
import { Scatter } from './scatter.js';
import { colliders, SIDEWALK, roadHalf } from './map.js';
import { lightState } from './traffic.js';
import { rng } from './util.js';
import { G } from './kit.js';

const BUSY = new Set(['tower', 'midrise', 'plaza', 'oldcity', 'rittenhouse', 'colonial', 'mixed', 'chinatown', 'market']);
export function furnish(scene, city, { blocks, lampPosts, hydrants, tlights, MAT, clear }) {
  const P = city.props = new Props(scene), r = rng(4242), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), sv = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  const lay = (geo, mat, list, { y = 0, shadow = true, mark, bands } = {}) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((o, i) => { im.setMatrixAt(i, m4.compose(pv.set(o.x, y, o.z), q.setFromAxisAngle(up, o.ry || 0), sv)); if (o.tint) im.setColorAt(i, col.set(o.tint)); }); im.castShadow = shadow; im.receiveShadow = true; const S = new Scatter(scene, im, bands); if (mark) S.userData[mark] = true; return S.ref; };

  const tall = (k) => { const geo = LO[k](); return [{ to: 32, shadow: true }, { to: 120, geo, shadow: true }, { to: 420, geo }]; };
  // lamps: iron post and a glowing globe, arms along the curb
  for (const p of lampPosts) p.ry ??= Math.abs(((p.x % 100) + 150) % 100 - 50) > Math.abs(((p.z % 100) + 150) % 100 - 50) ? Math.PI / 2 : 0;
  const lp = lay(GEO.lamp(), metal, lampPosts, { bands: tall('lamp') }), lg = lay(GEO.globe(), MAT.lamp, lampPosts, { y: 5.3, mark: 'globe', bands: [{ to: 32 }, { to: 420, geo: LO.globe() }] });
  lampPosts.forEach((p, i) => { const L = { x: p.x, y: 5.3, z: p.z }; city.lamps.push(L); P.add('lamp', p.x, p.z, p.ry, [lp[i], lg[i]], { lamp: L }); });

  // traffic lights: one pole per corner with a head facing both ways along its street; one lit lens per face
  tlights.forEach((t) => { t.ry = t.axis === 'x' ? 0 : Math.PI / 2; });
  const sp = lay(GEO.signal(), metal, tlights, { bands: tall('signal') }), bm = new THREE.InstancedMesh(new THREE.CircleGeometry(0.115, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), tlights.length * 2);
  bm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tlights.length * 6), 3); bm.frustumCulled = false; bm.userData.bulb = true; scene.add(bm);
  const LIT = { r: [4.94, '#ff2a14'], y: [4.6, '#ffb000'], g: [4.26, '#19ff8a'] };
  const setBulb = (t, i, s) => { const [y, c] = LIT[s]; for (const f of [0, 1]) { const a = t.ry + f * Math.PI; m4.compose(pv.set(t.x + Math.sin(a) * 0.17, t.prop.box.off ? -60 : y, t.z + Math.cos(a) * 0.17), q.setFromAxisAngle(up, a), sv); bm.setMatrixAt(i * 2 + f, m4); bm.setColorAt(i * 2 + f, col.set(c).multiplyScalar(1.6)); } bm.instanceMatrix.needsUpdate = bm.instanceColor.needsUpdate = true; };
  tlights.forEach((t, i) => { t.prop = P.add('signal', t.x, t.z, t.ry, [sp[i]]); });
  let sigT = 0; city.updaters.push((dt, time) => { sigT -= dt; if (sigT > 0) return; sigT = 0.2; const g = window.game?.graph; tlights.forEach((t, i) => { t.node ||= g?.nodes.get(t.ix + ',' + t.iz) || null; const s = (t.node ? lightState(t.node, window.game.time, t.axis) : 'r') + (t.prop.box.off ? 'x' : ''); if (s !== t.s) { t.s = s; setBulb(t, i, s[0]); } }); });

  // the rest is dealt out along the curb between the lamps, denser downtown
  const L = { hydrant: hydrants.map((h) => ({ ...h })), bin: [], mail: [], news: [], meter: [], bench: [], planter: [], bollard: [], rack: [], sign: [], shelter: [] };
  const free = (x, z, rad) => clear(x, z) && !colliders.query(x, z, rad + 0.5).some((b) => x > b.x0 - rad && x < b.x1 + rad && z > b.z0 - rad && z < b.z1 + rad);
  const put = (k, x, z, ry, o = {}) => { const K = KIND[k], rad = K.hx || K.r; if (!free(x, z, rad + 0.35)) return false; for (const kk in L) for (let i = L[kk].length - 1, n = 0; i >= 0 && n < 14; i--, n++) if (Math.hypot(L[kk][i].x - x, L[kk][i].z - z) < rad + (KIND[kk].hx || KIND[kk].r) + 0.4) return false; L[k].push({ x, z, ry, ...o }); return true; };
  for (const b of blocks) {
    if (['artmuseum', 'museumback', 'parkway', 'cityhall'].includes(b.type) || b.cx < -600 || b.cx > 700) continue; const rc = b.rect, o = SIDEWALK - 0.95, busy = BUSY.has(b.type), park = ['park', 'parkside', 'rittenhouse', 'plaza'].includes(b.type);
    // out: unit vector from the wall to the street; ry turns the front of the object to the sidewalk
    for (const s of [{ ax: 'x', at: rc.z0 - o, a0: rc.x0, a1: rc.x1, back: 0 }, { ax: 'x', at: rc.z1 + o, a0: rc.x0, a1: rc.x1, back: Math.PI }, { ax: 'z', at: rc.x0 - o, a0: rc.z0, a1: rc.z1, back: Math.PI / 2 }, { ax: 'z', at: rc.x1 + o, a0: rc.z0, a1: rc.z1, back: -Math.PI / 2 }]) {
      const go = (k, a, e) => b.ghost || put(k, s.ax === 'x' ? a : s.at, s.ax === 'x' ? s.at : a, s.back, e);
      if (r() < 0.85) go('bin', s.a0 + 2.5 + r()); if (r() < 0.4) go('bin', s.a1 - 2.5 - r());
      if (r() < 0.28) go('mail', s.a0 + 5.2); if (busy && r() < 0.5) { const n = 2 + Math.floor(r() * 3), a = s.a1 - 7; for (let i = 0; i < n; i++) go('news', a + i * 0.95 - 1.5, { tint: r.pick(['#b3272b', '#1f4f9e', '#d8a11c', '#2b6b44', '#e6e4dd', '#c85a1e']) }); }
      let bus = false; if (r() < 0.16) { const a = s.a0 + 20; bus = go('shelter', a); }
      for (let a = s.a0 + 8; a < s.a1 - 10; a += 24) { // slots between two lamps
        const k = r(); if (bus && a < s.a0 + 30) continue;
        if (busy ? k < 0.55 : k < 0.2) for (const d of [4, 9.5, 15, 20]) go('meter', a + d);
        else if (k < 0.72) { go('bench', a + (r() < 0.5 ? 7.5 : 16.5)); if (park || busy) go('planter', a + 4.6); }
        else if (k < 0.84) { for (let i = 0; i < 3; i++) go('rack', a + 7 + i * 1.3); }
        if (r() < 0.6) go('sign', a + 21.5);
      }
    }
  }
  for (const b of city.benchSpots || []) L.bench.push(b); for (const b of city.planterSpots || []) L.planter.push(b);
  for (const [k, list] of Object.entries(L)) { if (!list.length) continue; const ref = lay(GEO[k](), k === 'planter' || k === 'bench' ? MAT.vc : metal, list, { bands: k === 'shelter' ? [{ to: 60, shadow: true }, { to: 110, geo: LO[k](), shadow: true }, { to: 420, geo: LO[k]() }] : [{ to: k === 'bench' ? 34 : 24, shadow: true }, { to: 60, geo: LO[k](), shadow: true }, { to: k === 'rack' || k === 'meter' ? 130 : 200, geo: LO[k]() }] }); if (k === 'shelter') { city.shelters = list; shelters(scene, list, MAT); for (const s of list) { const c = Math.cos(s.ry), n = Math.sin(s.ry), add = (lx, lz, hx, hz, h) => { const x = s.x + c * lx + n * lz, z = s.z - n * lx + c * lz, ex = Math.abs(c) * hx + Math.abs(n) * hz, ez = Math.abs(n) * hx + Math.abs(c) * hz; colliders.add({ x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez, h, kind: 'prop' }); }; add(0, -0.6, 1.76, 0.06, 2.4); add(1.7, 0, 0.08, 0.6, 2.4); add(-1.7, 0.6, 0.05, 0.05, 2.4); add(-0.4, -0.36, 1.1, 0.18, 0.5); } } else list.forEach((o, i) => P.add(k, o.x, o.z, o.ry, [ref[i]], { tint: o.tint })); }
  city.benches.push(...L.bench.map((b) => ({ x: b.x, z: b.z, ry: b.ry }))); city.furniture = Object.fromEntries(Object.entries(L).map(([k, l]) => [k, l.length]));
  void roadHalf; void G;
}
// glass back and a lit advert panel for each bus shelter
function shelters(scene, list, MAT) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const lay = (geo, mat, lx, y, lz) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((s, i) => { q.setFromAxisAngle(up, s.ry); pv.set(lx, y, lz).applyQuaternion(q); pv.x += s.x; pv.z += s.z; im.setMatrixAt(i, m4.compose(pv, q, one)); }); im.renderOrder = 3; new Scatter(scene, im, [{ to: 200 }]); };
  lay(new THREE.BoxGeometry(3.3, 1.9, 0.02), new THREE.MeshPhysicalMaterial({ color: '#bcd0d2', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false }), 0, 1.35, -0.6);
  const c = document.createElement('canvas'); c.width = 256; c.height = 416; const g = c.getContext('2d'); g.fillStyle = '#f0ead9'; g.fillRect(0, 0, 256, 416); g.fillStyle = '#1d4a7a'; g.fillRect(0, 150, 256, 266); g.fillStyle = '#e8b23a'; g.beginPath(); g.arc(128, 150, 62, Math.PI, 0); g.fill(); g.fillStyle = '#12304f'; for (const [x, w, h] of [[10, 34, 60], [48, 26, 96], [78, 30, 74], [112, 22, 130], [138, 34, 88], [176, 24, 108], [204, 40, 56]]) g.fillRect(x, 250 - h, w, h + 20); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 40px "Saira Condensed", sans-serif'; g.fillText('Ride the river', 128, 330); g.font = '500 25px "Saira Condensed", sans-serif'; g.fillText('Kayaks from Race Street', 128, 368);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; for (const s of [-1, 1]) { const p = new THREE.PlaneGeometry(1.0, 1.6); p.rotateY(s * Math.PI / 2); lay(p, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.4 }), 1.7 + s * 0.045, 1.25, 0); } void MAT;
}
