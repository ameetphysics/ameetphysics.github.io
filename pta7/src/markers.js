// Quest guidance. In the world: a tall beam you can see over the rooftops, a bouncing arrow, arrows flowing along the road,
// and a soft ring of light on the ground for quests, activities and objectives,
// plus a small on-screen pointer with the distance to the current objective.
import { hyp } from './util.js';
import * as THREE from 'three';
import { heightAt as landAt } from './city.js';
import { colliders, WATER_Y } from './map.js';
const heightAt = (x, z) => Math.max(landAt(x, z), WATER_Y + 0.08); // out on the river, mark the surface

const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const wall = 'uniform vec3 uC; uniform float uA, uT; varying vec2 vUv; void main(){ float a = pow(1. - vUv.y, 2.2) * (0.62 + 0.12 * sin(uT * 2.4)); gl_FragColor = vec4(uC, a * uA); }';
const disc = 'uniform vec3 uC; uniform float uA, uT; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 2.; float ring = smoothstep(.8, .9, r) * (1. - smoothstep(.95, 1., r)); float w = fract(uT * .45); float wave = smoothstep(w - .12, w, r) * (1. - smoothstep(w, w + .02, r)) * (1. - w) * .35; float a = ring * .85 + wave + (1. - smoothstep(0., 1., r)) * .1; if (r > 1.) discard; gl_FragColor = vec4(uC, a * uA); }';
const beamF = 'uniform vec3 uC; uniform float uA, uT; varying vec2 vUv; varying float vE; void main(){ float a = pow(1. - vUv.y, 1.5) * vE * vE * 1.3 * (.55 + .45 * abs(sin(uT * 2.2))); gl_FragColor = vec4(uC, a * uA); }';
export class Markers {
  constructor(g) {
    this.g = g; this.pool = []; this.cyl = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true); this.cyl.translate(0, 0.5, 0); this.pl = new THREE.PlaneGeometry(2, 2); this.pl.rotateX(-Math.PI / 2);
    this.el = document.getElementById('waypoint'); this.v = new THREE.Vector3();
    // the beam and the bouncing arrow
    const bu = this.beamU = { uC: { value: new THREE.Color('#f2b632') }, uA: { value: 1 }, uT: { value: 0 } }, cy = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true); cy.translate(0, 0.5, 0);
    this.beam = new THREE.Mesh(cy, new THREE.ShaderMaterial({ uniforms: bu, vertexShader: 'varying vec2 vUv; varying float vE; void main(){ vUv = uv; vE = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: beamF, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); this.beam.frustumCulled = false; this.beam.renderOrder = 4;
    const cone = new THREE.ConeGeometry(0.42, 0.75, 4); cone.rotateX(Math.PI); this.arrow = new THREE.Mesh(cone, new THREE.MeshStandardMaterial({ color: '#f2b632', emissive: '#f2a51c', emissiveIntensity: 0.9, roughness: 0.4 }));
    this.arrow.castShadow = false; g.scene.add(this.beam, this.arrow);
    // road arrows
    const s = new THREE.Shape([[-1.15, -0.8], [0, 0.35], [1.15, -0.8], [1.15, 0.05], [0, 1.2], [-1.15, 0.05]].map(([x, y]) => new THREE.Vector2(x, y))), cg = new THREE.ShapeGeometry(s); cg.rotateX(-Math.PI / 2); cg.rotateY(Math.PI); // points along +z
    this.N = 26; this.aA = new THREE.InstancedBufferAttribute(new Float32Array(this.N), 1); cg.setAttribute('aA', this.aA);
    this.road = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({ uniforms: { uC: bu.uC }, vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC, vA); }', transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.N);
    this.road.frustumCulled = false; this.road.renderOrder = 3; g.scene.add(this.road); this.m4 = new THREE.Matrix4(); this.pts = [];
  }
  get(i) {
    if (this.pool[i]) return this.pool[i]; const u = { uC: { value: new THREE.Color() }, uA: { value: 1 }, uT: { value: 0 } };
    const mk = (fragmentShader) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vert, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const o = new THREE.Group(), a = new THREE.Mesh(this.cyl, mk(wall)), b = new THREE.Mesh(this.pl, mk(disc)); a.scale.y = 1.15; b.position.y = 0.06; a.renderOrder = b.renderOrder = 5; o.add(a, b); o.u = u; this.g.scene.add(o); return (this.pool[i] = o);
  }
  // arrows painted along the route, measured back from the goal so they stay put while you move
  routeArrows(tgt, time) {
    const g = this.g, P = g.wpos(), path = g.gps.path, road = this.road; road.visible = !!tgt && !g.inside && !g.photo && path.length > 0 && hyp(tgt.x - P.x, tgt.z - P.z) > 28; if (!road.visible) return;
    if (this.path !== path) {
      this.path = path; // keep the arrows on the asphalt: from the sidewalk they start where the road does, and they stop at the curb by the goal
      const clamp1 = (p, q) => { if (Math.abs(p.x - q.x) < Math.abs(p.z - q.z)) { const l = Math.round(p.x / 100) * 100; return Math.abs(p.x - l) < 16 ? { x: l + Math.sign(p.x - l) * Math.min(Math.abs(p.x - l), 2.2), z: p.z } : p; } const l = Math.round(p.z / 100) * 100; return Math.abs(p.z - l) < 16 ? { x: p.x, z: l + Math.sign(p.z - l) * Math.min(Math.abs(p.z - l), 2.2) } : p; };
      const L = [path[0] ? clamp1(P, path[0]) : { x: P.x, z: P.z }, ...path], out = []; if (L.length > 2) L[L.length - 1] = clamp1(L[L.length - 1], L[L.length - 2]); let acc = 0;
      for (let i = L.length - 1; i > 0; i--) { const a = L[i], b = L[i - 1], d = hyp(a.x - b.x, a.z - b.z); if (d < 0.1) continue; const h = Math.atan2(a.x - b.x, a.z - b.z); for (let t = Math.ceil(acc / 7) * 7 - acc; t < d; t += 7) { const x = a.x + (b.x - a.x) * t / d, z = a.z + (b.z - a.z) * t / d; out.push([x, z, h, acc + t]); } acc += d; }
      this.total = acc; this.pts = out.reverse().filter((p) => p[3] < acc - 5 && !colliders.query(p[0], p[1], 0.5).some((b) => b.kind === 'bldg' && p[0] > b.x0 && p[0] < b.x1 && p[1] > b.z0 && p[1] < b.z1)).slice(0, this.N);
      this.pts.forEach((p, i) => { this.m4.makeRotationY(p[2]).setPosition(p[0], heightAt(p[0], p[1]) + 0.09, p[1]); road.setMatrixAt(i, this.m4); }); road.instanceMatrix.needsUpdate = true;
    }
    const n = this.pts.length;
    for (let i = 0; i < this.N; i++) {
      const p = this.pts[i]; if (!p) { this.aA.array[i] = 0; continue; }
      const d = hyp(p[0] - P.x, p[1] - P.z);
      const wave = 0.5 + 0.5 * Math.sin((i - time * 7) * 0.7); this.aA.array[i] = Math.min(1, Math.max(0, (d - 4) / 6)) * Math.min(1, Math.max(0, (170 - d) / 60)) * (0.22 + 0.6 * wave * wave);
    }
    road.count = Math.max(n, 1); this.aA.needsUpdate = true;
  }
  update(time) {
    const g = this.g, P = g.player.pos, inCar = !!g.player.vehicle; let n = 0;
    const put = (x, z, color, r) => { const d = hyp(x - P.x, z - P.z); if (d > 160) return; const o = this.get(n++); o.visible = true; o.position.set(x, heightAt(x, z), z); o.scale.set(r, 1, r); o.u.uC.value.set(color); o.u.uT.value = time; o.u.uA.value = Math.min(1, (160 - d) / 40) * (d < r ? 0.45 : 1); };
    if (!g.photo) {
      const act = g.interact.act, m = g.missions.marker;
      if (m && !g.missions.follow && !(g.inside && m.z < 2000)) put(m.x, m.z, '#f2b632', act?.kind === 'race' ? 7 : inCar ? 3.6 : 1.5);
      if (!g.missions.active && !act && !g.inside) { for (const q of g.missions.available()) put(q.x, q.z, '#f2b632', 1.4); for (const a of g.missions.activities()) if (a.id !== 'hoops') put(a.x, a.z, '#8fd0ff', a.id === 'race' ? 4 : 1.4); for (const h of g.city.hoops) put(h.shootFrom.x, h.shootFrom.z, '#8fd0ff', 0.9); }
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false;
    // a small white arrow over the door you could walk into
    if (!this.dArrow) { const c = new THREE.ConeGeometry(0.13, 0.22, 4); c.rotateX(Math.PI); this.dArrow = new THREE.Mesh(c, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })); this.dArrow.castShadow = false; g.scene.add(this.dArrow); this.dT = 0; }
    if (time - this.dT > 0.2 || time < this.dT) { this.dT = time; this.dNear = g.inside || g.player.vehicle || g.police.stars ? null : g.interiors.near(P.x, P.z, 9); }
    const dn = g.inside ? g.interiors.exitPoint() : this.dNear; this.dArrow.visible = !!dn && !g.photo; if (dn) { this.dArrow.position.set(dn.x, (g.inside ? 2.05 : 2.75) + Math.abs(Math.sin(time * 3)) * 0.12, dn.z); this.dArrow.rotation.y = time * 2; }
    // where to go: the objective, then your waypoint, then the next quest. Inside a building it leads you back to the door first
    let m = g.guide(); this.routeArrows(m, time); const el = this.el;
    if (m && g.inside && m.z < 2000) m = { ...g.interiors.exitPoint(), title: 'Way out', c: m.c };
    if (g.inside?.sealed) m = null; // on a moving train: no way out yet
    if (!m || g.photo) { if (!el.hidden) el.hidden = true; this.beam.visible = this.arrow.visible = false; this.key = null; return; }
    const d = hyp(m.x - P.x, m.z - P.z), gy = heightAt(m.x, m.z), W = innerWidth, H = innerHeight;
    this.beamU.uC.value.set(m.c); this.beamU.uT.value = time;
    this.beam.visible = !g.inside && d > 14; if (this.beam.visible) { const r = 0.55 + d * 0.0045; this.beam.position.set(m.x, gy, m.z); this.beam.scale.set(r, 95, r); this.beamU.uA.value = Math.min(0.55, (d - 14) / 60); }
    const top = m.follow ? 2.35 : 2.15; this.arrow.visible = d > 2.5 && d < 220; if (this.arrow.visible) { const k = 1 + Math.min(1.6, d / 90); this.arrow.position.set(m.x, gy + top + 0.4 * k + Math.abs(Math.sin(time * 3.2)) * 0.4 * k, m.z); this.arrow.rotation.y = time * 2; this.arrow.scale.setScalar(k * (g.inside ? 0.45 : 1)); this.arrow.material.color.set(m.c); this.arrow.material.emissive.set(m.c); }
    this.v.set(m.x, gy + 4.6 + Math.min(2.4, d / 60), m.z).project(g.camera); let x = this.v.x, y = this.v.y; if (this.v.z > 1) { x = -x; y = -1; }
    const k = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.7, 1), edge = k > 1; el.hidden = d < 5; let sx = (x / k + 1) / 2 * W, sy = (1 - y / k) / 2 * H;
    if (sy > H - 250 && sx < 345) sx = 345; if (g.player.vehicle && sy > H - 385 && sx > W - 255) { if (W - 255 - sx > H - 385 - sy) sx = W - 255; else sy = H - 385; } // stay off the map and the speedometer
    el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; el.style.opacity = d < 18 && !edge ? 0.45 : 1; el.style.setProperty('--c', m.c);
    if (edge !== this.edge) { this.edge = edge; el.classList.toggle('edge', edge); } if (edge) el.firstElementChild.style.transform = `rotate(${Math.atan2(x * W, y * H).toFixed(2)}rad)`; else el.firstElementChild.style.transform = '';
    const key = (m.title || '') + Math.round(m.x / 4) + ',' + Math.round(m.z / 4); if (!m.follow && key !== this.key || m.follow && !this.key) { el.classList.remove('new'); void el.offsetWidth; el.classList.add('new'); } this.key = key; // blink when the goal changes
    const txt = (m.title ? m.title + '\n' : '') + (d > 1609 ? (d / 1609).toFixed(1) + ' mi' : Math.round(d) + ' m'); if (txt !== this.txt) { this.txt = txt; el.lastElementChild.textContent = txt; }
  }
}
