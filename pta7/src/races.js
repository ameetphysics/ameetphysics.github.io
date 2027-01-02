// Street races: car meets around the city, courses on the street grid, and opponents who drive real cars.
// Course    the racing line for a list of corners, with how fast it can be driven and how much room there is either side
// Racer     one opponent: follows the line, brakes for corners, goes round traffic, gets itself unstuck
// Race      the grid, the countdown, checkpoints, places and pay
// Races     the feature: meets, the organisers, the ladder kept in G.state.races
import * as THREE from 'three';
import { Vehicle, TYPES, collideStatic } from './vehicles.js';
import { roadHalf, laneOff, surfaceAt, colliders } from './map.js';
import { onStreet } from './streets.js';
import { heightAt } from './city.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const STEP = 3, KELLY = -633, ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// ---- courses. Circuits start on the way from the last corner to the first; sprints run from the first point to the last.
const COURSES = {
  delaware: { name: 'Delaware loop', laps: 2, start: [700, 590], pts: [[700, 200], [400, 200], [400, 700], [700, 700]], where: 'Columbus, Walnut, 6th, Washington' },
  broad: { name: 'Broad Street sprint', start: [0, 655], pts: [[0, 700], [0, 200], [400, 200], [400, -200], [0, -200], [0, -795]], end: 130, where: 'Washington to Girard, round by Walnut, 6th and Race' },
  owl: { name: 'North Philly loop', laps: 3, start: [175, -800], pts: [[400, -800], [400, -600], [100, -600], [100, -800]], where: 'Cecil B Moore, 6th, Fairmount, 12th' },
  kelly: { name: 'River run', start: [-430, -400], pts: [[-385, -400], [KELLY, -400], [KELLY, 400], [400, 400], [400, 795]], end: 130, where: 'Callowhill, Kelly Drive, Pine, South 6th' },
  italian: { name: 'Market loop', laps: 2, start: [-180, 700], pts: [[300, 700], [300, 500], [-400, 500], [-400, 700]], where: 'Washington, 8th, South, 20th' },
  crosstown: { name: 'River to river', start: [700, 570], pts: [[700, 615], [700, 400], [-500, 400], [-500, 100], [400, 100], [400, 500], [0, 500], [0, 795]], end: 130, where: 'Lombard, 22nd, Chestnut, 6th, South, Broad' },
  slips: { name: 'Pink slips', start: [700, 750], pts: [[700, 795], [700, -200], [400, -200], [400, 600], [0, 600], [0, 795]], end: 130, where: 'All of Columbus, then Race, 6th and Christian' },
};
// ---- where people meet. cars: where the curb runs, from the start line backwards
const MEETS = [
  { id: 'columbus', name: 'Columbus Blvd meet', x: 705.7, z: 616, h: Math.PI, org: 'Rell', female: false, home: 'delaware', also: 'crosstown', hi: 'River\'s quiet tonight. That\'s what we like.' },
  { id: 'broad', name: 'South Broad meet', x: 0, z: 722, h: Math.PI, org: 'Ange', female: true, home: 'broad', also: 'italian', median: true, hi: 'Median parking, median racing. This is South Philly.' },
  { id: 'temple', name: 'Cecil B Moore meet', x: 162, z: -794.3, h: Math.PI / 2, org: 'Tasha', female: true, home: 'owl', also: 'broad', hi: 'Three laps, no crying. You in?' },
  { id: 'parkway', name: 'Parkway meet', x: -442, z: -405.7, h: -Math.PI / 2, org: 'Dev', female: false, home: 'kelly', also: 'crosstown', hi: 'Kelly Drive\'s empty. Won\'t be for long.' },
  { id: 'washington', name: 'Washington Ave meet', x: -215, z: 705.7, h: Math.PI / 2, org: 'Minh', female: false, home: 'italian', also: 'delaware', hi: 'You here to eat or you here to race?' },
];
// ---- who you race. skill: how near the limit they drive. nerve: how tight they pass
const RIVALS = [
  { n: 'Nino', car: 'compact', c: '#c8201e', skill: 0.8, nerve: 0.4, lv: 0 }, { n: 'Shanice', car: 'sedan', c: '#5b3a8c', skill: 0.86, nerve: 0.3, lv: 0 },
  { n: 'Lil Rob', car: 'compact', c: '#e9c434', skill: 0.84, nerve: 0.9, lv: 0 }, { n: 'Dougie', car: 'sedan', c: '#2f4a2c', skill: 0.78, nerve: 0.6, lv: 0 },
  { n: 'Marisol', car: 'muscle', c: '#8a2f2f', skill: 0.82, nerve: 0.6, lv: 1 }, { n: 'Big Steve', car: 'muscle', c: '#1f2b4a', skill: 0.76, nerve: 1, lv: 1 },
  { n: 'Kasia', car: 'compact', c: '#efeae0', skill: 0.95, nerve: 0.7, lv: 1 }, { n: 'Tran', car: 'sports', c: '#2e8bff', skill: 0.8, nerve: 0.3, lv: 2 },
  { n: 'Toya', car: 'muscle', c: '#d77a2a', skill: 0.92, nerve: 0.7, lv: 2 }, { n: 'Vic', car: 'sports', c: '#141414', skill: 0.88, nerve: 0.8, lv: 3 },
  { n: 'Dre', car: 'sports', c: '#e9c434', skill: 0.92, nerve: 0.5, lv: 3 }, { n: 'Mikey Blue', car: 'sports', c: '#1f3f8a', skill: 0.95, nerve: 0.8, lv: 9 },
];
const LADDER = [{ wins: 0, fee: 100, n: 3 }, { wins: 2, fee: 250, n: 3 }, { wins: 4, fee: 500, n: 4 }, { wins: 6, fee: 1000, n: 4 }, { wins: 9, fee: 1750, n: 5 }, { wins: 12, fee: 2500, n: 5 }], SLIPS_AT = 8;
const LINES = {
  start: ['See youse at the finish.', 'Try and keep up, hon.', 'Don\'t scratch my paint.', 'I do this every Thursday.'],
  passed: ['Aight, aight, I see you.', 'Where\'d you come from?', 'Oh, it\'s like that?', 'Lucky line. Won\'t happen twice.'],
  pass: ['Coming through!', 'Move that jawn over!', 'On your left, buddy.', 'Bye now.'],
  bump: ['Yo! Watch the car!', 'You\'re paying for that!', 'That\'s a two-lane street, pal!'],
  won: ['That\'s how we do it in this city.', 'Drinks on you.', 'Go home, practice, come back.'],
  lost: ['Respect. That was clean.', 'I want a rematch.', 'Okay. You can drive.'],
  cops: ['Cops! Keep moving!', 'That\'s the law behind us, don\'t stop!'],
  out: ['Ah, come on! My mom\'s gonna kill me.', 'I\'m done. Car\'s done.'],
};

const isRoad = (x, z) => onStreet(x, z) || Math.abs(x - KELLY) < 7 && Math.abs(z) < 800 || x < -600 && x > -640 && Math.abs(Math.abs(z) - 400) < 7;
const _q = [];
const wall = (x, z) => { for (const b of colliders.query(x, z, 0.4, _q)) if ((b.h ?? 99) > 0.3 && !(b.y0 > 1.8) && x > b.x0 - 0.4 && x < b.x1 + 0.4 && z > b.z0 - 0.4 && z < b.z1 + 0.4) return true; return false; };

