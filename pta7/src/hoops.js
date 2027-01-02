// Seger Park basketball: a simulated ball (rim, glass, floor), a net that moves when it is hit,
// jump shots, rebounders who pass the ball back, and people on the sideline who react to every shot.
import * as THREE from 'three';
import { R, clamp, angDiff, hyp } from './util.js';
import { heightAt } from './city.js';

const G = 9.81, BALL_R = 0.12, RIM_R = 0.235, RIM_W = 0.013;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const t1 = V(), t2 = V(), t3 = V(), UP = V(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4();

function ballMaterial() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#c4622a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(90,35,10,.22)' : 'rgba(255,190,130,.14)'; g.fillRect(Math.random() * 512, Math.random() * 256, 1.6, 1.6); }
  g.strokeStyle = '#1b120d'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); for (const x of [0, 256, 512]) { g.moveTo(x, 0); g.lineTo(x, 256); }
  g.stroke(); for (const x of [128, 384]) { g.beginPath(); g.ellipse(x, 128, 62, 104, 0, 0, 7); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.72 });
}

// ---------------- net: rings of points hung from the rim, each on a spring and tied to its neighbours ----------------
const COLS = 12, ROWS = 6;
class Net {
  constructor(scene, rim, mat) {
    this.rim = rim; this.p = []; this.o = new Float32Array(COLS * ROWS * 3); this.v = new Float32Array(COLS * ROWS * 3); this.awake = 1;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const a = (c + (r % 2) * 0.5) / COLS * Math.PI * 2, k = r / (ROWS - 1), rad = RIM_R * (1 - 0.42 * Math.pow(k, 0.8)); this.p.push(V(Math.cos(a) * rad, -0.02 - k * 0.42, Math.sin(a) * rad)); }
    this.segs = []; const id = (r, c) => r * COLS + (c + COLS) % COLS;
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS; c++) { this.segs.push([id(r, c), id(r + 1, c)], [id(r, c), id(r + 1, r % 2 ? c + 1 : c - 1)]); }
    const cyl = new THREE.CylinderGeometry(0.0055, 0.0055, 1, 4, 1, true);
    this.mesh = new THREE.InstancedMesh(cyl, mat, this.segs.length); this.mesh.frustumCulled = false; this.mesh.position.copy(rim); scene.add(this.mesh); this.draw();
  }
  kick(x, y, z) { for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const i = (r * COLS + c) * 3, k = r / ROWS; this.v[i] += x * k; this.v[i + 1] += y * k; this.v[i + 2] += z * k; } this.awake = 2.5; }
  step(dt, balls) {
    if (this.awake <= 0) return; const { o, v, p } = this; let e = 0;
    for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const n = r * COLS + c, i = n * 3, up = ((r - 1) * COLS + c) * 3, dn = r < ROWS - 1 ? ((r + 1) * COLS + c) * 3 : -1, l = (r * COLS + (c + COLS - 1) % COLS) * 3, q = (r * COLS + (c + 1) % COLS) * 3;
      for (let k = 0; k < 3; k++) { const m = dn < 0 ? (o[up + k] + o[l + k] + o[q + k]) / 3 : (o[up + k] + o[dn + k] + o[l + k] + o[q + k]) / 4; v[i + k] += (-70 * o[i + k] + 520 * (m - o[i + k]) - 5.2 * v[i + k]) * dt; }
      for (const b of balls) {
        const bx = b.p.x - this.rim.x - p[n].x - o[i], by = b.p.y - this.rim.y - p[n].y - o[i + 1], bz = b.p.z - this.rim.z - p[n].z - o[i + 2], d = hyp(bx, by, bz);
        if (d < BALL_R + 0.02 && d > 1e-4) { const pen = BALL_R + 0.02 - d; o[i] -= bx / d * pen; o[i + 1] -= by / d * pen * 0.5; o[i + 2] -= bz / d * pen; v[i + 1] += (b.v.y * 0.7 - v[i + 1]) * 0.35; v[i] -= bx / d * 0.5; v[i + 2] -= bz / d * 0.5; this.awake = 2.5; }
      }
    }
    for (let i = COLS * 3; i < o.length; i++) { o[i] = clamp(o[i] + v[i] * dt, -0.22, 0.22); e += Math.abs(v[i]); }
    this.awake -= dt; if (e < 0.05) this.awake = Math.min(this.awake, 0.1);
  }
  draw() {
    const at = (n, out) => out.set(this.p[n].x + this.o[n * 3], this.p[n].y + this.o[n * 3 + 1], this.p[n].z + this.o[n * 3 + 2]);
    this.segs.forEach(([a, b], k) => { at(a, t1); at(b, t2); t3.subVectors(t2, t1); const l = t3.length() || 1e-3; Q.setFromUnitVectors(UP, t3.multiplyScalar(1 / l)); M4.compose(t1.add(t2).multiplyScalar(0.5), Q, t3.set(1, l, 1)); this.mesh.setMatrixAt(k, M4); });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

class Ball {
  constructor(scene, geo, mat) { this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; scene.add(this.mesh); this.p = V(0, BALL_R, 0); this.v = V(); this.w = V(); this.mode = 'free'; this.scored = false; this.touched = 0; }
  launch(from, vel) { this.p.copy(from); this.v.copy(vel); this.mode = 'fly'; this.scored = false; this.touched = 0; this.done = null; this.air = 0; this.w.set(vel.z, 0, -vel.x).multiplyScalar(-2.2); }
}

// ---------------- one hoop: physics + shot cycle for whoever is shooting ----------------
export class Court {
  constructor(g, hoops) {
    this.g = g; const scene = g.scene; this.balls = []; this.games = []; this.reacts = []; this.acc = 0;
    this.geo = new THREE.SphereGeometry(BALL_R, 24, 16); this.mat = ballMaterial();
    const steel = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.6 }), orange = new THREE.MeshStandardMaterial({ color: 0xe0501c, roughness: 0.4, metalness: 0.35 });
    const cord = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9 }); const bt = document.createElement('canvas'); bt.width = 360; bt.height = 210; const c = bt.getContext('2d');
    c.fillStyle = '#e9edf0'; c.fillRect(0, 0, 360, 210); c.strokeStyle = '#20252b'; c.lineWidth = 9; c.strokeRect(5, 5, 350, 200); c.strokeStyle = '#d8451a'; c.lineWidth = 9; c.strokeRect(119, 86, 122, 92);
    const tex = new THREE.CanvasTexture(bt); tex.colorSpace = THREE.SRGBColorSpace; const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25 });
    this.hoops = hoops.map((h) => {
      // (dx, dz): unit vector from the court to the hoop. Each hoop is built in its own frame, where that way is +x
      const ex = h.x - h.shootFrom.x, ez = h.z - h.shootFrom.z, dx = Math.abs(ex) > Math.abs(ez) ? Math.sign(ex) : 0, dz = dx ? 0 : Math.sign(ez), rim = V(h.x, h.y, h.z), frame = new THREE.Group(); frame.position.set(h.x, 0, h.z); frame.rotation.y = Math.atan2(-dz, dx); scene.add(frame);
      const add = (geo, m, x, y, z, rz = 0, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; frame.add(o); return o; };
      const ring = add(new THREE.TorusGeometry(RIM_R, RIM_W, 8, 36), orange, 0, rim.y, 0, 0, Math.PI / 2);
      const bx = 0.4; // glass front face is 0.38 m behind the ring centre
      add(new THREE.BoxGeometry(0.04, 1.07, 1.83), [face, face, steel, steel, steel, steel], bx, 3.42, 0);
      add(new THREE.BoxGeometry(0.16, 0.07, 0.16), orange, RIM_R + 0.07, rim.y - 0.02, 0);
      add(new THREE.CylinderGeometry(0.09, 0.11, 3.1, 16), steel, 1.5, 1.55, 0); const arm = add(new THREE.CylinderGeometry(0.06, 0.07, 1.25, 12), steel, 0.95, 3.28, 0); arm.rotation.z = Math.PI / 2 - 0.32;
      add(new THREE.CylinderGeometry(0.2, 0.2, 1.7, 16), new THREE.MeshStandardMaterial({ color: 0x24508a, roughness: 0.85 }), 1.5, 0.95, 0); // pole pad
      return { dx, dz, rim, ring, at: (a, b) => ({ x: rim.x - dx * a + Math.abs(dz) * b, z: rim.z - dz * a + Math.abs(dx) * b }), net: new Net(scene, rim, cord), shootFrom: h.shootFrom, shake: 0 };
    });
    const [a, b] = this.hoops; this.mid = { x: (a.rim.x + b.rim.x) / 2, z: (a.rim.z + b.rim.z) / 2 }; // the ball stays on the court (sideline and fence)
    const along = hyp(a.rim.x - b.rim.x, a.rim.z - b.rim.z) / 2 + 1.6, across = 7.7; this.ext = a.dx ? { x: along, z: across } : { x: across, z: along };
  }
  ball() { const b = new Ball(this.g.scene, this.geo, this.mat); this.balls.push(b); return b; }
  dropBall(b) { this.g.scene.remove(b.mesh); const i = this.balls.indexOf(b); if (i >= 0) this.balls.splice(i, 1); }

  physics(dt) {
    const au = this.g.audio;
    for (const b of this.balls) {
      if (b.mode === 'held') continue;
      b.v.y -= G * dt; const py = b.p.y; b.p.addScaledVector(b.v, dt); b.air += dt;
      if (b.mode === 'pass') { if ((b.passT -= dt) <= 0) b.mode = 'arrived'; continue; }
      for (const h of this.hoops) {
        const dx = b.p.x - h.rim.x, dz = b.p.z - h.rim.z; if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6 || b.p.y < 2) continue;
        // rim: nearest point on the ring
        const d = hyp(dx, dz) || 1e-4; t1.set(h.rim.x + dx / d * RIM_R, h.rim.y, h.rim.z + dz / d * RIM_R); t2.subVectors(b.p, t1); const l = t2.length();
        if (l < BALL_R + RIM_W && l > 1e-5) { t2.multiplyScalar(1 / l); b.p.copy(t1).addScaledVector(t2, BALL_R + RIM_W); const vn = b.v.dot(t2); if (vn < 0) { b.v.addScaledVector(t2, -1.52 * vn); if (vn < -0.5) { au.rim(Math.min(1, -vn / 5), b.p.x, b.p.z); h.shake = Math.min(1, -vn / 5); h.net.kick(-t2.x * 0.6 * -vn * 0.3, vn * 0.12, -t2.z * 0.6 * -vn * 0.3); } b.touched++; } }
        // glass
        const px = h.rim.x + h.dx * 0.4, pz = h.rim.z + h.dz * 0.4, tx = h.dx ? 0.02 : 0.915, tz = h.dx ? 0.915 : 0.02, nx = clamp(b.p.x, px - tx, px + tx), ny = clamp(b.p.y, 2.885, 3.955), nz = clamp(b.p.z, pz - tz, pz + tz); t2.set(b.p.x - nx, b.p.y - ny, b.p.z - nz); const g = t2.length();
        if (g < BALL_R && g > 1e-5) { t2.multiplyScalar(1 / g); b.p.set(nx, ny, nz).addScaledVector(t2, BALL_R); const vn = b.v.dot(t2); if (vn < 0) { b.v.addScaledVector(t2, -1.68 * vn); if (vn < -0.6) au.board(Math.min(1, -vn / 6), b.p.x, b.p.z); b.touched++; } }
        // through the ring, going down
        if (!b.scored && py >= h.rim.y && b.p.y < h.rim.y && b.v.y < 0 && d < RIM_R - 0.02) { b.scored = true; b.net = h; au.swish(b.p.x, b.p.z); h.net.kick(0, b.v.y * 0.25, 0); }
      }
      if (b.net) { if (b.p.y > b.net.rim.y - 0.5) { const k = Math.exp(-7 * dt); b.v.x *= k; b.v.z *= k; if (b.v.y < -2.8) b.v.y = -2.8 + (b.v.y + 2.8) * Math.exp(-14 * dt); } else { b.net.net.kick(0, 0.9, 0); b.net = null; } }
      const fl = heightAt(b.p.x, b.p.z) + 0.03 + BALL_R;
      if (b.p.y < fl) { b.p.y = fl; if (b.v.y < -0.35) { au.ballBounce(Math.min(1, -b.v.y / 6), b.p.x, b.p.z); b.v.y *= -0.74; b.v.x *= 0.93; b.v.z *= 0.93; } else { b.v.y = 0; const k = Math.exp(-0.55 * dt); b.v.x *= k; b.v.z *= k; } b.w.set(b.v.z, 0, -b.v.x).multiplyScalar(1 / BALL_R); b.grounded = true; }
      for (const k of ['x', 'z']) { const o = b.p[k] - this.mid[k], e = this.ext[k]; if (Math.abs(o) > e) { b.p[k] = this.mid[k] + e * Math.sign(o); b.v[k] *= -0.5; } }
    }
    for (const h of this.hoops) h.net.step(dt, this.balls);
  }

  update(dt) {
    const g = this.g, P = g.player.pos, near = hyp(P.x - this.mid.x, P.z - this.mid.z) < 130;
    this.ambient(dt, near); if (!near && !this.games.length) return;
    this.sideline();
    for (const s of this.games) s.update(dt);
    this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= 1 / 120) { this.physics(1 / 120); this.acc -= 1 / 120; }
    for (const s of this.games) s.after(dt);
    for (const b of this.balls) { b.mesh.position.copy(b.p); const w = b.w.length(); if (w > 0.01 && b.mode !== 'held') { Q.setFromAxisAngle(t1.copy(b.w).multiplyScalar(1 / w), w * dt); b.mesh.quaternion.premultiply(Q); } }
    for (const h of this.hoops) { if (h.net.awake > 0) h.net.draw(); if (h.shake > 0.01) { h.shake *= Math.exp(-6 * dt); h.ring.rotation.x = Math.PI / 2 + Math.sin(g.time * 70) * 0.03 * h.shake; } }
    // queued crowd reactions, each a beat apart so nobody moves in unison
    for (let i = this.reacts.length - 1; i >= 0; i--) { const r = this.reacts[i]; r.delay -= dt; if (r.delay > 0) continue; if (!r.on) { r.on = true; if (r.p.state === 'crowd') { r.old = r.p.hoopIdle; r.p.idleAnim = r.anim; r.p.char.setExpression(r.good ? 1 : 2); } } r.t -= dt; if (r.anim === 'clap' && r.good) { r.c = (r.c || 0) - dt; if (r.c <= 0) { r.c = 0.42; g.audio.clapSound(r.p.pos.x, r.p.pos.z); } } if (r.t <= 0) { r.p.idleAnim = r.old || 'idle'; r.p.char.setExpression(0); this.reacts.splice(i, 1); } }
  }
  fans() { return this.g.peds.list.filter((p) => p.crowdKind === 'hoops' && !p.dead && p.state === 'crowd'); }
  // spectators line the sideline and follow the hoop that is in play
  sideline() {
    const f = this.fans(), h = (this.games.find((s) => s.isPlayer) || this.games[0])?.hoop || this.hoops[1];
    f.forEach((p, i) => {
      if (p.seat === undefined) { p.seat = i; p.hoopIdle = R.pick(['idle', 'idle', 'phone']); p.idleAnim = p.hoopIdle; }
      // everyone stays on the side of the court they arrived on
      p.side ??= (h.dx ? p.pos.z - h.rim.z : p.pos.x - h.rim.x) > 0 ? 1 : -1; p.home = h.at(1.6 + p.seat * 1.25, p.side * (7.35 + (p.seat % 3) * 0.2));
      if (hyp(p.pos.x - p.home.x, p.pos.z - p.home.z) < 1.6) p.h += angDiff(p.h, Math.atan2(h.at(2, 0).x - p.pos.x, h.at(2, 0).z - p.pos.z)) * 0.08;
    });
  }
  react(good, streak, hoop, close) {
    const g = this.g, f = this.fans(); if (!f.length) return; const x = hoop.rim.x, z = hoop.rim.z;
    for (const p of f) { if (this.reacts.some((r) => r.p === p)) continue; if (R() < (good ? 0.9 : close ? 0.75 : 0.35)) this.reacts.push({ p, good, delay: 0.08 + R() * 0.4, t: good ? 1.3 + R() * 1.1 + (streak > 2 ? 1 : 0) : 1 + R() * 0.7, anim: good ? (streak > 2 ? R.pick(['cheer', 'cheer', 'dance', 'clap']) : R.pick(['clap', 'clap', 'cheer', 'fistpump'])) : R.pick(close ? ['groan', 'groan', 'headShake'] : ['headShake', 'idle']) }); }
    g.audio.crowd(good ? 'cheer' : 'groan', x, z, good ? 4 + Math.min(4, streak) : 3);
    const say = good ? (streak > 2 ? ['He\'s on FIRE! Somebody stop this jawn!', 'Oh he cookin\'! Again!', 'That\'s three straight! Get the camera out!'] : ['Wet! Nothin\' but net!', 'Ayyy, that\'s cash!', 'Buckets!', 'Okay, okay, I see you!']) : close ? ['Ooooh, so close!', 'In and out! Robbed!', 'That was IN, yo!'] : ['Brick! That\'s a house!', 'Air it out, champ!', 'My grandmom hits that.'];
    if (R() < (good ? 0.6 : 0.5)) { const p = R.pick(f), line = R.pick(say).replace('He\'s', g.player.active === 'gina' ? 'She\'s' : 'He\'s').replace('Oh he', g.player.active === 'gina' ? 'Oh she' : 'Oh he'); g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${line}`, 1.8); }
  }
  // two locals always playing on the other hoop
  ambient(dt, near) {
    const g = this.g, h = this.hoops[0]; let a = this.locals;
    if (a && (!near || a.peds.some((p) => p.removed || p.dead || p.state !== 'script'))) { this.games.splice(this.games.indexOf(a.game), 1); this.dropBall(a.game.ball); for (const p of a.peds) { p.keep = false; p.scrub = undefined; if (p.state === 'script') { p.state = 'walk'; p.flee(p.pos); p.t = 0.1; } } this.locals = a = null; this.wait = 40; }
    this.wait = (this.wait || 0) - dt; if (a || !near || this.wait > 0 || g.police.stars > 1) return;
    const mk = ({ x, z }) => { const p = g.peds.spawn({ ...g.peds.makeLook('civ'), female: false, hat: null, shoes: '#f4f4f4' }, x, z, { role: 'civ', state: 'script' }); p.keep = true; p.baller = true; p.scriptAnim = 'idle'; return p; };
    const p1 = mk(h.at(4.3, 0)), p2 = mk(h.at(1.8, 1.6)); const game = new Shootaround(this, h, p1, p2, false); this.games.push(game); this.locals = { peds: [p1, p2], game };
  }
  play(hoop, onShot, onEnd) {
    const g = this.g, h = this.hoops.find((q) => q.shootFrom === hoop.shootFrom) || this.hoops[1];
    if (this.locals && h === this.hoops[0]) { this.locals.peds.forEach((p) => { p.state = 'walk'; p.keep = false; p.loop = null; p.flee(g.player.pos); p.t = 0.1; }); this.games.splice(this.games.indexOf(this.locals.game), 1); this.dropBall(this.locals.game.ball); this.locals = null; this.wait = 60; }
    const f = this.fans().sort((a, b) => hyp(a.pos.x - h.rim.x, a.pos.z - h.rim.z) - hyp(b.pos.x - h.rim.x, b.pos.z - h.rim.z)); const reb = f[0] || null; if (reb) { reb.state = 'script'; reb.scriptAnim = 'idle'; reb.wasKeep = reb.keep; reb.keep = true; }
    const s = new Shootaround(this, h, g.player.ped, reb, true); s.onShot = onShot; s.onEnd = onEnd; this.games.push(s); return s;
  }
  stop(s) {
    const i = this.games.indexOf(s); if (i < 0) return; this.games.splice(i, 1); s.ball.mode = 'fly'; const b = s.ball; b.air = 0; setTimeout(() => this.dropBall(b), 9000);
    if (s.reb && s.reb.state === 'script') { s.reb.state = 'crowd'; s.reb.keep = s.reb.wasKeep; s.reb.scrub = undefined; s.reb.idleAnim = 'idle'; } if (s.isPlayer) s.ped.pos.y = heightAt(s.ped.pos.x, s.ped.pos.z);
  }
}

const SPOTS = [[4.4, 0], [3.5, 3.1], [3.5, -3.1], [6.3, 2.7], [6.3, -2.7]]; // metres out from the ring, metres to the side
const ZONE = 0.78; // where on the wind-up the perfect release sits
class Shootaround {
  constructor(court, hoop, ped, reb, isPlayer) { Object.assign(this, { court, hoop, ped, reb, isPlayer, m: 0, t: 0, shots: 0, made: 0, streak: 0, phase: 'walk', spot: 0, anim: 'idle', scrub: undefined, rt: 0, rp: 'wait' }); this.ball = court.ball(); this.ball.mode = 'held'; this.holder = 'shooter'; }
  get half() { return Math.max(0.045, (this.dist() > 5.5 ? 0.06 : 0.08) - this.shots * 0.002); }
  get zone() { return [ZONE - this.half, ZONE + this.half]; }
  spotPos() { const [a, b] = SPOTS[this.spot % SPOTS.length]; return this.hoop.at(a, b); }
  dist() { return hyp(this.ped.pos.x - this.hoop.rim.x, this.ped.pos.z - this.hoop.rim.z); }
  face(p, x, z, dt, k = 9) { p.h += angDiff(p.h, Math.atan2(x - p.pos.x, z - p.pos.z)) * (1 - Math.exp(-k * dt)); }
  go(phase) { this.phase = phase; this.t = 0; }
  update(dt) {
    const p = this.ped, g = this.court.g, rim = this.hoop.rim; this.t += dt; this.scrub = undefined;
    const floor = heightAt(p.pos.x, p.pos.z);
    if (this.phase === 'walk') {
      const s = this.spotPos(), dx = s.x - p.pos.x, dz = s.z - p.pos.z, d = hyp(dx, dz);
      if (d > 0.18 && this.t < 6) { p.move(dt, dx, dz, clamp(d * 3, 0.7, 2.1)); this.anim = 'dribwalk'; } else { this.anim = 'dribble'; this.face(p, rim.x, rim.z, dt); if (Math.abs(angDiff(p.h, Math.atan2(rim.x - p.pos.x, rim.z - p.pos.z))) < 0.12) { this.go('ready'); this.think = 0.7 + R() * 1.6; this.aim = R() < 0.5 ? ZONE + (R() - 0.5) * 0.08 : ZONE + R.pick([-1, 1]) * R.range(0.1, 0.2); } }
    } else if (this.phase === 'ready') {
      this.anim = 'dribble'; this.face(p, rim.x, rim.z, dt); this.m = 0;
      const go = this.isPlayer ? g.input.down('KeyE') && this.t > 0.15 : this.t > this.think; if (go) this.go('wind');
    } else if (this.phase === 'wind') {
      this.face(p, rim.x, rim.z, dt); this.m = Math.min(1, this.t / 0.95); this.anim = 'windup'; this.scrub = Math.min(1, this.m / 0.72); this.lift(floor);
      const let_go = this.isPlayer ? !g.input.down('KeyE') && this.m > 0.15 : this.m >= this.aim; if (let_go || this.m >= 1) { this.rel = this.m; this.go('shot'); this.shotOff = false; }
    } else if (this.phase === 'shot') {
      this.anim = 'release'; this.lift(floor);
      if (!this.shotOff && this.t > 0.1) this.shoot();
      if (this.t > 0.95) { p.pos.y = floor; this.go('watch'); }
    } else if (this.phase === 'watch') {
      this.anim = this.result === true ? (this.streak > 2 ? 'cheer' : 'fistpump') : this.result === false && this.t < 1.6 ? 'headShake' : 'holdball'; if (this.t > 1.3 && this.anim !== 'holdball') this.anim = 'holdball';
      this.face(p, this.ball.p.x, this.ball.p.z, dt, 4); if (this.t > 8) this.catch(); // lost ball: grab the spare
    }
    if (this.shotOff && this.result === null) this.judge();
    this.rebound(dt);
    if (this.isPlayer) { p.char.pose(dt, this.anim, this.anim === 'dribwalk' ? 1.5 : 0, { scrub: this.scrub }); p.char.root.rotation.y = p.h; } else { p.scriptAnim = this.anim; p.scrub = this.scrub; p.char.root.position.y = p.pos.y; }
  }
  // small hop: off the ground from the set point to the end of the follow-through
  lift(floor) { const a = this.phase === 'wind' ? Math.max(0, this.m - 0.68) * 0.95 : (this.rel - 0.68) * 0.95 + this.t; this.ped.pos.y = floor + (a > 0 && a < 0.52 ? Math.sin(a / 0.52 * Math.PI) * 0.36 : 0); }
  hands(out) { const b = this.ped.char.bones; b.RightHand.getWorldPosition(out); b.LeftHand.getWorldPosition(t2); return out.add(t2).multiplyScalar(0.5); }
  shoot() {
    this.shotOff = true; this.result = null; this.shots++; const rim = this.hoop.rim, b = this.ball, e = (this.rel - ZONE) / this.half, good = Math.abs(e) <= 1;
    const from = b.p.clone(), dx = rim.x - from.x, dz = rim.z - from.z, d0 = hyp(dx, dz), ux = dx / d0, uz = dz / d0;
    // a good release lands in the middle of the ring; early falls short, late goes long
    const off = good ? e * 0.03 : Math.sign(e) * (0.17 + 0.16 * Math.min(2, Math.abs(e) - 1)), side = good ? (R() - 0.5) * 0.03 : (R() - 0.5) * 0.16, d = d0 + off;
    const ang = clamp(0.98 - d * 0.012, 0.86, 1), dy = rim.y - from.y, v2 = G * d * d / (2 * Math.cos(ang) ** 2 * (d * Math.tan(ang) - dy)), sp = Math.sqrt(Math.max(4, v2));
    const vh = sp * Math.cos(ang), T = d / vh; b.launch(from, t1.set(ux * vh - uz * side / T, sp * Math.sin(ang), uz * vh + ux * side / T).clone()); this.holder = null; this.rel_good = good;
    this.court.g.audio.whoosh();
  }
  judge() {
    const b = this.ball; let r = null; if (b.scored) r = true; else if (b.p.y < 2.2 && b.v.y < 0 && b.air > 0.4) r = false; if (r === null) return;
    this.result = r; this.streak = r ? this.streak + 1 : 0; if (r) this.made++;
    const close = !r && b.touched > 0; if (this.isPlayer) { this.court.react(r, this.streak, this.hoop, close); this.onShot?.(this, r, r ? (b.touched ? (this.rel_good ? 'good' : 'lucky') : 'swish') : close ? 'rim' : 'air'); }
    else if (R() < 0.6) { this.court.g.audio.crowd(r ? 'cheer' : 'groan', this.hoop.rim.x, this.hoop.rim.z, 1); }
  }
  catch() { this.ball.mode = 'held'; this.holder = 'shooter'; this.rp = 'wait'; this.rt = 0; this.ped.char.setExpression(0); if (!this.isPlayer && this.reb && this.shots % 4 === 0) { const a = this.ped; this.ped = this.reb; this.reb = a; a.scrub = undefined; } this.spot = Math.floor(this.shots / 2); this.result = undefined; this.shotOff = false; this.go('walk'); if (this.isPlayer && this.shots >= 10) this.onEnd?.(this); }
  // the rebounder waits by the ring, chases the loose ball and throws a chest pass back
  rebound(dt) {
    const p = this.reb, b = this.ball, rim = this.hoop.rim; this.rt += dt; if (b.mode === 'arrived' && this.phase !== 'shot') return this.catch();
    if (!p || p.dead || p.state !== 'script') { if (this.result !== undefined && this.result !== null && this.phase === 'watch' && this.t > 1.6) this.catch(); return; }
    p.scrub = undefined; const run = (x, z, sp, stop) => { let dx = x - p.pos.x, dz = z - p.pos.z; const d = hyp(dx, dz); if (d > stop) {
      // step around the shooter instead of through them
      const sx = this.ped.pos.x - p.pos.x, sz = this.ped.pos.z - p.pos.z, sd = hyp(sx, sz) || 1; if (sd < 1.6) { const k = (1.6 - sd) * 1.6, side = Math.sign(dx * sz - dz * sx) || 1; dx = dx / d - sx / sd * k + sz / sd * side * k; dz = dz / d - sz / sd * k - sx / sd * side * k; } p.move(dt, dx, dz, Math.min(sp, d * 4)); p.scriptAnim = sp > 3 ? 'run' : 'walk'; p.scriptSpeed = sp; return false; } return true; };
    if (this.rp === 'wait') {
      const w = this.hoop.at(1.5, 1.9); if (run(w.x, w.z, 2.2, 0.3)) { p.scriptAnim = 'idle'; this.face(p, b.p.x, b.p.z, dt, 5); }
      if (this.result !== undefined && this.result !== null) { this.rp = 'chase'; this.rt = 0; }
    } else if (this.rp === 'chase') {
      run(b.p.x + b.v.x * 0.25, b.p.z + b.v.z * 0.25, 4.6, 0.25); if (hyp(b.p.x - p.pos.x, b.p.z - p.pos.z) < 0.75 && b.p.y < 2 || this.rt > 4.5) { this.rp = 'hold'; this.rt = 0; this.holder = 'reb'; b.mode = 'held'; }
    } else if (this.rp === 'hold') { p.scriptAnim = 'holdball'; this.face(p, this.ped.pos.x, this.ped.pos.z, dt, 12); if (this.rt > 0.45 && this.phase === 'watch') { this.rp = 'pass'; this.rt = 0; } }
    else if (this.rp === 'pass') {
      p.scriptAnim = 'pass'; if (this.holder === 'reb' && this.rt > 0.15) { this.holder = null; const to = t3.set(this.ped.pos.x + Math.sin(this.ped.h) * 0.4, this.ped.pos.y + 1.2, this.ped.pos.z + Math.cos(this.ped.h) * 0.4), d = to.distanceTo(b.p), T = 0.22 + d * 0.055; b.v.set((to.x - b.p.x) / T, (to.y - b.p.y) / T + G * T / 2, (to.z - b.p.z) / T); b.mode = 'pass'; b.passT = T; b.w.set(6, 0, 6); }
    }
  }
  // the ball in someone's hands follows the pose they were just drawn in
  after(dt) {
    const b = this.ball; if (b.mode !== 'held') return; const p = this.holder === 'reb' ? this.reb : this.ped; if (!p) return; const c = p.char; c.root.updateMatrixWorld(true);
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    if (this.holder === 'shooter' && (this.anim === 'dribble' || this.anim === 'dribwalk')) {
      const h = c.bones.RightHand.getWorldPosition(t1), ph = (c.animT / 0.62) % 1, top = h.y - 0.13, fl = heightAt(p.pos.x, p.pos.z) + 0.03 + BALL_R; b.p.set(h.x + fx * 0.09, fl + (top - fl) * Math.pow(Math.abs(Math.cos(ph * Math.PI)), 0.75), h.z + fz * 0.09);
      if ((this.ph || 0) < 0.5 && ph >= 0.5) this.court.g.audio.ballBounce(0.55, b.p.x, b.p.z); this.ph = ph; b.mesh.rotation.x += dt * 5; return;
    }
    const rh = c.bones.RightHand.getWorldPosition(t1).clone(), lh = c.bones.LeftHand.getWorldPosition(t2); t3.addVectors(rh, lh).multiplyScalar(0.5);
    const up = this.phase === 'wind' && this.holder === 'shooter' ? clamp((this.m - 0.4) * 3, 0, 1) : this.phase === 'shot' ? 1 : 0;
    // chest hold: between the palms. set point: resting on the shooting hand
    t3.x += fx * 0.12; t3.z += fz * 0.12; rh.y += 0.15; rh.x += fx * 0.05; rh.z += fz * 0.05; b.p.lerpVectors(t3, rh, up);
  }
}
