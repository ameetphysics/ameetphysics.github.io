// Street furniture you can crash into. Everything here is solid; light things are knocked over by a car that hits hard enough:
// poles topple about their base, small things tumble, hydrants burst. Broken things are put back once nobody is around to see it.
import * as THREE from 'three';
import { Builder, G } from './kit.js';
import { colliders } from './map.js';
import { heightAt } from './city.js';
import { rng, R, hyp } from './util.js';

// r: solid half width, h: height, v: car speed (m/s) that breaks it (0 = never), slow: share of speed lost, tip: topples like a pole
export const KIND = {
  lamp: { r: 0.17, h: 5, v: 8, slow: 0.22, tip: 1, hurt: 45 }, signal: { r: 0.16, h: 5, v: 9, slow: 0.26, tip: 1, hurt: 55 }, hydrant: { r: 0.2, h: 0.9, v: 7, slow: 0.18, hurt: 40 }, tree: { r: 0.3, h: 4, v: 0 },
  bin: { r: 0.3, h: 1, v: 3, slow: 0.05, hurt: 6 }, mail: { r: 0.32, h: 1.2, v: 6, slow: 0.12, hurt: 22 }, news: { r: 0.25, h: 1.05, v: 3.5, slow: 0.06, hurt: 8 }, meter: { r: 0.1, h: 1.35, v: 4, slow: 0.05, tip: 1, hurt: 12 },
  bench: { r: 0.4, hx: 0.85, hz: 0.3, h: 0.85, v: 6, slow: 0.12, hurt: 18 }, planter: { r: 0.42, h: 0.8, v: 0 }, bollard: { r: 0.12, h: 0.9, v: 0 }, rack: { r: 0.3, hx: 0.45, hz: 0.06, h: 0.85, v: 7, slow: 0.08, tip: 1, hurt: 12 }, sign: { r: 0.06, h: 2.6, v: 4, slow: 0.04, tip: 1, hurt: 8 },
  shelter: { r: 1, h: 2.5, v: 0 },
};
const B = () => new Builder(), one = (b) => b.merge(b.parts.a), put = (b, geo, c, x, y, z, rot, scale) => b.add('a', geo, c, { pos: [x, y, z], rot, scale });
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
export const GEO = {
  lamp: () => { const b = B(), k = '#1b1d1e'; put(b, lathe([[0.2, 0], [0.2, 0.12], [0.165, 0.18], [0.15, 0.5], [0.12, 0.62], [0.13, 0.7], [0.085, 0.82], [0.07, 2.6], [0.085, 2.64], [0.085, 2.72], [0.06, 2.78], [0.052, 4.55], [0.1, 4.62], [0.11, 4.72], [0.07, 4.8], [0.15, 4.95], [0.17, 5.0], [0.15, 5.02], [0, 5.02]]), k, 0, 0, 0); put(b, G.cyl(0.014, 0.014, 0.7, 6), k, 0, 4.42, 0, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) put(b, G.sphere(0.028, 8, 6), k, s * 0.35, 4.42, 0); put(b, lathe([[0.2, 5.62], [0.17, 5.7], [0.07, 5.78], [0.03, 5.86], [0, 5.95]]), k, 0, 0, 0); return one(b); },
  globe: () => lathe([[0.13, -0.24], [0.2, -0.1], [0.235, 0.08], [0.215, 0.24], [0.17, 0.35], [0, 0.36]], 16),
  signal: () => { const b = B(), k = '#23262a', y = '#1a1c1f'; put(b, lathe([[0.17, 0], [0.17, 0.1], [0.12, 0.18], [0.085, 0.4], [0.07, 5.3], [0.075, 5.35], [0, 5.38]], 12), k, 0, 0, 0); put(b, G.box(0.36, 1.08, 0.3), y, 0, 4.6, 0); for (const f of [-1, 1]) for (let i = 0; i < 3; i++) put(b, new THREE.CylinderGeometry(0.135, 0.135, 0.2, 14, 1, true, -Math.PI / 2 - 0.4, Math.PI + 0.8), y, 0, 4.26 + i * 0.34, f * 0.23, [f * Math.PI / 2, 0, f > 0 ? Math.PI : 0]); put(b, G.box(0.3, 0.32, 0.16), y, 0.2, 2.75, 0); put(b, G.box(0.24, 0.24, 0.02), '#c9682a', 0.2, 2.75, 0.085); put(b, G.box(0.13, 0.2, 0.1), '#c9a227', 0, 1.15, 0.12); return one(b); },
  hydrant: () => { const b = B(), c = '#c4281e', y = '#d9b23a'; put(b, lathe([[0.17, 0], [0.17, 0.05], [0.12, 0.08], [0.115, 0.5], [0.145, 0.52], [0.145, 0.57], [0.12, 0.6], [0.1, 0.7], [0.03, 0.77], [0.03, 0.82], [0, 0.82]], 12), c, 0, 0, 0); for (const s of [-1, 1]) put(b, G.cyl(0.055, 0.055, 0.12, 8), y, s * 0.15, 0.44, 0, [0, 0, Math.PI / 2]); put(b, G.cyl(0.075, 0.075, 0.12, 10), y, 0, 0.4, 0.15, [Math.PI / 2, 0, 0]); return one(b); },
  bin: () => { const b = B(), k = '#24352c'; for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; put(b, G.box(0.03, 0.8, 0.012), k, Math.sin(a) * 0.28, 0.47, Math.cos(a) * 0.28, [0, a, 0]); } for (const y of [0.08, 0.86]) put(b, G.torus(0.285, 0.022, 6, 24), k, 0, y, 0, [Math.PI / 2, 0, 0]); put(b, G.cyl(0.255, 0.24, 0.76, 16), '#15181a', 0, 0.46, 0); put(b, lathe([[0.3, 0.88], [0.29, 0.93], [0.16, 0.98], [0.13, 0.95]], 20), k, 0, 0, 0); return one(b); },
  mail: () => { const b = B(), c = '#1c3f8f'; put(b, G.box(0.54, 0.75, 0.5), c, 0, 0.6, 0); put(b, new THREE.CylinderGeometry(0.25, 0.25, 0.54, 18, 1, false, 0, Math.PI), c, 0, 0.975, 0, [0, 0, Math.PI / 2]); for (const x of [-1, 1]) for (const z of [-1, 1]) put(b, G.box(0.05, 0.24, 0.05), '#14285c', x * 0.22, 0.12, z * 0.2); put(b, G.box(0.42, 0.05, 0.03), '#0d1a3c', 0, 1.0, 0.25); put(b, G.box(0.36, 0.16, 0.012), '#e8ebf2', 0, 0.68, 0.254); put(b, G.box(0.34, 0.035, 0.014), '#c8202c', 0, 0.64, 0.256); return one(b); },
  news: () => { const b = B(); put(b, G.box(0.44, 0.62, 0.4), '#ffffff', 0, 0.68, 0); put(b, G.box(0.36, 0.3, 0.015), '#11161c', 0, 0.76, 0.203); put(b, G.box(0.28, 0.2, 0.017), '#d9d5c8', 0, 0.74, 0.205); put(b, G.box(0.1, 0.1, 0.05), '#5a5d60', 0.12, 1.03, 0.1); put(b, G.box(0.1, 0.38, 0.1), '#2a2c2e', 0, 0.19, 0); put(b, G.box(0.36, 0.03, 0.34), '#2a2c2e', 0, 0.015, 0); return one(b); },
  meter: () => { const b = B(); put(b, G.cyl(0.028, 0.034, 1.05, 8), '#6b7075', 0, 0.52, 0); put(b, G.box(0.13, 0.2, 0.1), '#41464b', 0, 1.13, 0); put(b, new THREE.CylinderGeometry(0.065, 0.065, 0.1, 14, 1, false, 0, Math.PI), '#41464b', 0, 1.23, 0, [Math.PI / 2, 0, Math.PI / 2]); put(b, G.box(0.09, 0.06, 0.006), '#aec4b0', 0, 1.2, 0.052); return one(b); },
  bench: () => { const b = B(), w = '#7a5232', k = '#1d1f20'; for (let i = 0; i < 5; i++) put(b, G.box(1.7, 0.035, 0.075), w, 0, 0.45, -0.17 + i * 0.09); for (let i = 0; i < 4; i++) put(b, G.box(1.7, 0.08, 0.03), w, 0, 0.55 + i * 0.1, -0.24 - i * 0.022, [-0.2, 0, 0]); for (const s of [-0.75, 0.75]) { put(b, G.box(0.05, 0.45, 0.05), k, s, 0.22, 0.17); put(b, G.box(0.05, 0.9, 0.05), k, s, 0.44, -0.27, [-0.12, 0, 0]); put(b, G.box(0.05, 0.04, 0.5), k, s, 0.66, -0.02); put(b, G.box(0.05, 0.24, 0.04), k, s, 0.55, 0.2); } return one(b); },
  planter: () => { const b = B(); put(b, lathe([[0.3, 0], [0.34, 0.05], [0.36, 0.4], [0.42, 0.55], [0.42, 0.62], [0.36, 0.62], [0.34, 0.56], [0, 0.56]], 18), '#a59c8c', 0, 0, 0); const r = rng(5); for (let i = 0; i < 34; i++) { const a = r() * 6.28, d = r() * 0.3; put(b, G.ico(0.07 + r() * 0.05), r() < 0.3 ? r.pick(['#c23a5c', '#e2b93b', '#d9d2ea']) : r.pick(['#3f6a34', '#2f5429', '#557f3d']), Math.cos(a) * d, 0.62 + r() * 0.16, Math.sin(a) * d); } return one(b); },
  bollard: () => { const b = B(); put(b, lathe([[0.1, 0], [0.1, 0.08], [0.075, 0.12], [0.07, 0.72], [0.09, 0.75], [0.09, 0.8], [0.05, 0.88], [0, 0.9]], 12), '#222426', 0, 0, 0); return one(b); },
  rack: () => { const b = B(), c = '#8d9297'; put(b, G.torus(0.4, 0.028, 8, 20, Math.PI), c, 0, 0.42, 0); for (const s of [-1, 1]) put(b, G.cyl(0.028, 0.028, 0.42, 8), c, s * 0.4, 0.21, 0); return one(b); },
  sign: () => { const b = B(); put(b, G.cyl(0.025, 0.025, 2.6, 6), '#7d8286', 0, 1.3, 0); put(b, G.box(0.32, 0.46, 0.012), '#e9ebea', 0, 2.3, 0.03); put(b, G.box(0.24, 0.05, 0.014), '#b3201f', 0, 2.43, 0.031); put(b, G.box(0.24, 0.05, 0.014), '#b3201f', 0, 2.18, 0.031); put(b, G.torus(0.075, 0.016, 6, 16), '#b3201f', 0, 2.31, 0.038); return one(b); },
  shelter: () => { const b = B(), k = '#2b3034'; for (const x of [-1.7, 1.7]) for (const z of [-0.6, 0.6]) put(b, G.box(0.07, 2.4, 0.07), k, x, 1.2, z); put(b, G.box(3.7, 0.09, 1.6), k, 0, 2.44, 0.05); put(b, G.box(3.4, 0.05, 0.05), k, 0, 0.35, -0.6); put(b, G.box(2.2, 0.05, 0.36), '#8a5a34', -0.4, 0.46, -0.36); for (const x of [-1.3, 0.5]) put(b, G.box(0.05, 0.44, 0.3), k, x, 0.22, -0.36); put(b, G.box(0.08, 1.75, 1.08), '#d9d4c6', 1.7, 1.25, 0); return one(b); },
};

