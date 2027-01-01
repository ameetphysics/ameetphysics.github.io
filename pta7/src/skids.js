// Tire marks: dark ribbons laid down under sliding wheels, kept in one ring-buffer mesh so they cost a single draw call.
import { hyp } from './util.js';
import * as THREE from 'three';
import { heightAt } from './city.js';
const MAX = 1600;
export class Skids {
  constructor(scene) {
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(MAX * 12); this.al = new Float32Array(MAX * 4); const uv = new Float32Array(MAX * 8), ix = new Uint32Array(MAX * 6);
    for (let i = 0; i < MAX; i++) { uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); ix.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], i * 6); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide,
      vertexShader: 'attribute float al; varying float vA; varying vec2 vU; varying float vD; void main(){ vA = al; vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float vA; varying vec2 vU; varying float vD; void main(){ float e = smoothstep(0., .22, vU.x) * smoothstep(1., .78, vU.x); float tread = .82 + .18 * step(.5, fract(vU.x * 4.)); gl_FragColor = vec4(.018, .017, .018, vA * e * tread * (1. - smoothstep(90., 150., vD))); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh); this.n = 0; this.last = new Map(); this.dirty = false;
  }
  // wheel key, contact point, width, darkness 0..1 (0 lifts the wheel)
  mark(key, x, z, w, a) {
    let l = this.last.get(key); if (a <= 0.02) { if (l) this.last.delete(key); return; } const y = heightAt(x, z) + 0.035;
    if (!l) { this.last.set(key, { x, z, a: 0 }); return; } const dx = x - l.x, dz = z - l.z, d = hyp(dx, dz); if (d < 0.22) return; if (d > 5) { this.last.set(key, { x, z, a: 0 }); return; }
    const nx = -dz / d * w / 2, nz = dx / d * w / 2, L0 = l.e || [l.x + nx, y, l.z + nz, l.x - nx, y, l.z - nz], e = [x + nx, y, z + nz, x - nx, y, z - nz], i = this.n++ % MAX;
    this.pos.set([...L0, ...e], i * 12); this.al.set([l.a, l.a, a, a], i * 4); this.last.set(key, { x, z, a, e }); this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.dirty = false; const at = this.mesh.geometry.attributes; at.position.needsUpdate = at.al.needsUpdate = true; this.mesh.geometry.setDrawRange(0, Math.min(this.n, MAX) * 6); }
}