export class Course {
  constructor(id) {
    const C = COURSES[id], loop = !!C.laps, pts = C.pts, n = pts.length; Object.assign(this, { id, C, loop, laps: C.laps || 1 });
    const dir = (a, b) => { const l = hyp(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, half = (d, c) => d[0] ? roadHalf('z', c[1]) : c[0] === KELLY ? 7 : roadHalf('x', c[0]), wide = (h) => (h > 9 ? 5 : 2.5);
    // outside, inside, outside: the widest arc that clears each corner's curb
    const raw = []; if (!loop) raw.push(pts[0]);
    for (let i = loop ? 0 : 1; i < (loop ? n : n - 1); i++) {
      const c = pts[i], u = dir(pts[(i + n - 1) % n], c), w = dir(c, pts[(i + 1) % n]), h1 = half(u, c), h2 = half(w, c), a = wide(h1), b = wide(h2);
      let lo = Math.max(a + h1, b + h2), hi = 60; for (let k = 0; k < 30; k++) { const r = (lo + hi) / 2; if (hyp(r - a - h1, r - b - h2) > r - 2.2) hi = r; else lo = r; }
      const r = lo, ox = c[0] + w[0] * (r - a) - u[0] * (r - b), oz = c[1] + w[1] * (r - a) - u[1] * (r - b);
      for (let k = 0; k <= 12; k++) { const t = k / 12 * Math.PI / 2, s = Math.sin(t), q = Math.cos(t); raw.push([ox + r * (u[0] * s - w[0] * q), oz + r * (u[1] * s - w[1] * q)]); }
    }
    raw.push(loop ? raw[0] : pts[n - 1]);
    // the same distance between samples all the way round
    let len = 0; const L = [0]; for (let i = 1; i < raw.length; i++) L.push(len += hyp(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const N = this.N = Math.round(len / STEP), P = []; for (let i = 0, k = 1; i < N; i++) { const s = i * len / N; while (L[k] < s) k++; const t = (s - L[k - 1]) / (L[k] - L[k - 1] || 1); P.push([raw[k - 1][0] + (raw[k][0] - raw[k - 1][0]) * t, raw[k - 1][1] + (raw[k][1] - raw[k - 1][1]) * t]); }
    for (let pass = 0; pass < 6; pass++) { const O = P.map((p) => p.slice()); for (let i = 0; i < N; i++) { if (!loop && (!i || i === N - 1)) continue; const a = O[(i + N - 1) % N], b = O[(i + 1) % N]; P[i][0] = (a[0] + b[0]) / 4 + O[i][0] / 2; P[i][1] = (a[1] + b[1]) / 4 + O[i][1] / 2; } }
    if (loop) { let b = 0, bd = 1e9; P.forEach((p, i) => { const d = hyp(p[0] - C.start[0], p[1] - C.start[1]); if (d < bd) { bd = d; b = i; } }); P.push(...P.splice(0, b)); }
    this.ds = len / N; this.x = new Float32Array(N); this.z = new Float32Array(N); this.h = new Float32Array(N); this.k = new Float32Array(N); this.mu = new Float32Array(N); this.lo = new Float32Array(N); this.hi = new Float32Array(N);
    P.forEach((p, i) => { this.x[i] = p[0]; this.z[i] = p[1]; });
    const at = (i) => this.at(i); for (let i = 0; i < N; i++) { const a = at(i - 1), b = at(i + 1); this.h[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]); }
    for (let i = 0; i < N; i++) {
      const a = at(i - 2), b = at(i + 2), x = this.x[i], z = this.z[i], rx = -Math.cos(this.h[i]), rz = Math.sin(this.h[i]); this.k[i] = a === b ? 0 : Math.abs(angDiff(this.h[a], this.h[b])) / (4 * this.ds); this.mu[i] = surfaceAt(x, z).mu;
      for (const s of [-1, 1]) { let d = 0; while (d < 14 && isRoad(x + rx * s * (d + 0.5), z + rz * s * (d + 0.5)) && !wall(x + rx * s * (d + 0.5), z + rz * s * (d + 0.5))) d += 0.5; (s < 0 ? this.lo : this.hi)[i] = s * Math.max(0, d - 1.3); }
    }
    // the start line, square across the street, and where everything else is measured from it
    const a = loop ? pts[n - 1] : pts[0], d = dir(a, pts[loop ? 0 : 1]); this.start = { x: C.start[0], z: C.start[1], h: Math.atan2(d[0], d[1]), half: half(d, a) };
    this.s0 = this.near(C.start[0], C.start[1]) * this.ds; this.len = len; this.total = loop ? len * C.laps : len - C.end - this.s0;
    const f = loop ? null : dir(pts[n - 2], pts[n - 1]); this.fin = loop ? this.start : { x: pts[n - 1][0] - f[0] * C.end, z: pts[n - 1][1] - f[1] * C.end, h: Math.atan2(f[0], f[1]), half: half(f, pts[n - 1]) };
    // checkpoints: every corner, and halfway down the long streets
    const cps = []; let p = C.start; const add = (q) => { const l = hyp(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(l / 330)); for (let i = 1; i <= m; i++) cps.push({ x: p[0] + (q[0] - p[0]) * i / m, z: p[1] + (q[1] - p[1]) * i / m }); p = q; };
    for (const q of loop ? pts : pts.slice(1, -1)) add(q); add([this.fin.x, this.fin.z]);
    let from = Math.round(this.s0 / this.ds); for (const c of cps) { from = this.near(c.x, c.z, from, from + 180); c.s = from * this.ds - this.s0; } // in order, as a course can cross itself
    cps[cps.length - 1].s = loop ? len : this.total;
    this.cps = []; for (let l = 0; l < this.laps; l++) for (const c of cps) this.cps.push({ x: c.x, z: c.z, s: c.s + l * len });
  }
  at(i) { return this.loop ? ((i % this.N) + this.N) % this.N : clamp(i, 0, this.N - 1); }
  near(x, z, from = 0, to = this.N) { let b = from, bd = 1e9; for (let i = from; i < Math.min(to, this.N); i++) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  // follow something along the course: t.i is its last place, t.s the distance raced. Returns how far it is from the line.
  track(t, x, z, back = 6, ahead = 14) {
    let b = t.i, bd = 1e9; for (let j = -back; j <= ahead; j++) { if (!this.loop && (t.i + j < 0 || t.i + j >= this.N)) continue; const i = this.at(t.i + j), d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; b = t.i + j; } }
    t.i = b; const i = this.at(b), h = this.h[i]; t.along = (x - this.x[i]) * Math.sin(h) + (z - this.z[i]) * Math.cos(h); t.lat = -(x - this.x[i]) * Math.cos(h) + (z - this.z[i]) * Math.sin(h); t.s = b * this.ds + clamp(t.along, -STEP, STEP) - this.s0; return Math.sqrt(bd);
  }
  // a car's speed at every sample: what the corner allows, then early enough on the brakes to get down to it
  speeds(T, grip, wet) {
    const g = 9.81, tall = T.hcg > 0.8 ? 0.82 : 1, out = new Float32Array(this.N), w = 1 - wet * 0.25;
    for (let i = 0; i < this.N; i++) out[i] = Math.min(T.vmax, Math.sqrt(T.mu * this.mu[i] * w * g * 1.6 * tall * grip / Math.max(this.k[i], 1e-4)));
    for (let i = this.N * (this.loop ? 2 : 1) - 2; i >= 0; i--) { const a = i % this.N, b = this.at(a + 1); out[a] = Math.min(out[a], Math.sqrt(out[b] * out[b] + 2 * T.mu * this.mu[a] * w * g * 0.78 * this.ds)); }
    return out;
  }
}

// where a car in traffic will be in t seconds, as far as it has decided
const _at = { x: 0, z: 0, h: 0 };
function ahead(T, o, t) { const a = o.ai; let s = a.s + a.speed * t, leg = a.leg; if (s > leg.len && leg.type === 'turn' && a.nextLine) { s -= leg.len; leg = a.nextLine; } T.pointOn(leg, s, _at); if (s > leg.len && leg.type === 'line') { _at.x += leg.dx * (s - leg.len); _at.z += leg.dz * (s - leg.len); } return _at; }

// ---- one driver. Everything goes through throttle, brake and steering, the same as the player's car.
const _near = [], _ob = [];
export class Racer {
  constructor(race, v, who) {
    Object.assign(this, { race, v, who, g: race.g, i: 0, s: 0, lat: 0, off: 0, want: 0, planT: R() * 0.12, cap: 99, react: 0.12 + R() * 0.45 * (1.3 - who.skill), stuck: 0, jam: 0, rev: 0, side: 1, resets: 0, backs: 0, hits: 0, walls: 0, t: R() * 9, done: false, out: false, band: 1 });
    this.speeds = race.course.speeds(v.T, who.skill, this.g.env.rain); this.i = race.course.near(v.x, v.z); if (race.course.loop && this.i > race.course.N / 2) this.i -= race.course.N; race.course.track(this, v.x, v.z);
  }
  // pick the lane for the next couple of seconds: near the line, near where we are now, and not where anybody else will be
  plan() {
    const { g, v, race } = this, C = race.course, fx = Math.sin(v.h), fz = Math.cos(v.h), sp = Math.max(4, v.speed), look = clamp(sp * 2.6, 20, 95), wide = v.T.W / 2 + 0.55 - this.who.nerve * 0.3; _ob.length = 0;
    const add = (x, z, vx, vz, L, W, h, soft, late) => {
      let b = -1, bd = 24 * 24; for (let j = -3; j * C.ds < look + 6; j++) { const i = C.at(this.i + j), d = (C.x[i] - x) ** 2 + (C.z[i] - z) ** 2; if (d < bd) { bd = d; b = j; } } if (b === -1) return;
      const i = C.at(this.i + b), hh = C.h[i], s = Math.sin(hh), c = Math.cos(hh), q = Math.abs(Math.sin(h - hh)), k = Math.abs(Math.cos(h - hh)), along = b * C.ds + (x - C.x[i]) * s + (z - C.z[i]) * c - this.along;
      _ob.push({ along, lat: -(x - C.x[i]) * c + (z - C.z[i]) * s, vs: vx * s + vz * c, vl: -vx * c + vz * s, L: L / 2 * k + W / 2 * q, W: W / 2 * k + L / 2 * q, soft, late });
    };
    for (const o of g.vHash.query(v.x + fx * look * 0.5, v.z + fz * look * 0.5, look * 0.5 + 8, _near)) {
      if (o === v) continue; add(o.x, o.z, o.vx, o.vz, o.T.L, o.T.W, o.h, false);
      if (o.mode === 'traffic' && o.speed > 2) for (const t of [0.7, 1.4, 2.1]) { ahead(g.traffic, o, t); add(_at.x, _at.z, 0, 0, o.T.L, o.T.W, _at.h, false, t); } // traffic turns and pulls out: look at where it will be, too
    }
    for (const o of g.pHash.query(v.x + fx * look * 0.4, v.z + fz * look * 0.4, look * 0.4 + 3, _near)) if (!o.inVehicle && isRoad(o.pos.x, o.pos.z)) add(o.pos.x, o.pos.z, 0, 0, 0.7, 0.7, 0, true);
    let lo = -9, hi = 9; for (let j = 0; j < 9; j++) { const i = C.at(this.i + j); lo = Math.max(lo, C.lo[i]); hi = Math.min(hi, C.hi[i]); } if (lo > hi) lo = hi = (lo + hi) / 2;
    let best = 1e9, pick = 0, cap = 99; const wander = Math.sin(this.t * 0.4) * 0.5 * (1 - this.who.skill) * 3;
    for (let k = 0; k <= 10; k++) {
      const c = k === 10 ? clamp(wander, lo, hi) : lo + (hi - lo) * k / 9; let cost = Math.abs(c - wander) * 0.55 + Math.abs(c - this.want) * 0.5 + Math.abs(c - this.lat) * 0.15, vm = 99;
      for (const o of _ob) {
        const gap = Math.abs(o.along) - o.L - v.T.L / 2, room = o.W + wide + (o.soft ? 0.3 : 0), close = v.speed - o.vs;
        if (o.late) { const t = o.along / Math.max(v.speed, 4); if (o.along > 0 && Math.abs(t - o.late) < 0.5 && Math.abs(c - o.lat) < room) { cost += 9; vm = Math.min(vm, Math.sqrt(14 * Math.max(0, gap - 2))); } continue; }
        if (gap < 0.8) { if (Math.sign(c - o.lat) !== Math.sign(this.lat - o.lat) || Math.abs(c - o.lat) < room) cost += 9 + 3 * Math.max(0, room - Math.abs(c - o.lat)); continue; } // side by side: hold your lane
        if (o.along < 0) { if (o.vs > v.speed + 1 && gap / (o.vs - v.speed) < 1 && Math.abs(c - o.lat) < room) cost += 1.5; continue; }
        if (close < 0.3 && gap > 5) continue; const t = Math.min(gap / Math.max(close, 0.5), 9); if (t > 3) continue;
        const e = Math.abs(c - (o.lat + o.vl * t)), sweep = Math.abs(o.vl) > 2 ? 0.8 : 0; // cars crossing the street need more space
        if (e < room + sweep) { cost += 26 / (0.6 + t) + (room + sweep - e) * 2; const vs = Math.max(0, o.vs); vm = Math.min(vm, Math.sqrt(vs * vs + 12 * Math.max(0, gap - 1.5))); } else if (e < room + 0.7) cost += (room + 0.7 - e) * 1.5;
      }
      if (cost < best) { best = cost; pick = c; cap = vm; }
    }
    this.want = pick; this.cap = cap;
  }
  drive(dt) {
    const { v, race, g } = this, C = race.course; if (this.out) return; this.t += dt; v.lightsOn = g.env.night;
    if (v.dead || v.health <= 0) { this.out = true; v.input.throttle = 0; v.input.brake = 1; return; }
    if (race.phase !== 'go' && race.phase !== 'after') { v.input.throttle = 0; v.input.steer = 0; v.input.brake = 0; v.input.handbrake = 1; return; }
    if ((this.react -= dt) > 0) return; v.input.handbrake = 0;
    const away = C.track(this, v.x, v.z), sp = v.forwardSpeed;
    if ((this.planT -= dt) <= 0) { this.planT = 0.1; if (this.done) this.settle(); else this.plan(); }
    this.off += clamp(this.want - this.off, -dt * clamp(sp * 0.22, 0.8, 5), dt * clamp(sp * 0.22, 0.8, 5));
    // steer for a point a little way down the road
    const ld = clamp(4.5 + sp * 0.4, 6, 24), ti = C.at(Math.round(this.i + (this.along + ld) / C.ds)), o = clamp(this.off, C.lo[ti], C.hi[ti]), tx = C.x[ti] - Math.cos(C.h[ti]) * o, tz = C.z[ti] + Math.sin(C.h[ti]) * o;
    const err = angDiff(v.h, Math.atan2(tx - v.x, tz - v.z)), dist = Math.max(3, hyp(tx - v.x, tz - v.z)), T = v.T, mu = T.mu * C.mu[C.at(this.i)] * (1 - g.env.rain * 0.25), dmax = Math.min(T.steer, Math.atan(mu * 9.81 * 1.6 * (T.hcg > 0.8 ? 0.82 : 1) * v.wb / Math.max(sp * sp, 1)));
    let steer = Math.abs(err) > 1.4 ? -Math.sign(err) : clamp(-Math.atan(2 * Math.sin(err) / dist * v.wb) / dmax, -1, 1);
    let want = Math.min(this.speeds[C.at(this.i + 1)] * this.band, this.cap); if (Math.abs(err) > 0.5) want = Math.min(want, 8); if (away > 9) want = Math.min(want, 13); if (this.done) want = Math.min(want, 12);
    if (!C.loop && this.i > C.N - 9) want = 0;
    let throttle = clamp((want - sp) * 0.6, 0, 1), brake = clamp((sp - want - 0.4) * 0.3, 0, 1);
    // wedged: back out with the wheel the other way. If that keeps failing and nobody is looking, carry on from a clear bit of road
    if (Math.abs(sp) < 1 && want > 3) { this.stuck += dt; this.jam += dt; } else { this.stuck = Math.max(0, this.stuck - dt); if (sp > 6) this.jam = Math.max(0, this.jam - dt * 2); }
    if (this.rev > 0) { this.rev -= dt; throttle = 0; brake = 1; steer = -steer || this.side * 0.5; this.stuck = 0; if (this.rev <= 0) this.side = -this.side; } else if (this.stuck > 0.9) { this.rev = 1 + R() * 0.7; this.backs++; this.stuck = 0; }
    if ((this.jam > 5 || away > 45) && !this.done) this.rejoin();
    v.input.throttle = throttle; v.input.brake = brake; v.input.steer = steer;
  }
  rejoin() {
    const { v, g, race } = this, C = race.course, P = g.player.pos, seen = (x, z) => hyp(x - P.x, z - P.z) < 45 || g.inView(x, 1, z, 4) && hyp(x - P.x, z - P.z) < 260; if (seen(v.x, v.z)) return;
    for (const j of [2, 6, 10, -4, -8]) { const i = C.at(this.i + j), x = C.x[i], z = C.z[i]; if (seen(x, z) || g.vehicles.some((o) => o !== v && hyp(o.x - x, o.z - z) < 7)) continue; v.place(x, z, C.h[i]); this.off = this.want = 0; this.jam = this.stuck = this.rev = 0; this.resets++; return; }
  }
  // finished: ease over to the right lane, then become an ordinary car in traffic
  settle() {
    const { v, g } = this, C = this.race.course, i = C.at(this.i + 3), h = C.h[i], q = Math.round(h / (Math.PI / 2)) * Math.PI / 2, dx = Math.round(Math.sin(q)), dz = Math.round(Math.cos(q)); this.plan(); if (Math.abs(angDiff(h, q)) > 0.12 || C.x[i] < -605) return;
    const line = Math.round((dx ? v.z : v.x) / 100) * 100, lane = line + (dx ? dx : -dz) * laneOff(line), here = dx ? v.z : v.x, side = dx ? dx : -dz; this.want = clamp(this.lat + (lane - here) * side, C.lo[i], C.hi[i]);
    const p = dx ? v.x : v.z, d = dx || dz, a = d > 0 ? Math.floor(p / 100) * 100 : Math.ceil(p / 100) * 100, G = g.traffic.graph, A = G.nodes.get(dx ? a + ',' + line : line + ',' + a), B = G.nodes.get(dx ? a + d * 100 + ',' + line : line + ',' + (a + d * 100)); if (!A || !B || !A.edges.includes(B) || Math.abs(lane - here) > 0.3 || Math.abs(angDiff(v.h, q)) > 0.06) return;
    const leg = g.traffic.legFor(A, B), s = (v.x - leg.p0.x) * leg.dx + (v.z - leg.p0.z) * leg.dz; if (s < 1 || s > leg.len - 25) return;
    v.mode = 'traffic'; v.ai = { leg, s, speed: v.speed, prev: A, cur: B, next: null, wait: 0 }; v.driverLook = true; v.keep = false; g.traffic.cars.push(v); this.gone = true;
  }
}

// ---- tuned cars: the usual body with a wing on the back. The wing hangs off the body, so it goes when the body does.
let wingGeo = null; const wingMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.45, metalness: 0.2 }), decks = {};
function tuned(who, x, z, h) {
  const v = new Vehicle(who.car, who.c); if (!wingGeo) { const bx = (w, a, d, x, y, z) => new THREE.BoxGeometry(w, a, d).translate(x, y, z); wingGeo = mergeGeometries([bx(1.42, 0.035, 0.27, 0, 0.2, 0), bx(0.04, 0.2, 0.12, 0.45, 0.1, 0.03), bx(0.04, 0.2, 0.12, -0.45, 0.1, 0.03), bx(0.03, 0.12, 0.29, 0.71, 0.2, 0), bx(0.03, 0.12, 0.29, -0.71, 0.2, 0)]); }
  const z0 = -v.T.L / 2 + (who.car === 'compact' ? 0.5 : 0.34); // on the roof edge of a hatch, on the trunk of the others
  decks[who.car] ??= (() => { const p = v.geo.body.attributes.position; let y = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - z0) < 0.22 && Math.abs(p.getX(i)) < 0.55) y = Math.max(y, p.getY(i)); return y; })();
  const w = new THREE.Mesh(wingGeo, wingMat); w.position.set(0, decks[who.car] - 0.02, z0); v.body.add(w);
  v.place(x, z, h); v.mode = 'parked'; v.locked = true; v.alarm = true; v.keep = true; v.fuel = v.fuelMax; return v;
}
let lineGeo = null, lineMat = null;
function chequer(scene, at) {
  if (!lineGeo) { const n = 18; lineGeo = new THREE.PlaneGeometry(1, 1, n, 2).toNonIndexed(); lineGeo.rotateX(-Math.PI / 2); const c = []; for (let f = 0; f < n * 4; f++) { const q = f >> 1, a = (q % n + Math.floor(q / n)) % 2 ? 0.8 : 0.03; for (let k = 0; k < 3; k++) c.push(a, a, a); } lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); lineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); }
  const m = new THREE.Mesh(lineGeo, lineMat); m.scale.set(at.half * 2 - 0.4, 1, 2); m.rotation.y = at.h; m.position.set(at.x, heightAt(at.x, at.z) + 0.015, at.z); m.receiveShadow = true; scene.add(m); return m;
}