// stand-ins for the same things from about 30 m away: right outline and colour, a tenth of the triangles or less
const pole = (b, r, h, c, seg = 5) => put(b, new THREE.CylinderGeometry(r * 0.8, r, h, seg, 1, true), c, 0, h / 2, 0);
export const LO = {
  lamp: () => { const b = B(), k = '#1b1d1e'; put(b, new THREE.CylinderGeometry(0.13, 0.19, 0.75, 6, 1, true), k, 0, 0.375, 0); put(b, new THREE.CylinderGeometry(0.055, 0.075, 4.2, 5, 1, true), k, 0, 2.8, 0); put(b, G.box(0.7, 0.03, 0.03), k, 0, 4.42, 0); put(b, new THREE.CylinderGeometry(0.15, 0.08, 0.2, 6, 1, true), k, 0, 4.92, 0); put(b, new THREE.ConeGeometry(0.19, 0.32, 6, 1, true), k, 0, 5.76, 0); return one(b); },
  globe: () => lathe([[0.13, -0.24], [0.23, 0.05], [0.17, 0.35], [0, 0.36]], 7),
  signal: () => { const b = B(), y = '#1a1c1f'; put(b, new THREE.CylinderGeometry(0.07, 0.11, 5.35, 5, 1, true), '#23262a', 0, 2.67, 0); put(b, G.box(0.36, 1.08, 0.5), y, 0, 4.6, 0); put(b, G.box(0.3, 0.32, 0.18), '#6b3f22', 0.2, 2.75, 0); return one(b); },
  hydrant: () => { const b = B(); put(b, new THREE.CylinderGeometry(0.12, 0.15, 0.76, 6), '#c4281e', 0, 0.38, 0); put(b, G.box(0.4, 0.1, 0.1), '#d9b23a', 0, 0.44, 0); return one(b); },
  bin: () => { const b = B(); put(b, new THREE.CylinderGeometry(0.29, 0.28, 0.9, 7), '#202d26', 0, 0.45, 0); return one(b); },
  mail: () => { const b = B(); put(b, G.box(0.54, 0.95, 0.5), '#1c3f8f', 0, 0.7, 0); put(b, G.box(0.54, 0.12, 0.3), '#1c3f8f', 0, 1.2, 0); return one(b); },
  news: () => { const b = B(); put(b, G.box(0.44, 0.62, 0.4), '#ffffff', 0, 0.68, 0); put(b, G.box(0.12, 0.38, 0.12), '#2a2c2e', 0, 0.19, 0); return one(b); },
  meter: () => { const b = B(); pole(b, 0.036, 1.05, '#6b7075', 4); put(b, G.box(0.13, 0.26, 0.1), '#41464b', 0, 1.16, 0); return one(b); },
  bench: () => { const b = B(), w = '#6b4629'; put(b, G.box(1.7, 0.035, 0.44), w, 0, 0.45, 0); put(b, G.box(1.7, 0.4, 0.03), w, 0, 0.7, -0.27, [-0.2, 0, 0]); for (const s of [-0.75, 0.75]) put(b, G.box(0.05, 0.45, 0.42), '#1d1f20', s, 0.22, -0.03); return one(b); },
  planter: () => { const b = B(); put(b, new THREE.CylinderGeometry(0.42, 0.31, 0.62, 7, 1, true), '#a59c8c', 0, 0.31, 0); put(b, new THREE.IcosahedronGeometry(0.36, 0), '#4a6a3a', 0, 0.62, 0, [0, 0, 0], [1, 0.5, 1]); put(b, new THREE.OctahedronGeometry(0.16), '#b9586a', 0.1, 0.78, 0.05); return one(b); },
  rack: () => { const b = B(), c = '#8d9297'; for (const s of [-1, 1]) put(b, G.box(0.05, 0.7, 0.05), c, s * 0.38, 0.35, 0); put(b, G.box(0.66, 0.05, 0.05), c, 0, 0.8, 0); return one(b); },
  sign: () => { const b = B(); pole(b, 0.028, 2.6, '#7d8286', 3); put(b, G.box(0.32, 0.46, 0.012), '#e9ebea', 0, 2.3, 0.03); return one(b); },
  shelter: () => { const b = B(), k = '#2b3034'; for (const x of [-1.7, 1.7]) put(b, G.box(0.07, 2.4, 1.2), k, x, 1.2, 0); put(b, G.box(3.7, 0.09, 1.6), k, 0, 2.44, 0.05); put(b, G.box(2.2, 0.4, 0.36), '#8a5a34', -0.4, 0.3, -0.36); return one(b); },
};

