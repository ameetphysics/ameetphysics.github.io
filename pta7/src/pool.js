// Eight-ball on the bar's pool table. The balls are a flat simulation (sliding, then rolling, with cushions and pocket
// jaws as line segments); the table, the cues and the people around it are real objects in the room.
import * as THREE from 'three';
import { Game, reach, palm, makeBall, makeCue } from './gameskit.js';
import { clamp, hyp, fmtMoney, R } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const HX = 0.56, HZ = 1.12, BED = 0.8, r = 0.0286; // half the playing surface, height of the cloth, ball radius
const C = 0.078, S = 0.064; // half-openings of the corner and side pockets, measured along the cushion
const SEG = []; // cushion noses and pocket jaws: x0, z0, x1, z1
for (const s of [-1, 1]) {
  for (const e of [-1, 1]) { SEG.push([s * HX, e * S, s * HX, e * (HZ - C)], [s * HX, e * S, s * (HX + 0.06), e * (S - 0.012)], [s * HX, e * (HZ - C), s * (HX + 0.06), e * (HZ - C + 0.05)], [e * (HX - C), s * HZ, e * (HX - C + 0.05), s * (HZ + 0.06)]); }
  SEG.push([-HX + C, s * HZ, HX - C, s * HZ]);
}
export const POCKETS = []; for (const z of [-1, 0, 1]) for (const x of [-1, 1]) POCKETS.push(z ? [x * (HX + 0.018), z * (HZ + 0.018), 0.062] : [x * (HX + 0.05), 0, 0.056]);
const HEAD = HZ / 2, FOOT = -HZ / 2;

// ---------------- the balls ----------------
export class Balls {
  constructor() { this.b = Array.from({ length: 16 }, (_, i) => ({ i, x: 0, z: 0, vx: 0, vz: 0, wx: 0, wz: 0, in: true })); this.rack(); }
  rack() {
    const o = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15]; for (const [i, k] of [[0, 1], [3, 5], [9, 11], [10, 14]]) if (R() < 0.5) [o[i], o[k]] = [o[k], o[i]]; let n = 0;
    for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++) { const b = this.b[o[n++]]; b.x = (k - row / 2) * (2 * r + 0.0004) + (R() - 0.5) * 0.0003; b.z = FOOT - row * (r * 1.7325 + 0.0003); }
    this.b[0].x = 0; this.b[0].z = HEAD; for (const b of this.b) { b.in = true; b.vx = b.vz = b.wx = b.wz = 0; } this.log(); this.still = true;
  }
  log() { this.first = 0; this.down = []; this.hits = []; }
  shoot(ang, speed) { const c = this.b[0]; this.log(); c.vx = Math.sin(ang) * speed; c.vz = Math.cos(ang) * speed; c.wx = c.wz = 0; this.still = false; this.t = 0; }
  // free of the other balls and inside the cushions
  clear(x, z, skip = 0) { return Math.abs(x) <= HX - r && Math.abs(z) <= HZ - r && this.b.every((b) => b.i === skip || !b.in || hyp(b.x - x, b.z - z) > 2 * r + 0.002); }
  step(dt) {
    if (this.still) return; this.t += dt; let top = 0; for (const b of this.b) if (b.in) top = Math.max(top, hyp(b.vx, b.vz)); const n = Math.min(60, Math.max(1, Math.ceil(top * dt / 0.009))), s = dt / n; for (let i = 0; i < n; i++) this.sub(s);
    this.still = this.t > 25 || this.b.every((b) => !b.in || b.vx === 0 && b.vz === 0); if (this.still) for (const b of this.b) b.vx = b.vz = b.wx = b.wz = 0;
  }
  sub(h) {
    const B = this.b;
    for (const b of B) {
      if (!b.in) continue; const v = hyp(b.vx, b.vz), sx = b.vx - b.wx, sz = b.vz - b.wz, sl = hyp(sx, sz);
      if (sl > 0.02) { const k = Math.min(1.9 * h, sl / 3.5) / sl; b.vx -= sx * k; b.vz -= sz * k; b.wx += sx * k * 2.5; b.wz += sz * k * 2.5; } // skidding until it rolls: follow and stun come out of this
      else if (v > 0) { const k = Math.max(0, 1 - 0.17 * h / v); if (v < 0.012) b.vx = b.vz = 0; else { b.vx *= k; b.vz *= k; } b.wx = b.vx; b.wz = b.vz; }
      b.x += b.vx * h; b.z += b.vz * h;
    }
    for (let i = 0; i < 16; i++) {
      const p = B[i]; if (!p.in) continue;
      for (let j = i + 1; j < 16; j++) {
        const o = B[j]; if (!o.in) continue; const dx = o.x - p.x, dz = o.z - p.z, q = dx * dx + dz * dz; if (q >= 4 * r * r || q < 1e-9) continue;
        const d = Math.sqrt(q), nx = dx / d, nz = dz / d, pen = (2 * r - d) / 2; p.x -= nx * pen; p.z -= nz * pen; o.x += nx * pen; o.z += nz * pen;
        const vn = (p.vx - o.vx) * nx + (p.vz - o.vz) * nz; if (vn <= 0) continue; const k = vn * 0.975; p.vx -= nx * k; p.vz -= nz * k; o.vx += nx * k; o.vz += nz * k; if (!i && !this.first) this.first = j; if (vn > 0.08) this.hits.push([0, vn, p.x, p.z]);
      }
      if (Math.abs(p.x) < HX - r && Math.abs(p.z) < HZ - r) continue;
      for (const [x0, z0, x1, z1] of SEG) {
        const ex = x1 - x0, ez = z1 - z0, k = clamp(((p.x - x0) * ex + (p.z - z0) * ez) / (ex * ex + ez * ez), 0, 1), dx = p.x - x0 - ex * k, dz = p.z - z0 - ez * k, d = hyp(dx, dz); if (d >= r || d < 1e-6) continue;
        const nx = dx / d, nz = dz / d; p.x += nx * (r - d); p.z += nz * (r - d); const vn = p.vx * nx + p.vz * nz; if (vn >= 0) continue; const e = 1.76; p.vx = (p.vx - nx * vn * e) * 0.985; p.vz = (p.vz - nz * vn * e) * 0.985; p.wx = p.vx * 0.7; p.wz = p.vz * 0.7; if (vn < -0.15) this.hits.push([1, -vn, p.x, p.z]);
      }
      for (const [x, z, c] of POCKETS) if (hyp(p.x - x, p.z - z) < c || Math.abs(p.x) > HX + 0.055 && Math.abs(p.z - z) < 0.12 && p.x * x > 0 || Math.abs(p.z) > HZ + 0.055 && Math.abs(p.x - x) < 0.12 && p.z * z > 0) { p.in = false; p.hole = [x, z]; p.drop = 0; p.sp = Math.min(1.2, hyp(p.vx, p.vz)); p.vx = p.vz = p.wx = p.wz = 0; this.down.push(p.i); break; }
    }
  }
  // nothing between two points for a ball to touch
  open(x0, z0, x1, z1, skip, w = 2 * r) { const ex = x1 - x0, ez = z1 - z0, l = ex * ex + ez * ez; return !this.b.some((b) => { if (!b.in || skip.includes(b.i)) return false; const k = clamp(((b.x - x0) * ex + (b.z - z0) * ez) / l, 0, 1); return hyp(b.x - x0 - ex * k, b.z - z0 - ez * k) < w; }); }
}

