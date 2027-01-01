// The two rivers as plain numbers: where the water is, the bridges over it, docks, ladders and gaps in the railing.
// City building, collisions, the camera and boats all read this one file.
import { SCHUYLKILL, DELAWARE, BRIDGES_Z, BOUNDS, WATER_Y, SIDEWALK, roadHalf } from './map.js';

export const BED = -4.5, DECK = WATER_Y + 0.45; // river bed, and how high a floating dock rides
export const EAST = SCHUYLKILL.x1 - 2, WEST = SCHUYLKILL.x0 + 2, QUAY = DELAWARE.x0; // the wet face of each quay wall
export const OUT = 1080, END = 872; // boats and swimmers turn back here
export const SPANS = BRIDGES_Z.map((z) => ({ z, half: roadHalf('z', z) + SIDEWALK }));
export const PIERS = [25, 50, 75].map((d) => SCHUYLKILL.x0 + d);
export const ROW = { x0: EAST - 3, x1: EAST, z0: -860, z1: -653, y: -0.4 }; // the long wooden dock in front of the boathouses

// a gangway leads down from the quay to a floating dock lying along the bank. n: which way the water is, from land
export const RAMP = 8, WALK = 3.2, WIDE = 0.95;
const dock = (id, name, edge, n, z, half, boats) => {
  const a = edge + n * RAMP, b = a + n * WALK;
  return { id, name, edge, n, z, half, boats, x: a + n * WALK / 2, float: { x0: Math.min(a, b), x1: Math.max(a, b), z0: z - half, z1: z + half }, ramp: { x0: Math.min(edge, a), x1: Math.max(edge, a), z0: z - WIDE, z1: z + WIDE } };
};
// boats: [type, offset along the dock]
export const DOCKS = [
  dock('row', 'Boathouse Row dock', EAST, -1, -642, 7, [['kayak', -3.4], ['kayak', 3.4]]),
  dock('banks', 'Schuylkill Banks dock', EAST, -1, 150, 8, [['skiff', -4], ['kayak', 4]]),
  dock('ucity', 'University City dock', WEST, 1, -202, 7, [['skiff', 0]]),
  dock('landing', "Penn's Landing dock", QUAY, 1, -30, 10, [['speedboat', -5], ['skiff', 4.6]]),
  dock('fishtown', 'Fishtown dock', QUAY, 1, -602, 7, [['skiff', 0]]),
  dock('southwark', 'Washington Avenue dock', QUAY, 1, 698, 8, [['speedboat', -1]]),
];
// steel ladders up the quay walls, about a block apart. y: what they lead to
export const LADDERS = [];
for (const [edge, n] of [[EAST, -1], [WEST, 1], [QUAY, 1]]) for (let z = -842; z <= 860; z += 64) {
  if (edge !== QUAY && SPANS.some((s) => Math.abs(z - s.z) < 24) || DOCKS.some((d) => d.edge === edge && Math.abs(z - d.z) < 30)) continue;
  const row = edge === EAST && z > ROW.z0 && z < ROW.z1; if (row && z !== -842) continue;
  LADDERS.push({ x: row ? ROW.x0 : edge, z, n, y: row ? ROW.y : 0 });
}
LADDERS.push({ x: ROW.x0, z: -750, n: -1, y: ROW.y });
// the railing is open where a ladder or a gangway comes up
const gaps = new Set([...LADDERS.map((l) => (l.n < 0 ? 'e' : l.x === QUAY ? 'd' : 'w') + l.z), ...DOCKS.map((d) => (d.n < 0 ? 'e' : d.edge === QUAY ? 'd' : 'w') + d.z)]);
export const railOpen = (side, z) => gaps.has(side + z);

const inside = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
export const spanAt = (x, z) => { if (x > EAST || x < WEST) return null; for (const s of SPANS) if (Math.abs(z - s.z) < s.half) return s; return null; };
export const inRiver = (x) => x > QUAY || (x > WEST && x < EAST);
// height of what you can stand on out there: a dock, a gangway or the river bed. null on dry land and on the bridges
export function riverHeight(x, z) {
  if (!inRiver(x) || spanAt(x, z)) return null;
  if (inside(ROW, x, z)) return ROW.y;
  for (const d of DOCKS) { if (Math.abs(z - d.z) > d.half || (x - d.edge) * d.n > RAMP + WALK) continue; if (inside(d.float, x, z)) return DECK; if (inside(d.ramp, x, z)) return DECK * (x - d.edge) * d.n / RAMP; }
  return BED;
}
export const openWater = (x, z) => inRiver(x) && (riverHeight(x, z) ?? BED) === BED; // under a bridge counts

