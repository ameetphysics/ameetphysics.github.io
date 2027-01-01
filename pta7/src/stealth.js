// Crouching, taking cover, quiet takedowns, and bodies being found.
// The player, camera, police and shooting code ask this file: before() and pose() each frame on foot, view() for the camera,
// sight() for what a cop can see, shield() for whether a bullet reaches you. Other features can use sees(ped) and takedown(ped).
import { carTop } from './peds.js';
import { colliders } from './map.js';
import { heightAt } from './city.js';
import { WEAPONS } from './player.js';
import { R, clamp, angDiff, damp, hyp } from './util.js';

const PROPS = new Set(['mail', 'news', 'bin', 'planter', 'bench', 'tree', 'shelter']); // street furniture big enough to hide behind
const REACH = 1.6, TUCK = 0.27, WALK = 0.37, HOOD = 1.28, TALL = 1.6; // distances from the wall; heights you shoot over, or stand behind
const _b = [], _v = [], _p = [], q = { x: 0, z: 0 };

export class Stealth {
  constructor(G) {
    this.g = G; this.crouch = false; this.cover = null; this.look = 0; this.take = null; this.bodies = []; this.finders = [];
    this.loud = 0; this.off = 0; this.camN = 0; this.nx = this.nz = 0; this.bodyT = 0; this.quietT = 0; this.V = { drop: 0, x: 0, z: 0, off: 0 }; this.S = { k: 1, x: 0, y: 0, z: 0, car: null };
    G.events.on('lifeEnd', () => this.stand());
    G.events.on('pedDeath', (p, from) => { p.out = false; if (from?.isPlayer) this.lay(p); });
    G.events.on('pedHurt', (p) => { p.out = false; p.char.out = false; });
  }
  get saved() { return this.g.state.stealth ??= {}; }
  get skill() { return (this.g.state.skills.stealth || 0) / 100; }
  get low() { return this.g.player.ped.char.low || 0; }
  pace() { return this.g.player.aiming ? 1.5 : this.g.input.down('AltLeft') ? 1.2 : 1.9 + this.skill * 0.5; }
  stand() { this.crouch = false; this.leave(); this.drop(); const c = this.g.player.ped.char; c.lowT = 0; c.leanX = 0; }
  leave() { if (!this.cover) return; this.cover = null; this.g.player.ped.char.leanX = 0; this.lock = 0; }

  // ---------- each frame on foot, before the player moves ----------
  before(dt, f, mx, mz, moving) {
    const P = this.g.player, inp = this.g.input, sp = P.ped.speed || 0;
    if (P.ped !== this.ped) this.swap();
    this.loud = !this.crouch && !this.cover && sp > 2.4 ? 1.2 - this.skill * 0.7 : Math.max(0, this.loud - dt); // running steps carry
    const free = !P.gesture?.lock && P.onGround;
    if (inp.hit('KeyZ') && free) { P.endGesture(); this.crouch = !this.crouch; this.g.audio?.step?.(0.3); this.tip('z', 'Crouched: harder to see and hear. Get behind somebody who hasn\'t noticed you and press <b>E</b> to take them down.'); }
    if (inp.hit('KeyB') && free) { if (this.cover) this.leave(); else { P.endGesture(); this.enter(f); } }
    if (this.crouch && !this.cover && (!P.onGround || inp.hit('Space') || moving && !P.aiming && inp.down('ShiftLeft', 'ShiftRight'))) this.crouch = false;
    if (this.crouch || this.cover) P.stillFor = 0; // no scratching your nose down here
    if (this.cover) this.hug(dt, f, mx, mz, moving);
    P.ped.char.lowT = this.cover ? this.cover.low : this.crouch ? 1 : 0;
  }
  // the other lead, or the same one in new clothes
  swap() { if (this.ped) { this.ped.char.lowT = 0; this.ped.char.leanX = 0; } this.ped = this.g.player.ped; this.crouch = false; this.cover = null; this.drop(); }
  tip(id, text) { const s = this.saved; if (s[id]) return; s[id] = 1; this.g.toast(text, 8); }