const isSolid = (i) => i > 0 && i < 8, isStripe = (i) => i > 8;
const kindOf = (i) => (isSolid(i) ? 0 : isStripe(i) ? 1 : -1);

// ---------------- the table in the room ----------------
const _q = new THREE.Quaternion(), _a = V(), Z = V(0, 0, 1);
export class PoolTable {
  constructor(room, x, z) {
    this.room = room; this.x = x; this.z = z; this.ox = room.grp.position.x + x; this.oz = room.grp.position.z + z;
    const wood = '#4a2616', cloth = '#1f6b4a', nose = '#195c3f'; room.box('wood', 2 * HX + 0.26, 0.16, 2 * HZ + 0.26, wood, x, BED - 0.17, z); room.box('vc', 2 * HX + 0.16, 0.012, 2 * HZ + 0.16, cloth, x, BED - 0.012, z);
    for (const s of [-1, 1]) for (const e of [-1, 1]) { room.cyl('wood', 0.075, 0.055, BED - 0.17, wood, x + s * (HX - 0.05), 0, z + e * (HZ - 0.12)); }
    for (const [px, pz] of POCKETS) { room.cyl('vc', 0.06, 0.06, 0.004, '#060606', x + px, BED - 0.001, z + pz, 20); }
    const rail = (w, d, rx, rz) => { room.box('wood', w, 0.045, d, wood, x + rx, BED - 0.003, z + rz); };
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) { const l = HZ - C - S, m = e * (S + HZ - C) / 2; room.box('vc', 0.035, 0.036, l, nose, x + s * (HX + 0.0175), BED, z + m); rail(0.07, l - 0.02, s * (HX + 0.07), m); }
      room.box('vc', 2 * (HX - C), 0.036, 0.035, nose, x, BED, z + s * (HZ + 0.0175)); rail(2 * (HX - C) - 0.02, 0.07, 0, s * (HZ + 0.07)); rail(0.03, 2 * HZ + 0.26, s * (HX + 0.115), 0); rail(2 * HX + 0.26, 0.03, 0, s * (HZ + 0.115));
      for (const k of [-3, -2, -1, 1, 2, 3]) room.box('vc', 0.012, 0.002, 0.012, '#e8e0cc', x + s * (HX + 0.07), BED + 0.042, z + k * HZ / 4);
    }
    room.box('vc', 0.52, 0.09, 0.05, '#0b0b0c', x, 0.55, z + HZ + 0.11); room.box('wood', 0.56, 0.03, 0.12, wood, x, 0.525, z + HZ + 0.17); room.solid(x, z, 2 * HX + 0.26, 2 * HZ + 0.26, 0.86);
    this.balls = new Balls(); this.mesh = this.balls.b.map((b) => { const m = makeBall(b.i, r); m.quaternion.setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)); room.grp.add(m); return m; });
    this.cues = [0, 1].map((i) => { const c = makeCue(); room.grp.add(c); c.home = [room.W / 2 - 0.05, 1.72, z - 0.2 + i * 0.12]; this.hang(c); return c; }); room.box('wood', 0.04, 0.09, 0.5, '#3a2014', room.W / 2 - 0.03, 1.5, z - 0.14); room.box('wood', 0.05, 0.03, 0.5, '#3a2014', room.W / 2 - 0.03, 0.27, z - 0.14);
    // the shaded lamp over the table; out of the way when you look down from above
    const L = this.lamp = new THREE.Group(), mk = (geo, c, y, glow) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...(glow ? { emissive: 0xffe2a8, emissiveIntensity: 1.4 } : {}) })); m.position.set(x, y, z); room.own.push(m.material); L.add(m); }; const sh = new THREE.CylinderGeometry(0.1, 0.24, 0.2, 4, 1, true); sh.rotateY(Math.PI / 4); sh.scale(1, 1, 4); mk(sh, '#17402e', 2.28); L.children[0].material.side = THREE.DoubleSide; mk(new THREE.BoxGeometry(0.3, 0.02, 1.25), '#fff2d0', 2.24, true); for (const e of [-0.5, 0.5]) { mk(new THREE.CylinderGeometry(0.008, 0.008, room.H - 2.36, 5), '#222', (room.H + 2.36) / 2); L.children[L.children.length - 1].position.z = z + e; } room.grp.add(L);
    room.lights.push({ x: room.grp.position.x + x, y: 1.95, z: room.grp.position.z + z, c: [1, 0.88, 0.66], k: 13 });
    // aiming marks on the cloth: the line to the ball, where the cue ball will be, and where the other one goes
    const gm = this.gm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }); room.own.push(gm); const bar = new THREE.PlaneGeometry(0.004, 1); bar.rotateX(-Math.PI / 2); bar.translate(0, 0, 0.5); const ring = new THREE.RingGeometry(r - 0.003, r, 28); ring.rotateX(-Math.PI / 2); this.guide = [new THREE.Mesh(bar, gm), new THREE.Mesh(ring, gm), new THREE.Mesh(bar, gm)]; for (const m of this.guide) { m.visible = false; room.grp.add(m); }
    this.sync(0);
  }
  hang(c) { c.position.set(c.home[0], c.home[1], c.home[2]); c.scale.z = 1; c.quaternion.setFromAxisAngle(_a.set(1, 0, 0), Math.PI / 2); }
  sync(dt) {
    const T = this, B = T.balls.b;
    for (const b of B) {
      const m = T.mesh[b.i]; if (b.in) { const dx = b.x - (b.ox ?? b.x), dz = b.z - (b.oz ?? b.z), d = hyp(dx, dz); if (d > 1e-5 && d < 0.6) { _q.setFromAxisAngle(_a.set(dz / d, 0, -dx / d), d / r); m.quaternion.premultiply(_q); } m.position.set(T.x + b.x, BED + r, T.z + b.z); m.visible = true; }
      else if (b.drop < 0.5) { b.drop += dt; const k = Math.min(1, b.drop * 6); m.position.set(T.x + b.x + (b.hole[0] - b.x) * k, BED + r - 9 * b.drop * b.drop * 0.5, T.z + b.z + (b.hole[1] - b.z) * k); m.visible = b.drop < 0.14; }
      else if (b.i) { m.visible = true; m.position.set(T.x - 0.22 + (T.tray?.indexOf(b.i) ?? 0) * 0.0585, 0.555 + r, T.z + HZ + 0.17); } else m.visible = false; // the ball return under the foot rail
      b.ox = b.x; b.oz = b.z;
    }
    const A = T.room.g.audio, H = T.balls.hits; let n = 0; for (const [k, v, x, z] of H) if (n++ < 4) A.burst(k ? { dur: 0.07, freq: 300, gain: Math.min(0.25, v * 0.08), x: T.ox + x, z: T.oz + z } : { dur: 0.03, freq: 3200, type: 'bandpass', q: 3, gain: Math.min(0.6, 0.08 + v * 0.16), x: T.ox + x, z: T.oz + z }); H.length = 0;
  }
  marks(on, ang) {
    const G = this.guide; for (const m of G) m.visible = on; if (!on) return; const B = this.balls.b, c = B[0], dx = Math.sin(ang), dz = Math.cos(ang); let best = 9, hit = null;
    for (const b of B) { if (!b.in || !b.i) continue; const ex = b.x - c.x, ez = b.z - c.z, f = ex * dx + ez * dz, s2 = ex * ex + ez * ez - f * f; if (f <= 0 || s2 >= 4 * r * r) continue; const d = f - Math.sqrt(4 * r * r - s2); if (d < best) { best = d; hit = b; } }
    if (!hit) best = Math.min(dx ? (Math.sign(dx) * (HX - r) - c.x) / dx : 9, dz ? (Math.sign(dz) * (HZ - r) - c.z) / dz : 9);
    const y = BED + 0.002, gx = c.x + dx * best, gz = c.z + dz * best; G[0].position.set(this.x + c.x + dx * r, y, this.z + c.z + dz * r); G[0].rotation.y = ang; G[0].scale.z = Math.max(0.001, best - 2 * r); G[1].position.set(this.x + gx, y, this.z + gz);
    G[2].visible = !!hit; if (hit) { const a = Math.atan2(hit.x - gx, hit.z - gz); G[2].position.set(this.x + hit.x, y, this.z + hit.z); G[2].rotation.y = a; G[2].scale.z = 0.05 + 0.2 * Math.max(0, Math.cos(a - ang)); }
  }
}