export class Race {
  constructor(races, meet, id, car) {
    const g = races.g; Object.assign(this, { races, g, meet, id, car, slips: id === 'slips', course: races.course(id), phase: 'load', bots: [], order: [], t: 0, cp: 0, me: { i: 0, s: 0 }, place: 0, lostT: 0, lineT: 6, gpsT: 0, thinT: 0, extras: [], lines: [], kind: 'race' });
    this.tier = races.tier(); this.fee = this.slips ? 0 : LADDER[this.tier].fee; this.who = races.field(meet, this.slips); this.pot = this.fee * (this.who.length + 1); this.lawAt = this.tier >= 3 && R() < 0.4 ? 0.3 + R() * 0.3 : 9; g.state.cash -= this.fee;
  }
  say(who, kind, force) { if (!force && this.lineT > 0) return; this.lineT = 7; this.g.hud.subtitle(`<b>${who.n}:</b> ${R.pick(LINES[kind])}`, 2.6); }
  // everybody rolls up to the line while the screen is dark
  line() {
    const { g, course: C, car } = this, P = g.player, S = C.start, fx = Math.sin(S.h), fz = Math.cos(S.h), n = this.who.length; if (g.interact.act !== this) return;
    if (P.vehicle !== car) { if (P.vehicle) P.exit(true); P.enter(car); }
    const slot = (k) => { const b = 4 + k * 4.6, l = k % 2 ? -2.5 : 2.5; return [S.x - fx * b - fz * l, S.z - fz * b + fx * l]; };
    for (const v of [...g.vehicles]) if (v !== car && !v.keep && !v.owned && (v.mode === 'traffic' || v.mode === 'ai' || v.mode === 'parked') && hyp(v.x - S.x, v.z - S.z) < (v.mode === 'parked' ? 34 : 75) && !g.police.units.some((u) => u.v === v) && (v.mode !== 'parked' || Math.abs((v.x - S.x) * fz - (v.z - S.z) * fx) < 4.4)) g.removeVehicle(v);
    this.meet.take?.(this.who);
    this.who.forEach((w, k) => { const p = slot(k), v = tuned(w, p[0], p[1], S.h); v.mode = 'cop'; g.addVehicle(v); this.bots.push(new Racer(this, v, w)); }); // 'cop' is the game's word for a car somebody else is driving
    const p = slot(n); car.place(p[0], p[1], S.h); P.hold = true; g.camRig.yaw = S.h + Math.PI; g.camRig.pitch = 0.16; this.me.i = C.near(car.x, car.z); if (C.loop && this.me.i > C.N / 2) this.me.i -= C.N; C.track(this.me, car.x, car.z);
    this.lines.push(chequer(g.scene, S)); if (!C.loop) this.lines.push(chequer(g.scene, C.fin));
    // somebody to call the start, and a few to watch it
    for (let k = 0; k < 4; k++) { const s = k % 2 ? -1 : 1, d = S.half + 1.3 + R() * 0.5, a = k ? 1 - k * 3.2 : 2.2, q = { x: S.x + fx * a - fz * s * d, z: S.z + fz * a + fx * s * d }; if (colliders.resolveCircle(q, 0.45, heightAt(q.x, q.z) + 1) || g.peds.list.some((o) => hyp(o.pos.x - q.x, o.pos.z - q.z) < 0.9)) continue; const h = Math.atan2(S.x - fx * 4 - q.x, S.z - fz * 4 - q.z), e = g.peds.spawn(g.peds.makeLook('nightlife'), q.x, q.z, { state: 'crowd', h }); e.keep = true; e.home = { x: q.x, z: q.z }; e.roomH = h; e.idleAnim = k ? R.pick(['clap', 'photo', 'cheer']) : 'hail'; this.extras.push(e); }
    this.traffic = g.traffic.max; g.traffic.max = Math.ceil(this.traffic * 0.4); this.phase = 'count'; this.hold = 4.6; g.big(C.C.name, C.loop ? `${C.laps} laps` : C.C.where, 1.6); g.hud.objective(`${n + 1} cars on the line`); this.point();
  }
  status(t) { const g = this.g; g.hud.objective(t); this.el ||= document.getElementById('objective'); this.el.classList.remove('new'); } // places change all the time: no blinking
  point() { const c = this.course.cps[this.cp], g = this.g; g.missions.marker = c ? { x: c.x, z: c.z } : null; this.gpsT = 0; }
  // the arrows follow the course, not the shortest way there
  arrows(dt) { const g = this.g, c = this.course.cps; if ((this.gpsT -= dt) <= 0) { this.gpsT = 0.9; const path = []; let l = 0, p = this.car; for (let k = this.cp; k < c.length && l < 260; k++) { l += hyp(c[k].x - p.x, c[k].z - p.z); path.push({ x: c[k].x, z: c[k].z }); p = c[k]; } g.gps.path = path; } g.gps.key = 'undefined#f2b632'; g.gps.t = 2; }
  // places by distance raced. You can't get credit for road past a checkpoint you missed
  myS() { return Math.min(this.me.s, (this.course.cps[this.cp]?.s ?? 1e9) + 4); }
  // everybody hears a race coming: traffic waits at the corner until it has gone by
  yields(dt) {
    const g = this.g; if ((this.yT = (this.yT || 0) - dt) <= 0) {
      this.yT = 0.15; const W = this.waiting ||= new Set(); W.clear(); const run = [this.car, ...this.bots.filter((b) => !b.out && !b.gone).map((b) => b.v)];
      for (const c of g.traffic.cars) { const a = c.ai; if (c.mode !== 'traffic' || a.leg.type !== 'line') continue; const left = a.leg.len - a.s; if (left > 34 || left < 0) continue; const J = a.cur; for (const v of run) { const dx = J.x - v.x, dz = J.z - v.z, d = hyp(dx, dz); if (d < clamp(v.speed * 4, 24, 150) && (d < 16 || dx * v.vx + dz * v.vz > d * v.speed * 0.5)) { W.add(c); break; } } }
    }
    for (const c of this.waiting) if (c.mode === 'traffic') { const a = c.ai; a.a = Math.min(a.a || 0, 0); a.speed = Math.max(0, a.speed - 9 * dt); }
  }
  // cars already on the course and out of sight leave it
  thin(dt) {
    if ((this.thinT -= dt) > 0) return; this.thinT = 0.4; const g = this.g, P = g.player.pos, over = g.traffic.cars.length - g.traffic.max; if (over <= 0) return;
    for (const v of g.traffic.cars) if (v.mode === 'traffic' && !v.keep && g.vehicles.includes(v) && hyp(v.x - P.x, v.z - P.z) > 85 && !g.inView(v.x, 1, v.z, 5)) { g.removeVehicle(v); break; }
  }
  run(dt) { // the opponents, whether or not you are still in it
    const g = this.g, C = this.course, P = g.player.pos; this.lineT -= dt;
    for (const b of this.bots) {
      if (b.gone) continue; const v = b.v; if (!g.vehicles.includes(v) || g.player.vehicle === v) { b.gone = b.out = true; continue; }
      b.band = this.phase === 'go' && !b.done ? 1 - clamp((b.s - this.myS()) / 160, -1, 1) * (b.s > this.myS() ? 0.09 : 0.05) : 1; // ease off a touch when well ahead, push a touch when well behind
      const was = b.out; b.drive(dt); if (b.out && !was) { v.mode = v.dead ? 'wreck' : 'ai'; v.ai = { stalled: 9 }; v.keep = false; g.traffic.adopt(v); if (hyp(v.x - P.x, v.z - P.z) < 90) this.say(b.who, 'out', true); }
      if (!b.out && (Math.abs(v.x - P.x) >= 350 || Math.abs(v.z - P.z) >= 350)) for (let a = dt; a > 1e-6; a -= 1 / 60) { const h = Math.min(a, 1 / 60); v.step(h, { wet: g.env.rain }); collideStatic(v, h); } // the city stops moving cars this far away
      if (!b.done && !b.out && b.s >= C.total) { b.done = true; b.time = this.t; this.order.push(b); }
      if (b.done && this.phase === 'after' && !b.keep && hyp(v.x - P.x, v.z - P.z) > 120 && !g.inView(v.x, 1, v.z, 4) || this.phase === 'after' && hyp(v.x - P.x, v.z - P.z) > 300) { g.removeVehicle(v); b.gone = true; }
      else if (b.done && v.speed < 0.3 && !C.loop && b.i > C.N - 12) { v.mode = 'ai'; v.ai = { stalled: 9 }; v.keep = false; g.traffic.adopt(v); b.gone = true; }
    }
  }
  update(dt) {
    const { g, course: C, car } = this, P = g.player;
    if (this.phase === 'load') { if (!g._fade) g.fade(() => this.line()); return; }
    if (P.vehicle !== car) return this.fail('You left your car.'); if (car.dead || car.health <= 0) return this.fail('Your car is wrecked.');
    this.arrows(dt); this.thin(dt); this.yields(dt);
    if (this.phase === 'count') {
      const n = Math.floor(this.hold); this.hold -= dt; if (n !== this.last && n > 0 && n < 4) { g.big(String(n), '', 0.7); g.audio.beep(520, 0.12, 0.12, 'sine'); if (n === 3) this.say(R.pick(this.who), 'start', true); } this.last = n;
      if (this.hold > 1) return; P.hold = false; this.phase = 'go'; g.big('Go', '', 0.8); g.audio.beep(1040, 0.35, 0.14, 'sine'); for (const e of this.extras) if (!e.dead) { e.idleAnim = 'cheer'; } g.audio.crowd('cheer', C.start.x, C.start.z, 4); return;
    }
    if (this.phase !== 'go') return; this.t += dt; g.hud.timer(this.t);
    const away = C.track(this.me, car.x, car.z, 25, 25), cp = C.cps[this.cp];
    if (hyp(car.x - cp.x, car.z - cp.z) < 18 && (this.cp < C.cps.length - 1 || this.me.s >= cp.s)) { if (++this.cp >= C.cps.length) return this.finish(); g.audio.beep(990, 0.08, 0.1, 'sine'); this.missed = false; this.point(); }
    else if (this.me.s > cp.s + 45 && away < 40 && !this.missed) { this.missed = true; g.toast('You missed a checkpoint. Go back for it.'); }
    // too far off the course and you're out
    const gone = away > 48; this.lostT = gone ? this.lostT + dt : 0; if (this.lostT > 9 || away > 190) return this.fail('You left the course.');
    if (gone && this.lostT > 1 || this.lostT > 0) { const n = C.near(car.x, car.z), q = C.at(this.me.i); if (hyp(C.x[n] - car.x, C.z[n] - car.z) < 20 && Math.abs(n - q) > 25) { const lap = Math.floor(this.me.i / C.N); this.me.i = C.loop ? n + lap * C.N : n; } }
    const s = this.myS(); let place = 1; for (const b of this.bots) if (b.done || !b.out && b.s > s) place++;
    if (this.place && place !== this.place && this.t > 6) { const b = this.bots.filter((q) => !q.out && !q.done).sort((x, y) => Math.abs(x.s - s) - Math.abs(y.s - s))[0]; if (b && Math.abs(b.s - s) < 25) this.say(b.who, place < this.place ? 'passed' : 'pass'); }
    this.place = place; const lap = Math.min(C.laps, Math.floor(Math.max(0, this.me.s) / C.len) + 1);
    this.status(gone ? `Get back on the course<small>${Math.ceil(9 - this.lostT)} seconds</small>` : `${ORD[place]} of ${this.bots.length + 1}${C.loop ? `<small>Lap ${lap} of ${C.laps}</small>` : ''}`);
    for (const b of this.bots) if (!b.out && hyp(b.v.x - car.x, b.v.z - car.z) < 5.6 && b.v.speed + car.speed > 8 && Math.abs(b.v.r) + Math.abs(car.r) > 1.4) this.say(b.who, 'bump');
    if (this.t / 75 > this.lawAt) { this.lawAt = 99; g.police.report(this.tier >= 5 ? 2 : 1, car.x, car.z); this.say(this.bots[0].who, 'cops', true); }
    if (this.bots.every((b) => b.done || b.out) && this.order.length) { this.homeT = (this.homeT ?? 30) - dt; if (this.homeT < 20 && !this.told) { this.told = true; g.toast('Everybody else is home. Finish in <b>20 seconds</b> or it doesn\'t count.'); } if (this.homeT <= 0) return this.fail('Everybody went home without you.'); }
  }
  finish() {
    const g = this.g, P = g.player, st = this.races.st, place = this.order.length + 1, n = this.bots.length + 1, won = place === 1, pay = this.slips ? 0 : won ? this.pot - this.fee : place === 2 ? this.fee : 0, best = st.best[this.id], t = this.t;
    st.runs++; if (won && !this.slips) st.wins++; st.rep += won ? 3 : place === 2 ? 1 : 0; g.state.cash += pay; if (!best || t < best) st.best[this.id] = Math.round(t * 10) / 10; g.skill('driving', won ? 7 : 4);
    g.interact.endAct(); g.big(`${ORD[place]} of ${n}`, this.slips ? (won ? 'The car is yours' : 'You lost your car') : `${clock(t)}${pay ? `, +${fmtMoney(pay)}` : ''}`, 4); if (best && t < best) g.toast(`Your best on the ${this.course.C.name}: <b>${clock(t)}</b>`);
    if (won) { g.audio.missionPassed(); g.audio.crowd('cheer', P.pos.x, P.pos.z, 5); P.ped.char.setExpression(2); P.painT = 3; P.hornT = 0.7; g.audio.horn(this.car.x, this.car.z, true); g.feed('@passyunk_pace', `New name at the ${this.meet.d.name}: won the ${this.course.C.name} in ${clock(t)}.`); } else { if (pay) g.audio.cash(); else g.audio.missionFailed(); }
    const b = (won ? this.bots : this.order).find((q) => !q.out) || this.bots[0]; this.say(b.who, won ? 'lost' : 'won', true); if (this.slips) this.races.settle = { t: 2.6, won, b, car: this.car };
    if (won && this.races.tier() > this.tier) g.toast(`Word gets around. Entry is <b>${fmtMoney(LADDER[this.races.tier()].fee)}</b> from now on.`, 7); if (won && st.wins === SLIPS_AT && !st.prize) g.toast('<b>Mikey Blue</b> wants to race you for the car. Ask at any meet.', 8);
    g.save?.(true);
  }
  fail(msg) { const g = this.g; if (this.slips && this.phase === 'go' && !this.car.dead) this.races.settle = { t: 2.6, won: false, b: this.bots[0], car: this.car }; this.races.st.runs++; g.interact.endAct(); g.big('Race lost', msg, 3.5); g.audio.missionFailed(); }
  end() { // called however it ends: finished, failed, dead or arrested
    const g = this.g; if (this.traffic) g.traffic.max = this.traffic; if (this.phase === 'load' && !this.bots.length) g.state.cash += this.fee; this.phase = 'after'; this.afterT = 0; g.gps.key = null; if (this.bots.length) this.races.old.push(this);
  }
  // the rest drive home; the painted line and the onlookers go once you have
  after(dt) {
    const g = this.g, P = g.player.pos, S = this.course.start; this.run(dt); this.t += dt; this.afterT += dt;
    if (this.extras.length && (this.afterT > 6 || this.t > 25)) { for (const e of this.extras) { if (e.removed) continue; e.keep = false; if (!e.dead && e.state === 'crowd') e.state = 'walk'; } this.extras = []; }
    this.lines = this.lines.filter((m) => { if (hyp(m.position.x - P.x, m.position.z - P.z) < 110) return true; g.scene.remove(m); return false; });
    return !this.lines.length && !this.extras.length && this.bots.every((b) => b.gone);
  }
}

