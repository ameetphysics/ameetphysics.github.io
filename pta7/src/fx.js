// Particle effects: tire smoke, engine smoke/fire, explosions, muzzle flashes, tracers, steam, sparks, pigeons.
import * as THREE from 'three';
import { getGlow } from './materials.js';
import { R, clamp } from './util.js';
import { Builder } from './kit.js';
import { heightAt } from './city.js';

const MAXP = 1400, HIDE = new THREE.Matrix4().makeScale(0, 0, 0), M2 = new THREE.Matrix4(), q2 = new THREE.Quaternion(), e2 = new THREE.Euler(), p2 = new THREE.Vector3();
export class FX {
  constructor(scene) {
    this.scene = scene;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAXP * 3); this.col = new Float32Array(MAXP * 4); this.size = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mk = (blending, puff) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending, fog: true,
      uniforms: { uTex: { value: getGlow() }, uScale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
      vertexShader: `attribute vec4 color; attribute float size; varying vec4 vC; uniform float uScale; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; vC = color; gl_PointSize = size*uScale/-mv.z; }`,
      fragmentShader: puff ? `varying vec4 vC; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float d = 1.0 - min(1.0, dot(q, q)); gl_FragColor = vec4(vC.rgb * (0.9 - q.y * 0.1), vC.a * d * d * d); }` : `uniform sampler2D uTex; varying vec4 vC; void main(){ float a = texture2D(uTex, gl_PointCoord).r; gl_FragColor = vec4(vC.rgb, vC.a*a); }`,
    });
    this.smokeMesh = new THREE.Points(g, mk(THREE.NormalBlending, true)); this.smokeMesh.frustumCulled = false; this.smokeMesh.renderOrder = 6;
    scene.add(this.smokeMesh);
    // second system for additive (fire, sparks, flashes)
    const g2 = new THREE.BufferGeometry();
    this.pos2 = new Float32Array(MAXP * 3); this.col2 = new Float32Array(MAXP * 4); this.size2 = new Float32Array(MAXP);
    g2.setAttribute('position', new THREE.BufferAttribute(this.pos2, 3)); g2.setAttribute('color', new THREE.BufferAttribute(this.col2, 4)); g2.setAttribute('size', new THREE.BufferAttribute(this.size2, 1));
    this.addMesh = new THREE.Points(g2, mk(THREE.AdditiveBlending)); this.addMesh.frustumCulled = false; this.addMesh.renderOrder = 7;
    scene.add(this.addMesh);
    this.parts = []; this.adds = [];
    this.tracers = [];
    const tg = new THREE.BufferGeometry(); this.tpos = new Float32Array(64 * 6); tg.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3));
    this.tracerMesh = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9, toneMapped: false })); this.tracerMesh.frustumCulled = false; scene.add(this.tracerMesh);
    this.flash = new THREE.PointLight(0xffb060, 0, 18, 2); scene.add(this.flash); this.flashT = 0;
    this.boom = new THREE.PointLight(0xff7a30, 0, 60, 1.5); scene.add(this.boom); this.boomT = 0;
    this.shake = 0;
    this.initPigeons();
  }
  spawn(list, x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, drag = 1.5, grav = 0) {
    if (list.length > MAXP - 2) list.shift();
    list.push({ x, y, z, vx, vy, vz, life, max: life, size, grow, r, g, b, a, drag, grav, fl: y < -1.2 ? -2.17 : 0.02 });
  }
  smoke(x, y, z, k = 1, dark = 0) { const c = 0.75 - dark * 0.55; this.spawn(this.parts, x, y, z, (R() - 0.5) * 1.2, 0.8 + R() * 0.8, (R() - 0.5) * 1.2, 1.6 * k, 1.2 * k, 2.4 * k, c, c * 0.97, c * 0.94, 0.38, 0.9, -0.2); }
  tireSmoke(x, z, k = 1) { this.spawn(this.parts, x, 0.3, z, (R() - 0.5) * 2, 0.4 + R() * 0.6, (R() - 0.5) * 2, 1.1 + R() * 0.7, 0.7 + R() * 0.5, 2.6 * k, 0.8, 0.79, 0.77, 0.2 * k, 1.2, -0.1); }
  steam(x, y, z) { this.spawn(this.parts, x + (R() - 0.5), y, z + (R() - 0.5) * 0.5, 0, 1.2, 0, 1.4, 0.4, 1.5, 0.95, 0.95, 0.95, 0.22, 0.5, -0.3); }
  fire(x, y, z, k = 1) { this.spawn(this.adds, x + (R() - 0.5) * 0.6 * k, y, z + (R() - 0.5) * 0.6 * k, 0, 2 + R() * 2, 0, 0.6, 1.2 * k, -0.6, 1, 0.45 + R() * 0.2, 0.1, 0.9); }
  sparks(x, y, z, n = 8) { for (let i = 0; i < n; i++) this.spawn(this.adds, x, y, z, (R() - 0.5) * 9, R() * 6, (R() - 0.5) * 9, 0.35 + R() * 0.3, 0.18, -0.1, 1, 0.8, 0.4, 1, 0.5, 14); }
  blood(x, y, z) { for (let i = 0; i < 6; i++) this.spawn(this.parts, x, y, z, (R() - 0.5) * 2, R() * 2, (R() - 0.5) * 2, 0.4, 0.22, 0.2, 0.45, 0.05, 0.05, 0.9, 1, 9); }
  dust(x, y, z) { for (let i = 0; i < 5; i++) this.spawn(this.parts, x, y, z, (R() - 0.5) * 2, R() * 1.5, (R() - 0.5) * 2, 0.6, 0.3, 0.8, 0.7, 0.65, 0.55, 0.5, 2, 2); }
  splash(x, y, z) { for (let i = 0; i < 14; i++) this.spawn(this.parts, x, y, z, (R() - 0.5) * 4, 2 + R() * 4, (R() - 0.5) * 4, 0.8, 0.35, 0.5, 0.95, 0.97, 1, 0.8, 0.5, 12); }
  geyser(x, y, z, k, dt) { this.gT = (this.gT || 0) + dt * 90; while (this.gT > 1) { this.gT--; this.spawn(this.parts, x + (R() - 0.5) * 0.15, y + 0.2, z + (R() - 0.5) * 0.15, (R() - 0.5) * 1.7, (8 + R() * 3) * k, (R() - 0.5) * 1.7, 1.7, 0.22, 0.75, 0.86, 0.92, 0.97, 0.5, 0.25, 11); if (R() < 0.12) this.spawn(this.parts, x + (R() - 0.5) * 3, y + 0.15, z + (R() - 0.5) * 3, 0, 0.5, 0, 0.7, 0.6, 1.6, 0.85, 0.9, 0.95, 0.22, 1, 0); } }
  // bullet marks on walls and the ground, and spent casings: small pools, oldest reused
  hole(x, y, z, b, d) {
    if (!this.holes) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 1, 32, 32, 30); r.addColorStop(0, 'rgba(12,11,10,1)'); r.addColorStop(0.22, 'rgba(18,16,15,.95)'); r.addColorStop(0.36, 'rgba(150,142,132,.7)'); r.addColorStop(0.6, 'rgba(120,112,104,.28)'); r.addColorStop(1, 'rgba(120,112,104,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const m = this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }), 80); m.count = 0; m.frustumCulled = false; m.renderOrder = 2; this.scene.add(m); this.holeN = 0; }
    const o = this._ho ||= new THREE.Object3D(); let nx = 0, ny = 1, nz = 0; if (b && y > 0.12) { const e = [[x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1]].map(([k, i, j]) => [Math.abs(k), i, j]).filter(([, i, j]) => i * d.x + j * d.z < 0).sort((p, q) => p[0] - q[0])[0]; if (!e) return; nx = e[1]; ny = 0; nz = e[2]; }
    o.position.set(x + nx * 0.012, y + ny * 0.012, z + nz * 0.012); o.lookAt(x + nx, y + ny, z + nz); o.rotateZ(R() * 6); o.updateMatrix(); const i = this.holeN++ % 80; this.holes.setMatrixAt(i, o.matrix); this.holes.count = Math.min(80, this.holeN); this.holes.instanceMatrix.needsUpdate = true;
  }
  casing(x, y, z, rx, rz) {
    if (this.noCase) return;
    if (!this.shells) { const m = this.shells = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 6), new THREE.MeshStandardMaterial({ color: 0xc89a3c, metalness: 0.9, roughness: 0.3 }), 40); m.count = 0; m.frustumCulled = false; this.scene.add(m); this.sh = []; this.shN = 0; }
    this.sh[this.shN++ % 40] = { x, y, z, vx: rx * (1.6 + R()), vy: 1.6 + R(), vz: rz * (1.6 + R()), a: R() * 6, w: 10 + R() * 14, on: true }; this.shells.count = Math.min(40, this.shN);
  }
  shellsUpdate(dt) { if (!this.sh?.some((s) => s?.on)) return; const o = this._ho ||= new THREE.Object3D(); this.sh.forEach((s, i) => { if (s.on) { s.vy -= 9.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.a += s.w * dt; const gr = heightAt(s.x, s.z) + 0.007; if (s.y < gr) { s.y = gr; s.vy *= -0.35; s.vx *= 0.5; s.vz *= 0.5; s.w *= 0.4; if (Math.abs(s.vy) < 0.25) { s.on = false; } } } o.position.set(s.x, s.y, s.z); o.rotation.set(s.on ? s.a : Math.PI / 2, s.a, 0); o.updateMatrix(); this.shells.setMatrixAt(i, o.matrix); }); this.shells.instanceMatrix.needsUpdate = true; }
  muzzle(x, y, z) { this.spawn(this.adds, x, y, z, 0, 0, 0, 0.06, 0.9, 0, 1, 0.8, 0.45, 1); this.flash.position.set(x, y, z); this.flashT = 0.06; }
  tracer(ax, ay, az, bx, by, bz) { if (this.tracers.length >= 60) this.tracers.shift(); this.tracers.push({ a: [ax, ay, az], b: [bx, by, bz], t: 0.06 }); }
  explosion(x, y, z) {
    for (let i = 0; i < 60; i++) this.spawn(this.adds, x, y + 1, z, (R() - 0.5) * 14, R() * 10, (R() - 0.5) * 14, 0.6 + R() * 0.5, 2.2, 2, 1, 0.5 + R() * 0.3, 0.15, 1, 2.5, -1);
    for (let i = 0; i < 40; i++) this.spawn(this.parts, x, y + 1, z, (R() - 0.5) * 8, 2 + R() * 6, (R() - 0.5) * 8, 2.5 + R() * 1.5, 2.5, 5, 0.18, 0.16, 0.15, 0.75, 1.4, -0.5);
    this.sparks(x, y + 1, z, 30);
    this.boom.position.set(x, y + 3, z); this.boomT = 0.9; this.shake = Math.max(this.shake, 1);
  }
  // real bird shapes: body with folded wings on the ground, a separate pair of beating wings in the air, walking legs
  initPigeons() {
    const E = (r, x, y, z, sx, sy, sz, c, rot) => { const B = this._pb; B.add('a', new THREE.SphereGeometry(r, 12, 9), c, { pos: [x, y, z], scale: [sx, sy, sz], rot }); }, make = (f) => { this._pb = new Builder(); f(this._pb); return this._pb.merge(this._pb.parts.a); };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), im = (g) => { const m = new THREE.InstancedMesh(g, mat, 90); m.count = 0; m.castShadow = true; m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(270).fill(1), 3); this.scene.add(m); return m; };
    this.pigeonMesh = im(make((B) => { E(0.075, 0, 0.13, 0, 0.92, 0.95, 1.75, '#8f959e', [-0.22, 0, 0]); E(0.05, 0, 0.17, 0.095, 0.95, 1.35, 0.95, '#3f5a56', [0.35, 0, 0]); E(0.036, 0, 0.235, 0.125, 0.95, 1, 1.1, '#59626d'); B.add('a', new THREE.ConeGeometry(0.009, 0.036, 6), '#2c2a28', { pos: [0, 0.23, 0.175], rot: [Math.PI / 2 + 0.2, 0, 0] }); for (const s of [-1, 1]) E(0.0065, s * 0.031, 0.242, 0.138, 1, 1, 1, '#d8601c'); B.add('a', new THREE.BoxGeometry(0.07, 0.012, 0.13), '#5b616b', { pos: [0, 0.095, -0.18], rot: [0.12, 0, 0] }); B.add('a', new THREE.BoxGeometry(0.072, 0.013, 0.025), '#2e3238', { pos: [0, 0.09, -0.238], rot: [0.12, 0, 0] }); }));
    this.pigeonWing = im(make((B) => { for (const s of [-1, 1]) { E(0.07, s * 0.064, 0.145, -0.03, 0.28, 0.72, 1.75, '#a5abb3', [-0.16, 0, 0]); for (const z of [-0.075, -0.035]) B.add('a', new THREE.BoxGeometry(0.008, 0.07, 0.016), '#33373e', { pos: [s * 0.083, 0.14, z], rot: [-0.3, 0, 0] }); B.add('a', new THREE.CylinderGeometry(0.0045, 0.0045, 0.075, 5), '#c4543a', { pos: [s * 0.028, 0.035, 0.005] }); B.add('a', new THREE.BoxGeometry(0.026, 0.006, 0.042), '#c4543a', { pos: [s * 0.028, 0.003, 0.014] }); } }));
    const wing = (s) => make((B) => { const sh = new THREE.Shape([[0, 0.055], [0.16, 0.075], [0.31, 0.01], [0.27, -0.045], [0.15, -0.07], [0, -0.065]].map(([x, y]) => new THREE.Vector2(x * s, y))), g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.scale(1, 1, -1); B.add('a', g.toNonIndexed(), '#8b919a'); });
    this.pigeonL = im(wing(1)); this.pigeonR = im(wing(-1)); this.pigeons = []; this._pc = new THREE.Color();
  }
  addFlock(x, z, n = 14) { for (let i = 0; i < n && this.pigeons.length < 90; i++) this.pigeons.push({ hx: x, hz: z, x: x + (R() - 0.5) * 10, z: z + (R() - 0.5) * 10, y: 0.08, vy: 0, vx: 0, vz: 0, h: R() * 6.28, state: 'peck', t: R() * 3 }); }
  update(dt, cam, threats) {
    this.shellsUpdate(dt);
    const step = (list, pos, col, size, mesh) => {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]; p.life -= dt;
        if (p.life <= 0) { list.splice(i, 1); continue; }
        const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d; p.vy -= p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.fl && p.grav > 0) { p.y = p.fl; p.vy *= -0.3; }
        p.size = Math.max(0.01, p.size + p.grow * dt);
        const t = p.life / p.max;
        pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
        col[n * 4] = p.r; col[n * 4 + 1] = p.g; col[n * 4 + 2] = p.b; col[n * 4 + 3] = p.a * Math.min(1, t * 2);
        size[n] = p.size; n++;
      }
      mesh.geometry.setDrawRange(0, n);
      mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.attributes.color.needsUpdate = true; mesh.geometry.attributes.size.needsUpdate = true;
    };
    step(this.parts, this.pos, this.col, this.size, this.smokeMesh);
    step(this.adds, this.pos2, this.col2, this.size2, this.addMesh);
    // tracers
    let k = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; t.t -= dt; if (t.t <= 0) { this.tracers.splice(i, 1); continue; } this.tpos.set(t.a, k * 6); this.tpos.set(t.b, k * 6 + 3); k++; }
    this.tracerMesh.geometry.setDrawRange(0, k * 2); this.tracerMesh.geometry.attributes.position.needsUpdate = true;
    this.flashT -= dt; this.flash.intensity = this.flashT > 0 ? 60 : 0;
    this.boomT -= dt; this.boom.intensity = this.boomT > 0 ? Math.min(0.9, this.boomT) * 900 : 0;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.clock = (this.clock || 0) + dt;
    // pigeons: peck, scatter from threats, circle and land
    const m4 = this.pigeonMesh, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    let c = 0;
    for (const b of this.pigeons) {
      b.t -= dt;
      if (b.state === 'peck') {
        for (const th of threats) { if ((th.x - b.x) ** 2 + (th.z - b.z) ** 2 < (th.r || 4) ** 2) { b.state = 'fly'; b.vy = 4 + R() * 2; b.vx = (b.x - th.x) * 1.5 + (R() - 0.5) * 4; b.vz = (b.z - th.z) * 1.5 + (R() - 0.5) * 4; b.t = 4 + R() * 4; break; } }
        if (b.t < 0) { b.t = 0.5 + R() * 2; b.h += (R() - 0.5) * 2; b.x += Math.sin(b.h) * 0.3; b.z += Math.cos(b.h) * 0.3; }
      } else {
        b.vy += (8 - b.y) * dt * 0.8 - b.vy * dt * 0.5; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.h = Math.atan2(b.vx, b.vz);
        b.vx += ((b.hx - b.x) * 0.3 - b.vx * 0.2) * dt; b.vz += ((b.hz - b.z) * 0.3 - b.vz * 0.2) * dt;
        if (b.t < 0) { b.y -= dt * 3; if (b.y <= 0.08) { b.y = 0.08; b.state = 'peck'; b.t = 2; } }
      }
      if ((b.x - cam.x) ** 2 + (b.z - cam.z) ** 2 > 90 * 90) continue;
      const fly = b.state === 'fly', peck = !fly && b.t > 0.5 ? Math.max(0, Math.sin(b.t * 7)) * 0.75 : 0, gy = fly ? 0 : heightAt(b.x, b.z); b.sh ??= 0.72 + R() * 0.55; b.ph ??= R() * 6;
      e.set(fly ? -clamp(b.vy * 0.09, -0.5, 0.6) : peck, b.h, fly ? clamp(((b.h - (b.h0 ?? b.h)) || 0) * 3, -0.6, 0.6) : 0, 'YXZ'); b.h0 = b.h; q.setFromEuler(e); p.set(b.x, fly ? b.y : gy, b.z); M.compose(p, q, s); m4.setMatrixAt(c, M); this._pc.setScalar(b.sh); m4.setColorAt(c, this._pc);
      this.pigeonWing.setMatrixAt(c, fly ? HIDE : M); this.pigeonWing.setColorAt(c, this._pc); const beat = Math.sin(this.clock * 34 + b.ph) * (b.vy > -0.6 ? 0.95 : 0.25) + 0.15;
      for (const [w, k] of [[this.pigeonL, 1], [this.pigeonR, -1]]) { if (fly) { q2.setFromEuler(e2.set(0, 0, beat * k)); p2.set(k * 0.045, 0.16, 0.015).applyQuaternion(q).add(p); M2.compose(p2, q.clone().multiply(q2), s); w.setMatrixAt(c, M2); } else w.setMatrixAt(c, HIDE); w.setColorAt(c, this._pc); } c++;
    }
    for (const w of [m4, this.pigeonWing, this.pigeonL, this.pigeonR]) { w.count = c; w.visible = c > 0; w.instanceMatrix.needsUpdate = w.instanceColor.needsUpdate = true; }
  }
}