const m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ax = new THREE.Vector3(), pv = new THREE.Vector3(), one3 = new THREE.Vector3(1, 1, 1);
export class Props {
  constructor(scene) { this.scene = scene; this.list = []; this.live = []; this.jets = []; this.geo = {}; }
  // register a drawn instance: refs = [[instancedMesh, index], ...] that make it up
  add(kind, x, z, ry, refs, extra = {}) {
    const K = KIND[kind], s = Math.abs(Math.sin(ry)) > 0.7, hx = K.hx ? (s ? K.hz : K.hx) : K.r, hz = K.hx ? (s ? K.hx : K.hz) : K.r, p = { kind, x, z, ry, refs, ...extra };
    const box = { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, h: K.h, kind: kind === 'tree' ? 'tree' : 'pole', prop: p }; p.box = box; colliders.add(box); this.list.push(p); return p;
  }
  hide(p, on) { for (const [m, i] of p.refs) { if (on) { p.saved ||= []; const M = new THREE.Matrix4(); m.getMatrixAt(i, M); p.saved.push(M); m4.makeScale(0, 0, 0).setPosition(p.x, -50, p.z); m.setMatrixAt(i, m4); } else m.setMatrixAt(i, p.saved.shift()); m.instanceMatrix.needsUpdate = true; } }
  // a car (or an explosion) hits p with velocity vx, vz; returns true when it gives way
  crash(p, vx, vz, force = false) {
    const K = KIND[p.kind], sp = hyp(vx, vz); if (p.box.off) return true; if (!force && (!K.v || sp < K.v)) return false;
    p.box.off = true; this.hide(p, true); const o = new THREE.Group(); for (const [m] of p.refs) { if (m.userData.bulb) continue; const c = new THREE.Mesh(m.geometry.userData.plain ||= plain(m.geometry), m.material); c.castShadow = true; c.userData.dy = p.kind === 'lamp' && m.userData.globe ? 5.3 : 0; if (p.tint) { c.material = m.material.clone(); c.material.color.set(p.tint); } c.position.y = c.userData.dy; o.add(c); }
    this.scene.add(o); const y = heightAt(p.x, p.z), n = sp || 1, b = { p, o, K, t: 0, x: p.x, y, z: p.z, dx: vx / n, dz: vz / n };
    if (K.tip) Object.assign(b, { th: 0.02, om: Math.min(5.5, 0.35 + sp * 0.9 / K.h), vx: vx * 0.22, vz: vz * 0.22 });
    else { Object.assign(b, { vx: vx * (0.75 + R() * 0.35) + (R() - 0.5) * 2, vz: vz * (0.75 + R() * 0.35) + (R() - 0.5) * 2, vy: Math.min(6, 1.2 + sp * 0.22), q: new THREE.Quaternion().setFromAxisAngle(UP, p.ry), w: new THREE.Vector3(vz * 0.45 + (R() - 0.5) * 3, (R() - 0.5) * 5, -vx * 0.45 + (R() - 0.5) * 3) }); }
    this.live.push(b); this.pose(b); this.onBreak?.(p, sp); if (p.lamp) p.lamp.off = true;
    if (p.kind === 'hydrant') this.jets.push({ x: p.x, z: p.z, t: 45 }); if (this.live.length > 60) this.drop(this.live[0]); return true;
  }
  pose(b) {
    if (b.K.tip) { ax.set(b.dz, 0, -b.dx); q1.setFromAxisAngle(ax, b.th); b.o.quaternion.copy(q1).multiply(q2.setFromAxisAngle(UP, b.p.ry)); b.o.position.set(b.x, b.y + 0.06 * Math.min(1, b.th), b.z); }
    else { const h = b.K.h / 2; pv.set(0, -h, 0).applyQuaternion(b.q); b.o.quaternion.copy(b.q); b.o.position.set(b.x + pv.x, b.y + h + pv.y, b.z + pv.z); }
  }
  drop(b) { this.scene.remove(b.o); this.live.splice(this.live.indexOf(b), 1); this.waiting ||= []; this.waiting.push(b.p); }
  update(dt, P, G) {
    for (const b of [...this.live]) {
      b.t += dt; const K = b.K, fl = heightAt(b.x, b.z);
      if (K.tip) {
        if (!b.done) { // falls about its base, slides a little, slaps the ground and settles
          b.om += Math.sin(b.th) * 14 / K.h * dt; b.th += b.om * dt; const end = Math.PI / 2 - 0.02; if (b.th > end) { b.th = end; if (b.om > 0.8) { G.fx.dust(b.x + b.dx * K.h * 0.8, 0.2, b.z + b.dz * K.h * 0.8); G.audio?.thud?.(b.x, b.z, Math.min(1, b.om / 4)); } b.om *= -0.22; if (Math.abs(b.om) < 0.12) b.done = true; }
          const f = Math.exp(-3 * dt); b.vx *= f; b.vz *= f; const c = { x: b.x + b.vx * dt, z: b.z + b.vz * dt }; colliders.resolveCircle(c, 0.12); b.x = c.x; b.z = c.z; b.y += (heightAt(b.x, b.z) - b.y) * Math.min(1, dt * 10); this.pose(b);
        }
      } else {
        const r = Math.min(K.r, K.h / 2), rest = b.settled;
        if (!rest) {
          b.vy -= 14 * dt; const c = { x: b.x + b.vx * dt, z: b.z + b.vz * dt }, hits = []; if (colliders.resolveCircle(c, r, 1, hits)) for (const h of hits) { const vn = b.vx * h.nx + b.vz * h.nz; if (vn < 0) { b.vx -= 1.4 * vn * h.nx; b.vz -= 1.4 * vn * h.nz; } }
          b.x = c.x; b.z = c.z; b.y += b.vy * dt; const wl = b.w.length(); if (wl > 1e-3) b.q.premultiply(q1.setFromAxisAngle(ax.copy(b.w).divideScalar(wl), wl * dt));
          // height of the middle above the ground: half height when upright, radius when lying
          const upy = Math.abs(ax.set(0, 1, 0).applyQuaternion(b.q).y), low = fl - K.h / 2 + upy * K.h / 2 + (1 - upy) * r + (upy < 0.999 && upy > 0.02 ? 0.04 : 0);
          if (b.y < low) { b.y = low; if (b.vy < -2.2) G.audio?.thud?.(b.x, b.z, Math.min(0.7, -b.vy / 8)); b.vy = b.vy < -1.5 ? -b.vy * 0.32 : 0; const f = Math.exp(-3.2 * dt * (b.vy ? 3 : 1)); b.vx *= f; b.vz *= f; b.w.multiplyScalar(Math.exp(-4.5 * dt));
            // roll onto its side rather than balancing on an edge
            ax.set(0, 1, 0).applyQuaternion(b.q); if (!b.vy) { const t = ax.y; if (Math.abs(t) > 0.93 && hyp(b.vx, b.vz) < 2) { ax.cross(UP); b.w.addScaledVector(ax, 8 * dt * Math.sign(t)); } else { ax.set(ax.x, 0, ax.z).normalize(); q2.setFromUnitVectors(ax.set(0, 1, 0).applyQuaternion(b.q), pv.set(ax.x, 0, ax.z).normalize()); q1.identity().slerp(q2, Math.min(1, dt * 6)); b.q.premultiply(q1); } }
            if (hyp(b.vx, b.vz) < 0.08 && !b.vy && b.w.length() < 0.25) b.settled = b.t > 0.6; }
          b.q.normalize(); this.pose(b);
        }
        // cars keep shoving it along
        for (const v of G.vehicles) { const dx = b.x - v.x, dz = b.z - v.z; if (dx * dx + dz * dz > 25 || v.speed < 0.6) continue; const fx = Math.sin(v.h), fz = Math.cos(v.h), lf = dx * fx + dz * fz, ls = dx * fz - dz * fx; if (Math.abs(lf) < v.T.L / 2 + r && Math.abs(ls) < v.T.W / 2 + r && b.y < 0.8) { const s = Math.sign(lf) || 1; b.vx = v.vx * 1.08 + fz * Math.sign(ls) * 1.5; b.vz = v.vz * 1.08 - fx * Math.sign(ls) * 1.5; const out = v.T.L / 2 + r - Math.abs(lf); if (out < 1) { b.x += fx * s * out; b.z += fz * s * out; } if (b.settled) { b.vy = Math.min(3, v.speed * 0.12); b.w.set(b.vz * 0.6, 0, -b.vx * 0.6); b.settled = false; b.t = 0; } } }
      }
      if (b.t > 40 && hyp(b.x - P.x, b.z - P.z) > 90) this.drop(b);
    }
    for (let i = this.jets.length - 1; i >= 0; i--) { const j = this.jets[i]; j.t -= dt; if (j.t <= 0) { this.jets.splice(i, 1); continue; } if (hyp(j.x - P.x, j.z - P.z) < 120) G.fx.geyser?.(j.x, heightAt(j.x, j.z), j.z, Math.min(1, j.t / 6), dt); }
    if (this.waiting?.length && hyp(this.waiting[0].x - P.x, this.waiting[0].z - P.z) > 150) { const p = this.waiting.shift(); this.hide(p, false); p.box.off = false; if (p.lamp) p.lamp.off = false; this.onFix?.(p); }
  }
}
function plain(g) { const c = new THREE.BufferGeometry(); c.setIndex(g.index); for (const [n, a] of Object.entries(g.attributes)) if (!a.isInstancedBufferAttribute) c.setAttribute(n, a); return c; }
void one3;