// ---- a meet: tuned cars at the curb with people round them after dark, one organiser by day
class Meet {
  constructor(races, d) { this.races = races; this.g = races.g; this.d = d; this.up = false; this.cars = []; this.peds = []; this.org = null; }
  build(night) {
    const { g, d } = this, fx = Math.sin(d.h), fz = Math.cos(d.h), rx = -fz, rz = fx; this.up = true; this.night = night;
    const field = this.races.field(this, false), n = night ? Math.min(4, field.length) : 1, side = d.median ? 2.0 : 3.7, at = (a, l) => ({ x: d.x - fx * a + rx * l, z: d.z - fz * a + rz * l });
    for (const o of [...g.traffic.parked]) if (!o.keep && !o.owned && hyp(o.x - d.x + fx * 16, o.z - d.z + fz * 16) < 26 && o !== g.player.vehicle && g.vehicles.includes(o)) g.removeVehicle(o);
    for (let k = 0; k < n; k++) { const p = at(4 + k * 8.4, 0); if (g.vehicles.some((o) => hyp(o.x - p.x, o.z - p.z) < 6)) continue; const v = tuned(field[k], p.x, p.z, d.h); g.addVehicle(v); v.lightsOn = night ? 1 : 0; this.cars.push({ v, who: field[k] }); }
    const put = (a, l, h, anim, look) => { const q = at(a, l); for (let k = 0; k < 3; k++) if (!colliders.resolveCircle(q, 0.45, heightAt(q.x, q.z) + 1)) break; if (g.peds.list.some((o) => !o.dead && hyp(o.pos.x - q.x, o.pos.z - q.z) < 0.8) || colliders.resolveCircle({ x: q.x, z: q.z }, 0.35, heightAt(q.x, q.z) + 1)) return null; const p = g.peds.spawn(look || g.peds.makeLook('nightlife'), q.x, q.z, { state: 'crowd', h }); p.keep = true; p.home = { x: q.x, z: q.z }; p.roomH = h; p.idleAnim = anim; this.peds.push(p); return p; };
    const road = Math.atan2(-rx, -rz); let look = g.peds.makeLook('civ'); for (let k = 0; k < 30 && !!look.female !== d.female; k++) look = g.peds.makeLook('civ'); this.org = put(1.5, side, road, 'lookout', look) || put(3.5, side, road, 'lookout', look); if (this.org) { this.org.staff = true; this.org.hasPhone = false; }
    if (!night) return; const pair = (a) => { const p = put(a, side - 0.1, d.h, 'talk'), q = put(a + 1.15, side - 0.1, d.h + Math.PI, 'listen'); if (p) p.h = p.roomH = d.h + Math.PI; if (q) q.h = q.roomH = d.h; if (p && q) p.group = q.group = [p, q], p.mood = q.mood = 'talk'; };
    pair(9); if ((g.quality.crowd || 1) > 0.6) pair(21); put(15.5, side + (d.median ? 0 : 0.4), road, 'drink'); put(26.5, side, road, 'text');
  }
  // the ones who are racing you leave the curb
  take(who) { this.cars = this.cars.filter((c) => { if (!who.includes(c.who) || !this.g.vehicles.includes(c.v) || c.v === this.g.player.vehicle) return true; this.g.removeVehicle(c.v); return false; }); }
  drop() {
    const g = this.g; for (const c of this.cars) if (g.vehicles.includes(c.v) && c.v !== g.player.vehicle && !c.v.abandoned) g.removeVehicle(c.v); for (const p of this.peds) if (!p.removed) g.peds.remove(p);
    this.cars = []; this.peds = []; this.org = null; this.up = false;
  }
  get open() { const o = this.org; return !!o && !o.removed && !o.dead && (o.state === 'crowd' || o.state === 'talk') && !(o.down > 0); }
}

