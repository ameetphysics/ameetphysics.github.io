// Small shared helpers: math, seeded random, spatial hash.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
// plain square root: Math.hypot guards against overflow, which makes it several times slower
export const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
const money = new Intl.NumberFormat('en-US'), paid = new Map(); // the HUD asks for the same few amounts every frame
export const fmtMoney = (n) => { n = Math.round(n); let t = paid.get(n); if (!t) { if (paid.size > 200) paid.clear(); paid.set(n, t = '$' + money.format(n)); } return t; };

// Mulberry32 seeded RNG so the city is the same every boot.
export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  return f;
}
export const R = rng(Date.now() & 0xffff); // gameplay randomness

// Uniform-grid spatial hash for dynamic objects (cars, peds).
export class SpatialHash {
  constructor(cell = 20) { this.cell = cell; this.map = new Map(); this.used = []; }
  key(x, z) { return ((Math.floor(x / this.cell) + 512) << 10) | (Math.floor(z / this.cell) + 512); }
  clear() { for (const b of this.used) b.length = 0; this.used.length = 0; } // the lists are kept and filled again next frame
  insert(obj, x, z) {
    const k = this.key(x, z);
    let b = this.map.get(k); if (!b) { b = []; this.map.set(k, b); }
    if (!b.length) this.used.push(b); b.push(obj);
  }
  query(x, z, r, out = []) {
    out.length = 0;
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const b = this.map.get(((i + 512) << 10) | (j + 512));
      if (b) for (const o of b) out.push(o);
    }
    return out;
  }
}

// Static AABB grid for buildings / walls.
export class StaticGrid {
  constructor(cell = 25) { this.cell = cell; this.map = new Map(); this.all = []; }
  add(box) { // box: {x0,z0,x1,z1,h,kind}
    this.all.push(box);
    const c = this.cell;
    for (let i = Math.floor(box.x0 / c); i <= Math.floor(box.x1 / c); i++)
      for (let j = Math.floor(box.z0 / c); j <= Math.floor(box.z1 / c); j++) {
        const k = ((i + 512) << 10) | (j + 512);
        let b = this.map.get(k); if (!b) { b = []; this.map.set(k, b); } b.push(box);
      }
  }
  remove(box) { const drop = (a) => { const i = a.indexOf(box); if (i >= 0) a.splice(i, 1); }; drop(this.all); const c = this.cell; for (let i = Math.floor(box.x0 / c); i <= Math.floor(box.x1 / c); i++) for (let j = Math.floor(box.z0 / c); j <= Math.floor(box.z1 / c); j++) { const b = this.map.get(((i + 512) << 10) | (j + 512)); if (b) drop(b); } }
  query(x, z, r, out = []) {
    out.length = 0; const c = this.cell; const seen = StaticGrid._seen; StaticGrid._stamp++;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const b = this.map.get(((i + 512) << 10) | (j + 512));
        if (b) for (const o of b) { if (o._s !== StaticGrid._stamp && !o.off) { o._s = StaticGrid._stamp; out.push(o); } }
      }
    return out;
  }
  // circle vs boxes: returns push-out vector and normal; mutates p {x,z}
  resolveCircle(p, r, maxH = 99, hits) {
    const boxes = this.query(p.x, p.z, r + 1, StaticGrid._tmp);
    let hit = false;
    for (const b of boxes) {
      if (b.y0 !== undefined && b.y0 > maxH) continue;
      if (this.wet && b.kind === 'water' && !(b.rail && b.h > maxH - 0.95)) continue; // the player may go in the river, and over a railing with a jump
      if (maxH < 90 && b.h < maxH - 0.95 && b.kind !== 'water') continue; // feet (maxH - 1) are above it
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        let nx, nz, pen;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
        else { // center inside box: push out along shortest axis
          const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bo = b.z1 - p.z; const m = Math.min(l, rr, t, bo);
          if (m === l) { nx = -1; nz = 0; } else if (m === rr) { nx = 1; nz = 0; } else if (m === t) { nx = 0; nz = -1; } else { nx = 0; nz = 1; }
          pen = m + r;
        }
        p.x += nx * pen; p.z += nz * pen; hit = true;
        if (hits) hits.push({ nx, nz, pen, box: b });
      }
    }
    return hit;
  }
  // segment test for line of sight (2D, ignores height unless given)
  segmentBlocked(ax, az, bx, bz, minH = 3) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); const steps = Math.ceil(len / (this.cell * 0.5));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = ax + dx * t, z = az + dz * t;
      const boxes = this.query(x, z, 0.1, StaticGrid._tmp2);
      for (const b of boxes) if ((b.h ?? 99) >= minH && !(b.y0 > 1.5) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  }
  // ray march returning distance to first box (for camera collision / AI feelers)
  raycast(ax, az, dx, dz, maxD, minH = 2.5) {
    const step = 1.0;
    for (let d = 0; d <= maxD; d += step) {
      const x = ax + dx * d, z = az + dz * d;
      const boxes = this.query(x, z, 0.1, StaticGrid._tmp2);
      for (const b of boxes) if ((b.h ?? 99) >= minH && !(b.y0 > 1.5) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return d;
    }
    return maxD;
  }
}
StaticGrid._stamp = 0; StaticGrid._seen = null; StaticGrid._tmp = []; StaticGrid._tmp2 = [];