// ---------------- walking round the table: one number says where on the loop you are ----------------
const RX = HX + 0.4, RZ = HZ + 0.42, LOOP = 4 * (RX + RZ);
const at = (s, o) => { s = ((s % LOOP) + LOOP) % LOOP; const w = 2 * RX, d = 2 * RZ; if (s < w) { o.x = -RX + s; o.z = -RZ; } else if ((s -= w) < d) { o.x = RX; o.z = -RZ + s; } else if ((s -= d) < w) { o.x = RX - s; o.z = RZ; } else { o.x = -RX; o.z = RZ - (s - w); } return o; };
const near = (x, z) => { const cx = clamp(x, -RX, RX), cz = clamp(z, -RZ, RZ), e = [[RZ + cz, 0], [RX - cx, 1], [RZ - cz, 2], [RX + cx, 3]].sort((p, q) => p[0] - q[0])[0][1]; return [RX + cx, 2 * RX + RZ + cz, 2 * RX + 2 * RZ + RX - cx, 4 * RX + 2 * RZ + RZ - cz][e]; };
const P2 = {};

export class PoolGame extends Game {
  constructor(F, table, who) { super(F, 'pool'); this.T = table; this.B = table.balls; this.who = [who]; this.opp = who; this.home = null; this.aim = Math.PI; this.pull = 0; this.parked = [true, true]; this.ext = [null, null]; this.waitAt = [[RX + 1.15, RZ - 0.1], [-RX - 0.55, RZ + 0.75]]; }
  begin() { if (!super.begin()) return false; this.home = { x: this.ped.pos.x, z: this.ped.pos.z }; this.bodies = [this.ped, this.opp]; this.say(this.opp, R.pick(['Eight-ball. Bar rules. Scratch and I get it in hand.', 'You any good? Don\'t answer. Put up the money.', 'Rack \'em. Loser cries in the car.'])); return true; }
  clean() { this.T.marks(false); this.T.cues.forEach((c) => this.T.hang(c)); this.T.lamp.visible = true; this.g.hud.meter(false); this.g.hud.objective(''); if (!this.B.still) this.B.rack(); }
  left(g) { return this.B.b.filter((b) => b.in && kindOf(b.i) === g).length; }
  // what player n (0 you, 1 them) may hit first
  legal(n) { if (this.g0 == null) return this.B.b.filter((b) => b.in && b.i && b.i !== 8); const g = n ? 1 - this.g0 : this.g0, l = this.B.b.filter((b) => b.in && kindOf(b.i) === g); return l.length ? l : [this.B.b[8]]; }
  score() { const { g0 } = this, nm = ['solids', 'stripes'], txt = (n) => { const l = this.left(n ? 1 - g0 : g0); return l ? `${l} left` : 'on the eight'; }; this.g.hud.objective((g0 == null ? 'Open table' : `You have ${nm[g0]}, ${txt(0)}. ${this.opp.gname} ${txt(1)}`) + (this.note ? `<small>${this.note}</small>` : '')); }
  step(dt) {
    const T = this.T, k = { x: T.ox, z: T.oz }; this.B.step(dt); T.sync(dt);
    if (this.phase === 'bet') { const s = this.opp; this.look(k.x - 2.1, 1.75, k.z + 2.2, k.x, 0.8, k.z, 46, dt); this.idleAt(1, dt); this.idleAt(0, dt); if (this.betting('Bet')) { this.B.rack(); T.tray = []; this.g0 = null; this.broke = false; this.note = ''; this.turn = 0; this.skill = this.bi / 5; this.hand = false; this.s = near(this.ped.pos.x - k.x, this.ped.pos.z - k.z); this.so = near(s.pos.x - k.x, s.pos.z - k.z); this.score(); this.start(); } return; }
    const n = this.turn, me = this.bodies[n]; this.idleAt(1 - n, dt);
    if (this.phase === 'plan') { this.pull = 0; if (this.hand) { if (n) { this.spot(); this.hand = false; } else return this.go('place'); } if (n) this.plan(); else { const l = this.legal(0), c = this.B.b[0], b = l.sort((p, q) => hyp(p.x - c.x, p.z - c.z) - hyp(q.x - c.x, q.z - c.z))[0]; this.aim = this.broke ? Math.atan2(b.x - c.x, b.z - c.z) : Math.PI; this.turnK = 0; } this.go('aim'); }
    if (this.phase === 'place') { // ball in hand
      const c = this.B.b[0], dx = this.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), dz = this.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']), m = this.g.input.mouse; c.hx = clamp((c.hx ?? c.x) + dx * dt * 0.45 + (this.live ? m.dx * 0.0008 : 0), -HX + r, HX - r); c.hz = clamp((c.hz ?? c.z) + dz * dt * 0.45 + (this.live ? m.dy * 0.0008 : 0), -HZ + r, HZ - r);
      const ok = this.B.clear(c.hx, c.hz); c.in = true; c.x = c.hx; c.z = c.hz; T.sync(0); T.mesh[0].position.y += ok ? 0 : 0.05; this.keys(['A D W S', 'Move the cue ball'], ['E', ok ? 'Put it down' : 'No room there'], ['X', 'Leave']); this.look(k.x, 2.35, k.z + 1.35, k.x, 0.8, k.z - 0.02, 62, dt); this.around(0, near(k.x ? c.x : 0, c.z + 0.6), dt); if (this.t > 0.3 && ok && this.act2()) { this.hand = false; c.hx = c.hz = undefined; this.go('plan'); } return;
    }
    if (this.phase === 'aim' || this.phase === 'draw') {
      const set = this.stand(n, dt); if (n) this.think(dt, set); else this.mine(dt, set); T.marks(!n && !this.shot, this.aim); this.lens(dt, n);
    } else if (this.phase === 'stroke') {
      this.pull = Math.max(-0.12, this.pull - dt * (3 + this.power * 9)); this.stand(n, dt); this.lens(dt, n); T.marks(false);
      if (this.pull <= 0 && !this.shot) { this.shot = true; const p = this.power; this.B.shoot(this.aim, 0.35 + 5.6 * Math.pow(p, 1.45)); this.g.audio.burst({ dur: 0.035, freq: 1500, type: 'bandpass', q: 2, gain: 0.15 + p * 0.3, x: k.x, z: k.z }); }
      if (this.shot && this.t > 0.55) this.go('roll');
    } else if (this.phase === 'roll') {
      this.anim(me, dt, 'idle'); this.cueUp(n); const top = this.g.camRig.mode === 1; this.look(k.x + (top ? 0 : 1.15 * Math.sign(0.01 - this.B.b[0].x)), top ? 2.95 : 2.15, k.z + (top ? 0.02 : 1.75), k.x, 0.8, k.z, top ? 56 : 50, dt, 2.5); if (this.B.still && this.t > 0.5) this.result();
    } else if (this.phase === 'over') { this.idleAt(n, dt); this.look(k.x - 2.1, 1.75, k.z + 2.2, k.x, 0.95, k.z, 46, dt, 2); if (this.t > 3) { this.g.hud.objective(''); this.go('bet'); } }
  }
  lens(dt, n) {
    const T = this.T, c = this.B.b[0], X = T.ox + c.x, Zz = T.oz + c.z, s = Math.sin(this.aim), z = Math.cos(this.aim), top = this.g.camRig.mode === 1; T.lamp.visible = false;
    if (top) this.look(T.ox + 0.02, 2.98, T.oz, T.ox, 0.8, T.oz, 60, dt); else if (n) this.look(T.ox - 1.7 * s - z * 1.1, 1.85, T.oz - 1.9 * z + s * 1.1, X, 0.85, Zz, 48, dt, 2.5); else this.look(X - s * 0.5, 1.72, Zz - z * 0.5, X + s * 0.62, 0.72, Zz + z * 0.62, 52, dt, 9);
  }
  // your shot: turn the cue, hold to draw it back, let go to shoot
  mine(dt, set) {
    const inp = this.g.input, m = inp.mouse, d = this.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']); this.turnK = d ? Math.min(1.5, (this.turnK || 0) + dt * 1.6) : 0; if (this.live) this.aim += d * (0.05 + this.turnK * this.turnK * 0.7) * dt - (this.phase === 'aim' ? m.dx * 0.0011 : 0);
    if (this.phase === 'aim') {
      this.keys(['A D', 'Aim'], ['E', 'Hold, let go to shoot'], ['V', this.g.camRig.mode === 1 ? 'Close view' : 'From above'], ['X', 'Leave']); this.g.hud.meter(false);
      if (this.t > 0.3 && set && (this.down('KeyE') || this.live && m.l)) { this.go('draw'); }
    } else {
      this.keys(['E', 'Let go to shoot'], ['X', 'Leave']); const u = (this.t * 0.62) % 2, p = u < 1 ? u : 2 - u; this.pull = p * 0.3; this.g.hud.meter(true, p, [0, p]);
      if (!(this.down('KeyE') || this.live && m.l)) { this.power = Math.max(0.03, p); this.shot = false; this.g.hud.meter(false); this.go('stroke'); }
    }
  }
  think(dt, set) { // the other player lines it up, takes a couple of practice strokes, then shoots
    this.keys(['V', this.g.camRig.mode === 1 ? 'Close view' : 'From above'], ['X', 'Leave']); if (!set) { this.t = 0; return; } this.pull = this.t < 0.5 ? 0 : 0.09 * (1 - Math.cos((this.t - 0.5) * 5.5)) * (0.6 + this.power * 0.8); if (this.t > 0.5 + 2.6) { this.shot = false; this.go('stroke'); }
  }
  plan() {
    const B = this.B, c = B.b[0], sd = 0.03 - this.skill * 0.021; let best = null;
    if (!this.broke) { this.aim = Math.PI + (R() - 0.5) * 0.03; this.power = 0.85 + R() * 0.12; return; }
    for (const b of this.legal(1)) for (const [px, pz] of POCKETS) { const ax = px - b.x, az = pz - b.z, l = hyp(ax, az) || 1, gx = b.x - ax / l * 2 * r, gz = b.z - az / l * 2 * r, dx = gx - c.x, dz = gz - c.z, d = hyp(dx, dz) || 1e-3, cut = (dx * ax + dz * az) / (d * l); if (cut < 0.28 || Math.abs(gx) > HX - r || Math.abs(gz) > HZ - r || !B.open(b.x, b.z, px * 0.95, pz * 0.97, [b.i, 0]) || !B.open(c.x, c.z, gx, gz, [b.i, 0])) continue; const s = cut * 2 - d * 0.35 - l * 0.6 + (px * px < 0.4 && pz === 0 ? -0.3 : 0) + R() * 0.25; if (!best || s > best.s) best = { s, a: Math.atan2(dx, dz), p: clamp(0.34 + (d + l) * 0.13 + (1 - cut) * 0.25, 0.32, 0.72) }; }
    if (!best) { const l = this.legal(1).map((b) => ({ a: Math.atan2(b.x - c.x, b.z - c.z), d: hyp(b.x - c.x, b.z - c.z) + (B.open(c.x, c.z, b.x, b.z, [b.i, 0]) ? 0 : 5), p: 0.4 })).sort((p, q) => p.d - q.d); best = l[0]; }
    const g = (R() + R() + R() - 1.5) * 1.15; this.aim = best.a + g * sd; this.power = clamp(best.p + (R() - 0.5) * 0.08, 0.2, 1);
  }
  spot() { const c = this.B.b[0]; let x = 0, z = HEAD; for (let k = 0; k < 60 && !this.B.clear(x, z); k++) { x = (R() - 0.5) * (HX * 1.7); z = R() * (HZ - 0.1); } c.x = x; c.z = z; c.in = true; }
  // ---- the bodies
  sOf(n) { return n ? this.so : this.s; }
  around(n, to, dt) { // along the loop, the short way
    this.ext[n] = null; const p = this.bodies[n], k = this.T; let s = this.sOf(n), d = ((to - s) % LOOP + LOOP) % LOOP; if (d > LOOP / 2) d -= LOOP; at(s, P2); const off = hyp(p.pos.x - k.ox - P2.x, p.pos.z - k.oz - P2.z);
    if (off > 0.12) { this.walk(p, k.ox + P2.x, k.oz + P2.z, Math.atan2(k.ox - p.pos.x, k.oz - p.pos.z), dt, 1.7); this.cueUp(n); return 9; }
    const v = Math.min(1.9, Math.abs(d) * 5), m = Math.sign(d) * Math.min(Math.abs(d), v * dt); s += m; if (n) this.so = s; else this.s = s; at(s, P2); const dx = k.ox + P2.x - p.pos.x, dz = k.oz + P2.z - p.pos.z; p.pos.x += dx; p.pos.z += dz; if (Math.abs(d) > 0.2) { this.face(p, Math.atan2(dx, dz), dt); this.anim(p, dt, 'walk', Math.max(0.6, v)); this.cueUp(n); } return Math.abs(d);
  }
  stand(n, dt) { // behind the cue ball, bent over the shot
    const p = this.bodies[n], T = this.T, c = this.B.b[0], X0 = this.ext[n]; if (X0) { p.pos.x -= X0[0]; p.pos.z -= X0[1]; this.ext[n] = null; } const s = Math.sin(this.aim), z = Math.cos(this.aim), tx = Math.abs(s) > 1e-4 ? (RX + Math.sign(s) * c.x) / Math.abs(s) : 9, tz = Math.abs(z) > 1e-4 ? (RZ + Math.sign(z) * c.z) / Math.abs(z) : 9, D0 = Math.min(tx, tz), D = Math.max(D0, 0.98), d = this.around(n, near(c.x - s * D0, c.z - z * D0), dt); if (d > 0.2) { this.bent = 0; return false; }
    // where the cue lies: from the ball back to the hip, tip a touch above the middle
    this.bent = Math.min(1, (this.bent || 0) + dt * 3); { const e = (D - D0) * this.bent; this.ext[n] = [-s * e, -z * e]; p.pos.x -= s * e; p.pos.z -= z * e; } this.face(p, this.aim + 0.12, dt, 10); this.anim(p, dt, 'cueshot'); const cue = T.cues[n], el = 0.085, back = 0.045 + this.pull; const bx = -s * Math.cos(el), by = Math.sin(el), bz = -z * Math.cos(el), X = c.x + bx * back, Y = BED + r + by * back + 0.003, Q = c.z + bz * back;
    if (this.shot && this.phase !== 'aim') { this.tip ||= [X, Y, Q]; } else this.tip = null; const [x0, y0, z0] = this.tip ? [this.tip[0] + s * 0.05, this.tip[1], this.tip[2] + z * 0.05] : [X, Y, Q];
    cue.position.set(T.x + x0, y0, T.z + z0); cue.quaternion.setFromUnitVectors(Z, _a.set(bx, by, bz)); cue.scale.z = Math.max(1, (D + 0.2) / 1.45);
    if (n) p.char.root.updateMatrixWorld(true); const f = Math.max(0.3, D - 0.66) - back, g = Math.max(f + 0.42, D - 0.02) + 0.0; const on = (side, l, dy, c2) => reach(p.char, side, T.ox + x0 + bx * l, y0 + by * l + dy, T.oz + z0 + bz * l, this.bent, c2); on('Left', f, 0.045, 0.3); if (this.bent > 0.7) palm(p.char, 'Left', this.aim, 0.25); on('Right', g, 0.05, 0.9); return this.bent >= 1;
  }
  cueUp(n) { const p = this.bodies[n], c = this.T.cues[n], T = this.T, sh = Math.sin(p.h), ch = Math.cos(p.h), x = p.pos.x - ch * 0.3 + sh * 0.22, z = p.pos.z + sh * 0.3 + ch * 0.22; c.position.set(x - T.ox + T.x, 1.47, z - T.oz + T.z); c.scale.z = 1; c.quaternion.setFromUnitVectors(Z, _a.set(0, -1, 0)); reach(p.char, 'Right', x - sh * 0.05, 1.16, z - ch * 0.05, 1, 0.85); }
  idleAt(n, dt) { // out of the way with the cue on the floor, watching
    const p = this.bodies[n], [x, z] = this.waitAt[1 - n], T = this.T; if (this.phase !== 'bet' && !this.parked[n]) { const q = near(x, z), d = this.around(n, q, dt); if (d > 0.1) { this.cueUp(n); return; } this.parked[n] = true; }
    if (this.phase === 'bet' && this.t < 0.02) this.parked[n] = true; if (this.phase === 'bet' && n === 0) { this.anim(p, dt, 'idle'); this.face(p, Math.atan2(T.ox - p.pos.x, T.oz - p.pos.z), dt); this.cueUp(n); return; }
    this.walk(p, T.ox + x, T.oz + z, Math.atan2(T.ox - x - T.ox, T.oz - z - T.oz), dt); this.cueUp(n);
  }
  start() { this.parked[this.turn] = false; this.shot = false; this.score(); this.go('plan'); }
  // ---- the rules
  result() {
    const B = this.B, n = this.turn, first = B.first, down = B.down, eight = down.includes(8), white = down.includes(0), brk = !this.broke; for (const i of down) if (i) this.T.tray.push(i); this.broke = true; this.T.lamp.visible = false;
    const mine = this.g0 == null ? null : n ? 1 - this.g0 : this.g0, before = (g) => B.b.filter((b) => kindOf(b.i) === g && (b.in || down.includes(b.i))).length, onEight = mine != null && before(mine) === 0; let foul = white ? 'Scratch' : !first ? 'Nothing hit' : !brk && mine != null && (onEight ? first !== 8 : kindOf(first) !== mine) ? 'Wrong ball first' : !brk && mine == null && first === 8 ? 'Eight first' : '';
    if (eight && brk && !white) { const b = B.b[8]; this.T.tray.splice(this.T.tray.indexOf(8), 1); b.in = true; b.x = 0; b.z = FOOT; for (let k = 0; k < 20 && !B.clear(b.x, b.z, 8); k++) b.z -= 0.03; b.ox = b.x; b.oz = b.z; } // the eight on the break comes back up
    else if (eight) return this.finish(onEight && !foul ? n : 1 - n, onEight && !foul ? '' : white ? 'scratched on the eight' : 'sank the eight early');
    if (this.g0 == null && !brk && !foul) { const k = down.find((i) => i && i !== 8); if (k) { const g = kindOf(k); this.g0 = n ? 1 - g : g; } }
    const own = this.g0 == null ? null : n ? 1 - this.g0 : this.g0, made = down.some((i) => i && i !== 8 && (own == null || kindOf(i) === own)); if (white) B.b[0].ox = undefined;
    if (foul) { this.note = `${foul}. ${n ? 'You have' : this.opp.gname + ' has'} ball in hand.`; this.hand = true; this.turn = 1 - n; if (white) { this.spot(); } } else { this.note = ''; if (!made) this.turn = 1 - n; }
    if (this.turn !== n) { this.parked[n] = false; } if (R() < 0.45 || foul) this.say(this.opp, R.pick(foul ? (n ? ['Ah, for the love of...', 'Table rolls funny. Always has.'] : ['Thank you kindly.', 'That\'ll cost you, hon.']) : made ? (n ? ['Like butter.', 'Down she goes.', 'My pop taught me that one.'] : ['Lucky. That was lucky.', 'All right, all right, I see you.', 'Who taught you that?']) : n ? ['Who moved the pocket?', 'Bump the lights, did ya?'] : ['Tough leave.', 'Close. Close don\'t pay though.']));
    this.start();
  }
  finish(w, how) {
    const F = this.F, g = this.g, st = F.st.stake, win = w === 0; if (win) { F.win(2); this.opp.lost = (this.opp.lost || 0) + 1; } else F.lose(); F.tally('pool', win);
    g.big(win ? 'You win' : 'You lose', how ? `${this.turn ? this.opp.gname : 'You'} ${how}. ${win ? '+' : '-'}${fmtMoney(st)}` : `${win ? '+' : '-'}${fmtMoney(st)}`, 3); this.say(this.opp, R.pick(win ? ['Take it. Take it before I count it.', 'Beginner\'s luck. Come back tomorrow.'] : ['Pleasure doin\' business.', 'And that\'s how my kid gets braces.']), 3); this.parked = [false, false]; this.go('over'); g.skill('charisma', 0.3); this.T.lamp.visible = true;
  }
}