export class Races {
  constructor(G) {
    this.g = G; this.courses = {}; this.old = []; this.meets = MEETS.map((d) => new Meet(this, d)); this.settle = null; this.checkT = 0;
    G.events.on('enterVehicle', (v) => { // somebody is still sitting in it
      for (const r of [this.race, ...this.old]) for (const b of r?.bots || []) if (b.v === v && !b.gone && !b.out && b.v !== r.car) { b.gone = b.out = true; G.player.eject(v); G.crime('carjack', 1, v.x, v.z); }
    });
  }
  get st() { return this.g.state.races ??= { wins: 0, runs: 0, rep: 0, best: {}, prize: null }; }
  get race() { const a = this.g.interact?.act; return a instanceof Race ? a : null; }
  course(id) { return this.courses[id] ||= new Course(id); }
  tier() { const w = this.st.wins; let t = 0; while (LADDER[t + 1] && w >= LADDER[t + 1].wins) t++; return t; }
  // who turns up: the same faces at a meet until you win again
  field(meet, slips) {
    if (slips) return [RIVALS[RIVALS.length - 1]]; const t = this.tier(), n = LADDER[t].n, want = [0, 1, 1, 2, 3, 3][t], pool = RIVALS.filter((r) => r.lv <= want && r.lv >= want - 1), k = this.meets.indexOf(meet) + this.st.wins, out = [];
    for (let i = 0; out.length < Math.min(n, pool.length); i++) out.push(pool[(k + i) % pool.length]); for (const r of RIVALS) if (out.length < n && r.lv < 9 && r.lv >= want - 2 && !out.includes(r)) out.push(r); return out;
  }
  // rough speed of a car against another: pull, top end, and what shape it's in
  pace(T, v) { return (T.vmax / 132 + T.P / T.m / 320) * (v ? 0.6 + 0.4 * Math.min(1, v.health / v.maxHealth * 1.4) : 1); }
  near(p, r) { return this.meets.find((m) => m.open && hyp(m.org.pos.x - p.x, m.org.pos.z - p.z) < r); }
  // the car you came in
  ride(m) { const g = this.g, P = g.player; return P.vehicle || g.vehicles.filter((v) => (v.id === P.lastCarId || v.owned) && !v.dead && v.mode === 'parked' && hyp(v.x - m.org.pos.x, v.z - m.org.pos.z) < 45).sort((a, b) => (b.id === P.lastCarId) - (a.id === P.lastCarId))[0] || null; }
  onFoot() { const P = this.g.player, m = !P.dead && this.near(P.pos, 2.6); return m ? [[`Talk to ${m.d.org} about racing`, () => this.talk1(m)]] : null; }
  inCar(v) { const m = v.speed < 3 && this.near(v, 13); return m ? [[`Race: talk to ${m.d.org}`, () => this.talk1(m)]] : null; }
  line(m, text, t = 3.4) { m.org.char.say(t * 0.8); m.org.sayT = t * 0.8; this.g.hud.subtitle(`<b>${m.d.org}:</b> ${text}`, t); }
  talk1(m) {
    const g = this.g, P = g.player, st = this.st, fee = LADDER[this.tier()].fee, v = this.ride(m); if (!P.vehicle) P.act('talk', 1.6);
    if (g.police.stars) return this.line(m, 'You brought cops here? Get lost till they do.'); if (!v) return this.line(m, 'Where\'s your ride? Park it close, then we\'ll talk.');
    if (v.police) return this.line(m, 'Is that a cop car? Nope. Never seen you before.'); if (v.T.bus || v.T.L > 7) return this.line(m, 'That\'s a bus, hon. Bring a car.'); if (v.health < v.maxHealth * 0.3) return this.line(m, 'That thing\'s about to catch fire. Get it fixed on Spring Garden first.'); if (v.fuel < 5) return this.line(m, 'You\'re on fumes. Fill it up and come back.');
    const menu = [m.d.home, m.d.also].map((id) => ({ id, t: `${COURSES[id].name}, ${fmtMoney(fee)}` })); if (st.wins >= SLIPS_AT && !st.prize) menu.push({ id: 'slips', t: 'Mikey Blue, for the car' }); menu.push({ t: 'Not now' });
    const slow = () => this.pace(v.T, v) < 0.72 * this.field(m, false).reduce((a, w) => a + this.pace(TYPES[w.car]), 0) / LADDER[this.tier()].n; let ask = null; const self = this;
    const show = () => g.hud.dialog(menu.map((o) => o.t)), act = { kind: 'meet', update() {
      if (!m.open || hyp(P.pos.x - m.org.pos.x, P.pos.z - m.org.pos.z) > 16 || g.police.stars) return g.interact.endAct(); if (!P.vehicle) P.faceTo = m.org;
      for (let i = 0; i < menu.length; i++) if (g.input.hit('Digit' + (i + 1))) {
        const o = menu[i]; if (!o.id) return g.interact.endAct(); if (o.id !== 'slips' && g.state.cash < fee) { self.line(m, `Cash only, ${fmtMoney(fee)} up front. There's an ATM around the corner.`); return g.interact.endAct(); }
        if (o.id === 'slips' && self.pace(v.T, v) < 0.7) { self.line(m, 'Mikey won\'t get out of bed for that. Bring a real car.'); return g.interact.endAct(); }
        if (ask !== o.id && o.id !== 'slips' && slow()) { ask = o.id; menu.splice(0, menu.length, { id: o.id, t: 'Race it anyway' }, { t: 'I\'ll find something faster' }); show(); return self.line(m, `In a ${v.T.name}? They'll be home in bed before you finish. A V8 or a GT, that's a race.`, 4.5); }
        g.interact.endAct(); if (g.vehicles.includes(v) && !v.dead) g.interact.begin(new Race(self, m, o.id, v)); return;
      }
    }, end() { g.hud.dialog(null); } };
    if (!g.interact.begin(act)) return; show(); m.org.talkAnim = 'talk'; this.line(m, st.runs ? (st.wins > 5 ? 'Look who it is. Who do you want tonight?' : m.d.hi) : `Entry's ${fmtMoney(fee)}. Second gets it back, winner takes the rest.`);
  }
  update(dt) {
    const g = this.g, P = g.player, pp = P.pos; this.race?.phase !== undefined && this.race.phase !== 'load' && this.race.run(dt);
    if (this.old.length) this.old = this.old.filter((r) => !r.after(dt));
    if (this.settle && !g.inside && (this.settle.t -= dt) <= 0) this.slips();
    if ((this.checkT -= dt) > 0 || g.inside) return; this.checkT = 0.25; const night = g.env.hour >= 20 || g.env.hour < 4.5, jump = !this.last || hyp(this.last.x - pp.x, this.last.z - pp.z) > 60; this.last = { x: pp.x, z: pp.z };
    for (const m of this.meets) {
      const d = hyp(m.d.x - pp.x, m.d.z - pp.z), unseen = jump || d > 115 || !g.inView(m.d.x - Math.sin(m.d.h) * 14, 1, m.d.z - Math.cos(m.d.h) * 14, 20);
      if (m.up) { if (d > 230 || (m.night !== night || m.org && !m.open && d > 60) && unseen && d > 40 && !this.race && g.interact.act?.kind !== 'meet') m.drop(); }
      else if (d < 180 && unseen && !P.dead && !this.race && !(g.police.stars && d < 90)) m.build(night);
    }
    // the car you won waits outside Dez's place after a load
    const pr = this.st.prize; if (pr && !this.won && hyp(172 - pp.x, 605.7 - pp.z) < 260 && !g.vehicles.some((o) => hyp(o.x - 172, o.z - 605.7) < 5.5) && (jump || !g.inView(172, 1, 605.7, 4))) this.keep(tuned(pr, 172, 605.7, Math.PI / 2), true);
  }
  keep(v, add) { v.owned = true; v.locked = v.alarm = false; v.keep = true; if (add) this.g.addVehicle(v); this.won = v; }
  // pink slips: hand over the keys while the screen is dark
  slips() {
    const g = this.g, P = g.player, { won, b, car } = this.settle; if (g._fade) return; if (P.dead) { this.settle = null; return; } this.settle = null;
    if (won) this.st.prize = { car: b.who.car, c: b.who.c }; g.save?.(true);
    g.fade(() => {
      const spot = () => { let s = null; for (let k = 0; k < 60 && !s; k++) s = g.traffic.curbSpot(P.pos.x, P.pos.z, 0, 70 + k * 2); return s; };
      if (won) { const s = spot(); if (g.vehicles.includes(b.v)) g.removeVehicle(b.v); b.gone = b.out = true; if (!s) return; this.keep(tuned(b.who, s.x, s.z, s.h), true); g.state.waypoint = { x: s.x, z: s.z }; g.gps.set(g.state.waypoint); g.toast('Mikey left the car at the curb. The keys are in it.', 7); }
      else { if (P.vehicle === car) P.exit(true); if (g.vehicles.includes(car)) { P.cars = (P.cars || []).filter((o) => o !== car); g.removeVehicle(car); if (this.won === car) { this.won = null; this.st.prize = null; } } g.hud.subtitle(`<b>${b.who.n}:</b> Nothing personal. Bus stops right there.`, 4); }
    });
  }
  icons() { return this.g.interact.act || this.g.missions.active ? null : MEETS.map((d) => ({ x: d.x, z: d.z, c: '#9be37a', t: 'X', label: d.name })); }
  brief() { const st = this.st, t = this.tier(); return [['Street races', `Meets on Columbus Blvd, South Broad, Cecil B Moore, Callowhill at the Parkway and Washington Ave, marked X on the map. ${st.runs ? `Won ${st.wins} of ${st.runs}. ` : ''}Entry is ${fmtMoney(LADDER[t].fee)}.${st.wins >= SLIPS_AT && !st.prize ? ' Mikey Blue will race you for the car.' : ''}`]]; }
  stats() { const st = this.st, r = st.rep; return st.runs ? [['Street races won', `${st.wins} of ${st.runs}`], ['Name on the street', r < 4 ? 'New face' : r < 12 ? 'Known' : r < 25 ? 'Respected' : 'The one to beat'], ...Object.entries(st.best).map(([k, t]) => [`Best, ${COURSES[k]?.name || k}`, clock(t)])] : null; }
}