  // ---------- cover ----------
  // A face you can hide behind: n points out of it, t runs along it (to your right as you face it), a..b is how far it goes each way.
  faces(x, z, y, r, fn) {
    for (const b of colliders.query(x, z, r, _b)) {
      if (b.kind === 'water' || (b.y0 ?? -9) > y + 0.4 || (b.h ?? 99) - y < 0.72 || b.prop && !PROPS.has(b.prop.kind)) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2, h = (b.h ?? 99) - y;
      fn(b, null, cx, cz + hz, 0, 1, hx, h); fn(b, null, cx, cz - hz, 0, -1, hx, h); fn(b, null, cx + hx, cz, 1, 0, hz, h); fn(b, null, cx - hx, cz, -1, 0, hz, h);
    }
    for (const v of this.g.vHash.query(x, z, r + 6, _v)) {
      if (v.speed > 0.4 || v.sunk || Math.abs(v.y - y) > 0.6 || v.T.H < 0.8) continue; const fx = Math.sin(v.h), fz = Math.cos(v.h), l = v.T.L / 2, w = v.T.W / 2;
      fn(null, v, v.x + fx * l, v.z + fz * l, fx, fz, w, 0); fn(null, v, v.x - fx * l, v.z - fz * l, -fx, -fz, w, 0); fn(null, v, v.x - fz * w, v.z + fx * w, -fz, fx, l, 0); fn(null, v, v.x + fz * w, v.z - fx * w, fz, -fx, l, 0);
    }
  }
  fits(x, z, y) { q.x = x; q.z = z; return !colliders.resolveCircle(q, 0.3, y + 1) && Math.abs(heightAt(x, z) - y) < 0.5; }
  enter(f) {
    const me = this.g.player.ped, { x, z, y } = me.pos, hx = Math.sin(me.h), hz = Math.cos(me.h); let best = null, bs = 1e9;
    this.faces(x, z, y, REACH + 0.6, (box, car, px, pz, nx, nz, half, h) => {
      const d = (x - px) * nx + (z - pz) * nz; if (d < -0.15 || d > REACH + 0.37 || half < 0.2) return;
      const tx = nz, tz = -nx, s = (x - px) * tx + (z - pz) * tz, in_ = Math.min(half, 0.24), s0 = clamp(s, -half + in_, half - in_), m = hyp(Math.max(0, d - 0.37), s - s0); if (m > REACH) return;
      const sc = m - Math.max(-(hx * nx + hz * nz), -(f.x * nx + f.z * nz)) * 0.55; if (sc >= bs) return;
      if (!this.fits(px + tx * s0 + nx * WALK, pz + tz * s0 + nz * WALK, y) || colliders.segmentBlocked(x, z, px + tx * s0 + nx * WALK, pz + tz * s0 + nz * WALK, 1)) return;
      bs = sc; best = { box, car, px, pz, nx, nz, tx, tz, half, h, s: s0 };
    });
    if (!best) { this.g.toast('Nothing here to take cover behind.', 2); return false; }
    Object.assign(best, { v: 0, side: 0, dir: 0, dist: WALK, slide: 0.45, away: 0, mode: 'tuck', low: 1, at: false, off: TUCK, x, z, cx: best.car?.x, cz: best.car?.z });
    best.low = this.top(best, best.s) < TALL || this.crouch ? 1 : 0; this.cover = best; this.g.audio?.step?.(0.8);
    this.tip('b', 'In cover: hold the <b>right mouse button</b> to lean out and aim, or just shoot to fire blind. Press <b>B</b> to leave.'); return true;
  }
  // how high the thing is at s along the face
  top(C, s) { if (!C.car) return C.h; const x = C.px + C.tx * s - C.nx * 0.25, z = C.pz + C.tz * s - C.nz * 0.25, t = carTop(this.g, x, z) - this.g.player.ped.pos.y; return t > 0 ? t : C.car.T.H * 0.68; }
  // does the wall carry on into the next building? Then the end of this one is not an edge.
  next(C, side) {
    if (C.car) return null; const s = side * (C.half + 0.15), x = C.px + C.tx * s, z = C.pz + C.tz * s, y = this.g.player.ped.pos.y; let n = null;
    this.faces(x, z, y, 0.6, (box, car, px, pz, nx, nz, half, h) => { if (car || box === C.box || nx * C.nx + nz * C.nz < 0.99 || h < Math.min(C.h, 1.2) - 0.3) return; const d = (x - px) * nx + (z - pz) * nz, u = (x - px) * nz - (z - pz) * nx; if (Math.abs(d) < 0.16 && Math.abs(u) <= half) n = { box, px, pz, half, h, s: u }; });
    return n;
  }
  // where to shoot from: over something low, or past the nearest corner
  spot(C, aim) {
    if (this.top(C, C.s) <= HOOD) return { s: C.s, side: 0 }; let best = null, bd = 1.75;
    if (C.car) for (let k = 1; k <= 17; k++) for (const e of [-1, 1]) { const s = C.s + e * k * 0.1; if (!best && Math.abs(s) < C.half - 0.15 && this.top(C, s) <= HOOD) { best = { s, side: 0 }; bd = k * 0.1; } }
    for (const e of [-1, 1]) { const d = Math.abs(e * C.half - C.s); if (d < bd && !this.next(C, e)) { const s = e * (C.half + (aim ? e > 0 ? 0.14 : 0.36 : -0.1)); if (!this.fits(C.px + C.tx * s + C.nx * WALK, C.pz + C.tz * s + C.nz * WALK, this.g.player.ped.pos.y)) continue; bd = d; best = { s, side: e }; } }
    return best;
  }
  hug(dt, f, mx, mz, moving) {
    const g = this.g, P = g.player, inp = g.input, me = P.ped, C = this.cover, W = WEAPONS[P.weapon], gun = !!W.clip;
    if (C.car && (C.car.speed > 0.6 || C.car === P.vehicle || hyp(C.car.x - C.cx, C.car.z - C.cz) > 0.5 || !g.vehicles.includes(C.car)) || C.box?.off || hyp(me.pos.x - C.x, me.pos.z - C.z) > 1.2) return this.leave();
    if (inp.hit('Space')) { inp.pressed.delete('Space'); this.crouch = false; return this.leave(); }
    if (!gun && inp.mouse.lP || inp.hit('KeyG')) return this.leave(); // hands are for people in front of you
    if (P.vel) P.vel.x = P.vel.z = 0;
    const out = mx * C.nx + mz * C.nz, along = mx * C.tx + mz * C.tz; C.slide -= dt;
    C.away = moving && out > 0.72 && !P.aiming ? C.away + dt : 0; if (C.away > 0.2) return this.leave();
    // what you're doing: tucked in, leaning out to aim, or firing blind
    const shot = gun && inp.mouse.l && !g.ui.blocking; if (shot) C.hold = 0.5; else C.hold = Math.max(0, (C.hold || 0) - dt);
    const mode = P.aiming ? 'aim' : C.hold > 0 && gun ? 'blind' : 'tuck', outward = P.aiming && f.x * C.nx + f.z * C.nz > 0.2;
    if (mode !== C.mode || mode === 'aim' && outward !== C.outward) { C.mode = mode; C.outward = outward; if (mode === 'tuck') { C.spot = null; C.s = clamp(C.s, -C.half + 0.24, C.half - 0.24); } else C.spot = outward ? { s: C.s, side: 0 } : this.spot(C, mode === 'aim'); C.t = 0; }
    C.t = (C.t || 0) + dt; const S = C.spot; let want = TUCK;
    if (mode === 'tuck') {
      const v = moving && C.slide < 0.1 && Math.abs(along) > 0.3 ? Math.sign(along) * (C.low ? 1.75 : 1.5) : 0; C.v = damp(C.v, v, 12, dt); if (Math.abs(C.v) < 0.05) C.v = 0;
      if (C.v) {
        const e = Math.sign(C.v), s = C.s + C.v * dt; C.dir = e; let lim = C.half - Math.min(C.half, 0.24);
        if (s * e > lim) { const n = this.next(C, e); if (n) { Object.assign(C, n); C.s = Math.max(-C.half, Math.min(C.half, C.s)) + C.v * dt; lim = -1; } }
        const s1 = lim < 0 ? C.s : clamp(s, -lim, lim); if (this.fits(C.px + C.tx * s1 + C.nx * WALK, C.pz + C.tz * s1 + C.nz * WALK, me.pos.y)) { if (s1 === C.s && lim >= 0) C.v = 0; C.s = s1; } else C.v = 0; want = Math.abs(C.v) > 0.2 ? WALK : TUCK;
      }
    } else if (S) { C.s += clamp(S.s - C.s, -3.2 * dt, 3.2 * dt); C.v = 0; want = outward ? 0.4 : WALK; } else want = mode === 'aim' ? 0.85 : TUCK; // no corner in reach: a step back from the wall
    const near = !S || Math.abs(S.s - C.s) < 0.06; C.at = mode !== 'tuck' && near && C.t > 0.16 && (mode === 'aim' || !!S);
    if (shot && !C.at) P.fireT = Math.max(P.fireT, 0.05); if (shot && mode === 'blind' && C.at) P.bloom = Math.max(P.bloom, 0.034); // you can't see what you're hitting
    C.off += clamp(want - C.off, -1.4 * dt, 1.4 * dt);
    const h = this.top(C, C.s), tall = h >= TALL; C.low = mode === 'aim' && !outward && S && !S.side ? clamp((1.28 - h) / 0.37, 0, 1) : tall && !this.crouch ? 0 : 1;
    // which side is open: the nearest corner, else the way you were going
    const el = this.edge(C, -1), er = this.edge(C, 1); C.side = S?.side || (Math.min(el, er) < 1.3 ? er <= el ? 1 : -1 : C.dir || 1); C.near = Math.min(el, er);
    // ease to the spot: quick on the way in, exact once there
    const tx = C.px + C.tx * C.s + C.nx * C.off, tz = C.pz + C.tz * C.s + C.nz * C.off, dx = tx - me.pos.x, dz = tz - me.pos.z, d = hyp(dx, dz), k = d < 0.002 ? 1 : Math.min(1, 4.6 * dt / d); C.moving = d > 0.05 && C.slide > 0;
    me.pos.x += dx * k; me.pos.z += dz * k; me.pos.y += (heightAt(me.pos.x, me.pos.z) - me.pos.y) * Math.min(1, dt * 12); C.x = me.pos.x; C.z = me.pos.z;
  }
  edge(C, e) { const d = C.half - e * C.s; return d < 1.6 && !this.next(C, e) ? d : 9; }
  // pick the pose and the way you face; returns the animation to play
  pose(dt, anim, f) {
    const P = this.g.player, me = P.ped, C = this.cover; if (!C) { if (this.crouch && (anim === 'winded' || anim === 'climbout')) anim = 'idle'; return anim; }
    const gun = WEAPONS[P.weapon].clip, busy = anim !== 'idle' && anim !== 'walk' && anim !== 'aim' && anim !== 'shoot' && anim !== 'guard' && anim !== 'winded'; let h, lean = 0, look = 0;
    if (C.moving) { h = Math.atan2(C.px + C.tx * C.s - me.pos.x, C.pz + C.tz * C.s - me.pos.z); if (!busy) anim = 'walk'; }
    else if (C.mode === 'aim') { h = Math.atan2(f.x, f.z); lean = C.spot?.side ? -0.13 * C.spot.side : 0; }
    else if (C.mode === 'blind' && C.spot) { h = Math.atan2(-C.nx, -C.nz); if (!busy) anim = C.spot.side ? C.spot.side > 0 ? 'blindR' : 'blindL' : 'blindTop'; lean = -0.06 * C.spot.side; }
    else if (Math.abs(C.v) > 0.2) { const e = Math.sign(C.v); h = Math.atan2(C.tx * e, C.tz * e); if (!busy) anim = 'walk'; }
    else { // back to the wall, head round toward the open side
      h = Math.atan2(C.nx, C.nz); const cam = angDiff(h, Math.atan2(f.x, f.z)); look = clamp(Math.abs(cam) < 1.7 ? cam : C.side * 1.15, -1.2, 1.2); if (C.near < 0.7) h += C.side * 0.3;
      if (!busy) anim = C.low ? gun ? 'coverLowGun' : 'coverLow' : gun ? 'coverTallGun' : 'coverTall';
    }
    me.h += angDiff(me.h, h) * (1 - Math.exp(-dt * 13)); this.look = look; me.char.leanX = damp(me.char.leanX || 0, lean, 11, dt); return anim;
  }
  // ---------- camera ----------
  view(dt, yaw) {
    const P = this.g.player, V = this.V, C = !P.dead && !P.control && this.cover, low = P.ped.char.low || 0; V.drop = low * 0.4;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw); let want = P.aiming ? 0.62 : 0;
    if (C) { let s = Math.sign(C.tx * rx + C.tz * rz) || 1; if (C.mode === 'aim' && !C.spot?.side) s = 1; else s *= C.side; want = s * (P.aiming ? 0.6 : 0.42); }
    this.off = Math.abs(this.off - want) < 0.004 ? want : damp(this.off, want, C ? 8 : 14, dt); V.off = Math.abs(this.off) < 0.01 ? 0 : this.off;
    // the camera needs a little more room from the wall than your back does
    this.camN = damp(this.camN, C ? Math.max(0, 0.46 - C.off) : 0, 12, dt); if (C) { this.nx = C.nx; this.nz = C.nz; } V.x = this.nx * this.camN; V.z = this.nz * this.camN; return V;
  }

  // ---------- being seen ----------
  // is there something solid at this point? (low walls, street furniture, cars)
  solid(x, y, z) { if (carTop(this.g, x, z) > y) return true; for (const b of colliders.query(x, z, 0.05, _b)) if (b.kind !== 'water' && y < (b.h ?? 99) && y > (b.y0 ?? -9) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true; return false; }
  // walk from a point on you toward the viewer; the thing you are behind is close by
  screened(x0, y0, z0, x, y, z, out) { const dx = x - x0, dy = y - y0, dz = z - z0, d = hyp(dx, dz), n = Math.min(d - 1.1, 3.6); for (let t = 0.15; t < n; t += 0.15) { const k = t / d; if (this.solid(x0 + dx * k, y0 + dy * k, z0 + dz * k)) { if (out) { out.x = x0 + dx * k; out.y = y0 + dy * k; out.z = z0 + dz * k; } return true; } } return false; }
  get tucked() { const C = this.cover; return !!C && C.mode !== 'aim'; }
  hidden(x, z) { const P = this.g.player, p = P.ped.pos, l = this.low; if (!this.crouch && !this.cover) return false; return this.screened(p.x, p.y + (this.tucked && l > 0.5 ? 0.95 : 1.68 - 0.5 * l), p.z, x, p.y + 1.62, z); }
  // how far off a cop can make you out. Used by police.canSee for every look they take.
  sight(cx, cz, px, pz, range) {
    const g = this.g, P = g.player; let who = null; for (const c of g.police.cops) if (!c.inVehicle && Math.abs(c.pos.x - cx) + Math.abs(c.pos.z - cz) < 0.01) { who = c; break; }
    if (who?.down > 0 || who?.taken) return 0; // out cold
    if (P.vehicle || !this.crouch && !this.cover || Math.abs(P.ped.pos.x - px) + Math.abs(P.ped.pos.z - pz) > 0.05) return range;
    let r = range * this.dim(); if (who) { const a = Math.abs(angDiff(who.h, Math.atan2(px - cx, pz - cz))); if (a > 1.9) r = Math.min(r, 2.6 - this.skill * 1.4); else if (a > 1.1) r *= 0.55; }
    const d = hyp(px - cx, pz - cz); return d < r && d > 4 && this.hidden(cx, cz) ? 0 : r;
  }
  dim() { const g = this.g; return (0.78 - 0.25 * this.skill) * ((g.player.ped.speed || 0) < 0.3 ? 0.85 : 1) * (1 - 0.35 * (g.env.night || 0)); }
  // can this person see something happening at (x, z)? Eyes in front, walls block, and crouching next to it helps.
  notices(p, x, z, range = 20) {
    if (p.dead || p.inVehicle || p.down > 0 || p.taken) return false; const P = this.g.player, d = hyp(x - p.pos.x, z - p.pos.z), mine = hyp(P.ped.pos.x - x, P.ped.pos.z - z) < 2.5 && (this.crouch || this.cover || this.take);
    if (d > range * (mine ? this.dim() : 1)) return false; if (d > 0.9 && Math.abs(angDiff(p.h, Math.atan2(x - p.pos.x, z - p.pos.z))) > (d < 4 ? 1.35 : 1.1)) return false;
    return !colliders.segmentBlocked(p.pos.x, p.pos.z, x, z, 2) && !(mine && d > 4 && !this.take && this.hidden(p.pos.x, p.pos.z));
  }
  sees(p, range = 20) { const q0 = this.g.player.ped.pos; return this.notices(p, q0.x, q0.z, range); }
  // a crime by a crouched player: people with their back to it miss it
  missed(p, x, z, d) { const P = this.g.player; return (this.crouch || !!this.cover) && !P.vehicle && d > 2.5 && hyp(P.ped.pos.x - x, P.ped.pos.z - z) < 3 && !this.notices(p, x, z, 30); }

  // ---------- being shot at ----------
  // null: nothing special. k scales the chance of a hit; 0 means the round stops at (x, y, z) in whatever is in front of you.
  shield(p) {
    if (!this.crouch && !this.cover) return null; const P = this.g.player, me = P.ped.pos, C = this.cover, S = this.S, l = this.low, tuck = this.tucked; let x = me.x, z = me.z;
    if (C && tuck) { const e = this.edge(C, C.side) < 0.6 ? C.side * 0.3 : 0; x -= C.tx * e; z -= C.tz * e; } // tucked in from the corner
    const a = me.y + (tuck && l > 0.5 ? 0.4 : 1.2 - 0.5 * l), b = me.y + (tuck && l > 0.5 ? 0.68 : 1.66 - 0.5 * l), y = p.pos.y + 1.42;
    const lo = this.screened(x, a, z, p.pos.x, y, p.pos.z, S), hi = this.screened(x, b, z, p.pos.x, y, p.pos.z, S); S.k = lo && hi ? 0 : lo || hi ? 0.4 : 0.8; return S;
  }
  // a round that hit your cover
  stop(S) { const g = this.g; let car = null; for (const v of g.vHash.query(S.x, S.z, 4, _v)) if (hyp(v.x - S.x, v.z - S.z) < v.radius + 0.3 && carTop(g, S.x, S.z) > S.y) { car = v; break; } S.car = car; if (car) { g.fx.sparks(S.x, S.y, S.z, 5); g.audio?.clang?.(S.x, S.z, 0.3); if (car.health > car.maxHealth * 0.4) car.damage(3); } else g.fx.dust(S.x, S.y, S.z); }
  // where a round leaves the gun when it is held past the edge
  muzzle(m) { const C = this.cover, S = C?.mode === 'blind' && C.spot; if (!S) return m; const y = this.g.player.ped.pos.y; if (S.side) { const s = S.side * (C.half + 0.12); return m.set(C.px + C.tx * s + C.nx * 0.05, y + (C.low ? 0.95 : 1.4), C.pz + C.tz * s + C.nz * 0.05); } return m.set(C.px + C.tx * C.s, y + this.top(C, C.s) + 0.16, C.pz + C.tz * C.s); }
  over(v) { const C = this.cover; return !!C && C.car === v && C.mode !== 'tuck' && !C.outward; }

  // ---------- takedowns ----------
  target() {
    const g = this.g, P = g.player, me = P.ped; if (!this.crouch || this.cover || this.take || P.vehicle || P.dead || P.aiming || P.reelT > 0 || this.loud > 0 || !P.onGround || P.control) return null; let best = null, bd = 1.45;
    for (const p of g.pHash.query(me.pos.x, me.pos.z, 1.6, _p)) {
      if (p.isPlayer || p.dead || p.down > 0 || p.stagger > 0 || p.inVehicle || p.taken || p.vital || p.baller || p.bench || p.control || p.role === 'lead' || p.role === 'band' || p.idleAnim === 'sit' || p.scriptAnim === 'sit') continue;
      if (p.state === 'flee' || p.state === 'handsup' || p.state === 'fight' && p.target?.isPlayer || p.role === 'cop' && !p.duty && g.police.state === 'pursuit') continue; // they know about you
      const dx = me.pos.x - p.pos.x, dz = me.pos.z - p.pos.z, d = hyp(dx, dz); if (d >= bd || Math.abs(p.pos.y - me.pos.y) > 0.6 || Math.abs(angDiff(p.h, Math.atan2(dx, dz))) < 1.75 || Math.abs(angDiff(me.h, Math.atan2(-dx, -dz))) > 1.3) continue;
      if (colliders.segmentBlocked(me.pos.x, me.pos.z, p.pos.x, p.pos.z, 1)) continue; bd = d; best = p;
    }
    return best;
  }
  onFoot() { const p = this.target(); return p ? [['Take down', () => this.takedown(p), { always: true, first: true }]] : null; }
  takedown(p) {
    const g = this.g, P = g.player; if (this.take || P.control) return false; const armed = P.weapon !== 'fists';
    P.endGesture(); P.control = 'takedown'; P.reT = 0; if (P.vel) P.vel.x = P.vel.z = 0; p.taken = true; p.stagger = 0; p.react = null; p.char.anim = ''; P.ped.char.anim = ''; p.char.lowT = 0;
    if (p.group) for (const o of p.group) if (o !== p && o.idleAnim === 'highfive') o.idleAnim = 'idle'; // left hanging
    this.take = { p, me: P.ped, t: 0, armed, h: p.h, x: P.ped.pos.x, z: P.ped.pos.z, gap: armed ? 0.62 : 0.3, hit: armed ? 0.38 : 1.5, dur: armed ? 1.15 : 2.3, seen: false, hits: g.time }; g.audio?.step?.(0.5); return true;
  }
  runTake(dt) {
    const T = this.take, g = this.g, P = g.player, p = T.p, me = T.me; T.t += dt;
    if (P.ped !== me || P.dead || P.control !== 'takedown' || p.dead || p.removed || !T.done && P.hurtAt > T.hits) return this.drop();
    const fx = Math.sin(T.h), fz = Math.cos(T.h), k = Math.min(1, T.t / 0.26), e = k * k * (3 - 2 * k);
    if (!T.done || T.armed) { q.x = p.pos.x - fx * T.gap; q.z = p.pos.z - fz * T.gap; if (!T.done) { colliders.resolveCircle(q, 0.25, me.pos.y + 1); me.pos.x = T.x + (q.x - T.x) * e; me.pos.z = T.z + (q.z - T.z) * e; } }
    if (T.done && !T.armed) { q.x = me.pos.x - fx * 0.5 * dt; q.z = me.pos.z - fz * 0.5 * dt; colliders.resolveCircle(q, 0.3, me.pos.y + 1); me.pos.x = q.x; me.pos.z = q.z; } // room for them to go down
    me.h += angDiff(me.h, T.h) * Math.min(1, dt * 14); me.char.root.rotation.y = me.h; me.speed = 0; me.char.lowT = T.t > T.dur - 0.45 ? 1 : 0; me.char.pose(dt, T.armed ? 'whip' : 'choke');
    if (!T.done) { p.char.pose(dt, T.armed ? 'idle' : 'choked'); p.char.root.rotation.y = p.h = T.h; if (!T.armed && T.t > 0.3) p.char.setExpression(1); }
    if (!T.seen && T.t > 0.3) { T.seen = true; this.witnessed(p); }
    if (!T.done && T.t >= T.hit) { T.done = true; if (T.armed) { p.char.jolt(fx, fz, 6); g.audio?.punch?.(); } else g.audio?.thud?.(p.pos.x, p.pos.z, 0.25); this.knockOut(p, fx, fz); g.skill('stealth', 5); }
    if (T.t >= T.dur) { this.take = null; P.control = null; me.char.anim = ''; if (!P.vehicle) this.crouch = true; }
  }
  // it went wrong halfway: they are free, and they know who it was
  drop() { const T = this.take; if (!T) return; this.take = null; const P = this.g.player, p = T.p; if (P.control === 'takedown') P.control = null; if (T.me.char) T.me.char.anim = ''; if (T.done) return; p.taken = false; p.char.anim = ''; if (!p.dead && !p.removed) { this.witnessed(null); if (p.role === 'cop') this.g.police.witness(2, T.me.pos.x, T.me.pos.z); else p.reactTo(T.me); } }
  knockOut(p, fx, fz) {
    p.taken = false; p.health = Math.min(p.health, 25); p.out = p.char.out = true; p.down = 110 + R() * 30; p.stagger = 0; p.group = null; p.phoneWalk = false; p.callT = -1; p.knock(fx, fz, 1.7, 0, 'slump');
    p.react = () => this.wake(p); this.lay(p); this.g.events.emit('takedown', p);
  }
  wake(p) { p.out = p.char.out = false; if (p.dead) return; p.char.setExpression(0); if (p.role === 'cop') return; p.state = 'walk'; p.target = null; if (hyp(p.pos.x - this.g.player.pos.x, p.pos.z - this.g.player.pos.z) < 18) { this.g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(['Ohh, my head... what day is it?', 'Who hit me? Who hit me?!', 'Yo... where\'s my hat?'])}`, 2.6); p.char.say(1.8); } }
  // everyone who had eyes on it. Nobody else reacts: it made no noise.
  witnessed(victim) {
    const g = this.g, me = g.player.ped, { x, z } = me.pos, sev = victim?.role === 'cop' ? 2 : 1; let cop = false;
    for (const c of g.police.cops) { if (c === victim || !this.notices(c, x, z, 45)) continue; cop = true; if (c.duty && !g.police.stars) this.g.bark(c, 'cop'); }
    for (const p of g.peds.list) {
      if (p === victim || p.isPlayer || p.taken || !this.notices(p, x, z, 26)) continue;
      if (p.role === 'guard' || p.role === 'thug') { p.state = 'fight'; p.target = me; continue; }
      if (p.state !== 'walk' && p.state !== 'crowd' && p.state !== 'talk') continue; p.bench = null; p.stagger = p.staggerMax = 0.6; p.kbx = p.kbz = 0; p.reelAnim = 'startle'; p.reelNew = true; p.char.setExpression(1);
      p.react = () => { p.flee(me.pos); if (p.hasPhone) { p.callT = 3 + R() * 5; p.crime = { sev, x, z }; } if (R() < 0.6) g.bark(p, 'scared'); };
    }
    if (cop) g.police.witness(sev, x, z);
  }

  // ---------- bodies ----------
  lay(p) { if (!this.bodies.some((b) => b.p === p)) this.bodies.push({ p, found: false, t: 0 }); if (this.bodies.length > 14) this.bodies.shift(); }
  // somebody walks up on it, jumps, goes over for a look, then gets on the phone
  watch(dt) {
    const g = this.g, P = g.player.pos; this.bodies = this.bodies.filter((b) => !b.p.removed && (b.p.dead || b.p.down > 0) && (!b.p.dead || (b.t += 0.4) < 120));
    if (g.inside || g.police.stars || g.time < this.quietT || this.finders.length) return;
    for (const b of this.bodies) {
      if (b.found || b.t && b.t < 6) continue; const at = b.p.pos; if (hyp(at.x - P.x, at.z - P.z) > 90) continue; // a loud killing was already seen; this is for whoever comes by later
      for (const p of g.pHash.query(at.x, at.z, 9, _p)) if ((p.state === 'walk' || p.state === 'crowd' && !p.bench && p.idleAnim !== 'sit') && !p.isPlayer && !p.keep && !(p.stagger > 0) && p.role !== 'cop' && this.notices(p, at.x, at.z, 8.5)) { this.discover(p, b); return; }
    }
    for (const b of this.bodies) if (!b.found) for (const c of g.police.cops) if (!b.p.dead || b.t > 6) if (hyp(c.pos.x - b.p.pos.x, c.pos.z - b.p.pos.z) < 22 && c !== b.p && this.notices(c, b.p.pos.x, b.p.pos.z, 20)) { b.found = true; this.quietT = g.time + 40; g.hud.subtitle(`<b>Cop:</b> ${R.pick(['Officer needs assistance, I got one down!', 'Got a body here. Start me some units.'])}`, 2.6); g.police.report(b.p.dead ? 2 : 1, b.p.pos.x, b.p.pos.z); return; }
  }
  discover(p, b) {
    b.found = true; this.quietT = this.g.time + 40; p.stagger = p.staggerMax = 0.7; p.kbx = p.kbz = 0; p.reelAnim = 'startle'; p.reelNew = true; p.char.setExpression(1); p.group = null; p.phoneWalk = false;
    const F = { p, b, t: 0, stage: 0 }; p.react = () => { F.stage = 1; p.state = 'script'; p.keep = true; this.g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(b.p.dead ? ['Oh my god. Oh my god, somebody\'s dead!', 'Yo, there\'s a body over here!'] : ['Yo, you okay? He ain\'t movin\'!', 'Hey! Somebody\'s down over here!', 'Pal? Pal, wake up!'].map((s) => b.p.look.female ? s.replace('He', 'She') : s))}`, 2.8); p.char.say(1.8); }; this.finders.push(F);
  }
  find(dt) {
    for (const F of [...this.finders]) {
      const { p, b } = F, g = this.g, at = b.p.pos, gone = () => { this.finders.splice(this.finders.indexOf(F), 1); if (!p.removed) p.keep = false; };
      if (p.dead || p.removed || F.stage && p.state !== 'script' || p.taken) { gone(); continue; } if (!F.stage) { if ((F.t += dt) > 3) gone(); continue; } if (p.stagger > 0 || p.down > 0) continue;
      F.t += dt; const dx = at.x + Math.sin(b.p.h) * 0.8 - p.pos.x, dz = at.z + Math.cos(b.p.h) * 0.8 - p.pos.z, d = hyp(dx, dz);
      if (F.stage === 1) { p.scriptAnim = 'walk'; p.scriptSpeed = 2; if (d > 1.7 && F.t < 5) p.move(dt, dx, dz, 2); else { F.stage = 2; F.t = 0; p.scriptSpeed = 0; p.scriptAnim = 'phone'; } }
      else { p.h += angDiff(p.h, Math.atan2(dx, dz)) * Math.min(1, dt * 6); if (F.t > 4.5) { gone(); const sev = b.p.dead ? 2 : 1; if (!g.inside && hyp(g.player.pos.x - at.x, g.player.pos.z - at.z) < 110) g.police.report(sev, at.x, at.z, p); p.state = 'walk'; p.flee(at); } }
    }
  }
  // police.js asks before moving an officer: is this one spoken for?
  holds(c, dt) { if (c.taken) return true; if (c.duty && !c.dead && c.down > 0) { c.down -= dt; c.fallen(dt); if (c.down <= 0) { c.lying = false; this.wake(c); c.react = null; } return true; } if (c.out && !(c.down > 0)) { this.wake(c); c.react = null; } return false; }

  // ---------- everything else ----------
  update(dt) {
    const g = this.g, P = g.player; if (P.ped !== this.ped) this.swap();
    if (this.take) this.runTake(dt); else if (this.crouch || this.cover) {
      if (P.vehicle || P.dead || P.control || P.downT > 0 || P.enterT > 0) this.stand(); else if (g.interact.dialogPed || g.interact.act) { this.crouch = false; this.leave(); }
      if (P.vehicle || P.enterT > 0 || P.control) P.ped.char.lowT = 0;
    }
    if (this.finders.length) this.find(dt);
    if ((this.bodyT -= dt) > 0) return; this.bodyT = 0.4;
    if (this.bodies.length) this.watch(0.4);
    if (!P.vehicle && !P.dead && g.police.stars && !g.inside) this.tip('cops', 'Press <b>B</b> next to a wall or parked car to take cover, and <b>Z</b> to crouch. Out of sight they lose you sooner.');
    if ((this.crouch || this.cover) && !P.dead && !this.take) { // practice: moving about unnoticed, or lying low while they look for you
      if (g.police.stars && g.police.state === 'lost') g.skill('stealth', 0.18);
      else if (this.crouch && P.ped.speed > 0.5) { let n = 0, bad = false; for (const p of g.pHash.query(P.ped.pos.x, P.ped.pos.z, 9, _p)) if (!p.isPlayer && !p.dead && !(p.down > 0)) { n++; bad ||= this.sees(p, 9); } if (n && !bad) g.skill('stealth', 0.08); }
    }
  }
  controls() { return [['Z', 'Crouch: quieter, harder to see. Sprint or jump to stand up'], ['B', 'Take cover behind a wall or car, and leave it. Right mouse leans out, left mouse alone fires blind'], ['E', 'Take somebody down from behind while crouched']]; }
}