// everything solid. 'water' keeps people and cars on land; the player's own steps ignore it (see StaticGrid.wet).
// 'bank' boxes are what the water itself runs into, so they stop below the feet of anyone up on the quay.
export function riverColliders(colliders) {
  const holes = [ROW, ...DOCKS.flatMap((d) => [d.float, d.ramp])];
  const fill = (x0, x1, z0, z1) => { // the box minus the docks
    const H = holes.filter((h) => h.x1 > x0 && h.x0 < x1 && h.z1 > z0 && h.z0 < z1), cuts = [...new Set([z0, z1, ...H.flatMap((h) => [h.z0, h.z1])])].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) { const m = (cuts[i] + cuts[i + 1]) / 2; let x = x0; for (const h of H.filter((q) => m > q.z0 && m < q.z1).sort((a, b) => a.x0 - b.x0)) { if (h.x0 > x) put(x, h.x0, cuts[i], cuts[i + 1]); x = Math.max(x, h.x1); } if (x < x1) put(x, x1, cuts[i], cuts[i + 1]); }
  };
  const put = (x0, x1, z0, z1) => colliders.add({ x0, x1, z0, z1, h: 1.2, kind: 'water' }), bank = (x0, x1, z0, z1, h, y0) => colliders.add({ x0, x1, z0, z1, h, kind: 'bank', ...(y0 === undefined ? {} : { y0 }) });
  let z = BOUNDS.z0; for (const s of [...SPANS, { z: BOUNDS.z1, half: 0 }]) {
    fill(WEST, EAST, z, s.z - s.half);
    for (const [x0, x1, e] of [[SCHUYLKILL.x0, WEST, WEST], [EAST, SCHUYLKILL.x1, EAST]]) { // the top of each wall, open at the gangways
      let a = z; const list = [...DOCKS.filter((d) => d.edge === e).map((d) => d.z), ...(e === EAST ? LADDERS.filter((l) => l.x === ROW.x0).map((l) => l.z) : [])].filter((q) => q > z && q < s.z - s.half).sort((p, q) => p - q);
      for (const q of list) { put(x0, x1, a, q - WIDE); a = q + WIDE; } put(x0, x1, a, s.z - s.half);
    }
    z = s.z + s.half;
  }
  { let a = BOUNDS.z0; for (const d of DOCKS.filter((q) => q.edge === QUAY).sort((p, q) => p.z - q.z)) { put(QUAY - 0.8, QUAY, a, d.z - WIDE); a = d.z + WIDE; } put(QUAY - 0.8, QUAY, a, BOUNDS.z1); fill(QUAY, QUAY + 200, BOUNDS.z0, BOUNDS.z1); }
  bank(EAST, EAST + 2, BOUNDS.z0 - 20, BOUNDS.z1 + 20, 0); bank(WEST - 2, WEST, BOUNDS.z0 - 20, BOUNDS.z1 + 20, 0); bank(QUAY - 1.4, QUAY, BOUNDS.z0 - 20, BOUNDS.z1 + 20, 0);
  bank(ROW.x0, ROW.x1, ROW.z0, ROW.z1, ROW.y); for (const d of DOCKS) { bank(d.float.x0, d.float.x1, d.float.z0, d.float.z1, DECK); bank(d.ramp.x0, d.ramp.x1, d.ramp.z0, d.ramp.z1, DECK); }
  for (const s of SPANS) for (const x of PIERS) bank(x - 1.5, x + 1.5, s.z - s.half + 1, s.z + s.half - 1, -0.45);
  bank(QUAY + 20.5, QUAY + 29.5, 42, 118, 4); // the tall ship
  for (const x of [120, 520]) for (const s of [-1, 1]) bank(QUAY + x - 2, QUAY + x + 2, -300 + s * 10 - 2, -300 + s * 10 + 2, 40); // Ben Franklin Bridge towers
}
