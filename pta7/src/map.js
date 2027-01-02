// City layout: a compressed Center City Philadelphia grid with real landmarks.
// +x = east, -z = north. 1 unit = 1 meter.
import { rng, StaticGrid } from './util.js';

export const X_LINES = []; for (let x = -600; x <= 700; x += 100) X_LINES.push(x);   // N–S streets
export const Z_LINES = []; for (let z = -800; z <= 800; z += 100) Z_LINES.push(z);   // E–W streets
export const SIDEWALK = 5;
export const roadHalf = (axis, v) => (v === 0 ? 11 : 7); // Broad St and Market St are wide
export const laneOff = (v) => (v === 0 ? 5.5 : 3.5);

// Seger Park stands at its real size (122 x 56 m, src/seger.js), which is wider than one cell of the 100 m grid. So between
// Lombard St and South St, 10th St runs 46 m further east than it does in the rest of the city.
export const JOG = { from: 200, x: 246, z0: 400, z1: 500 };
const inJog = (z) => z > JOG.z0 + 7 && z < JOG.z1 - 7;
// the north-south street nearest to a point
export const xLineAt = (x, z) => { const l = Math.max(-600, Math.min(700, Math.round(x / 100) * 100)); return inJog(z) && x > 100 && x < 300 ? (x < 173 ? 100 : x < 273 ? JOG.x : 300) : l; };

// Landmarks that are bigger than one 76 m block stand on a lot made of several, and the streets in between stop at its edge.
// x0..z1 are the streets around the lot.
export const LOTS = [
  { type: 'cityhall', x0: -100, z0: -100, x1: 100, z1: 100 },
  { type: 'rittenhouse', x0: -400, z0: 200, x1: -200, z1: 400 },
  { type: 'reading', x0: 100, z0: -200, x1: 200, z1: 0 },
  { type: 'temple', x0: 100, z0: -800, x1: 400, z1: -600 },
  { type: 'liacouras', x0: -200, z0: -800, x1: 0, z1: -600 },
  { type: 'franklin', x0: -600, z0: -300, x1: -400, z1: -100 },
  { type: 'comcast', x0: -500, z0: -100, x1: -300, z1: 0 },
].map((l) => ({ ...l, cx: (l.x0 + l.x1) / 2, cz: (l.z0 + l.z1) / 2, ix0: l.x0 + roadHalf('x', l.x0), ix1: l.x1 - roadHalf('x', l.x1), iz0: l.z0 + roadHalf('z', l.z0), iz1: l.z1 - roadHalf('z', l.z1) }));
// the lot a point stands on (inside the curb), or the one a block belongs to
export const lotAt = (x, z) => LOTS.find((l) => x > l.ix0 && x < l.ix1 && z > l.iz0 && z < l.iz1);
// is there no street between two neighbouring corners?
export const closed = (ax, az, bx, bz) => !!lotAt((ax + bx) / 2, (az + bz) / 2);

export const SCHUYLKILL = { x0: -790, x1: -690 };
export const DELAWARE = { x0: 780, x1: 1400 };
export const BRIDGES_Z = [-400, 0, 400];
export const BOUNDS = { x0: -1000, x1: 1100, z0: -880, z1: 880 };
export const WATER_Y = -2.2;

// Street names (north–south numbered streets, east–west tree streets)
const XN = { '-600': '23rd St', '-500': '22nd St', '-400': '20th St', '-300': '18th St', '-200': '17th St', '-100': '15th St', '0': 'Broad St', '100': '11th St', '200': '10th St', '300': '8th St', '400': '6th St', '500': '4th St', '600': '2nd St', '700': 'Columbus Blvd' };
const ZN = { '-800': 'Cecil B Moore Ave', '-700': 'Girard Ave', '-600': 'Fairmount Ave', '-500': 'Spring Garden St', '-400': 'Callowhill St', '-300': 'Vine St', '-200': 'Race St', '-100': 'Arch St', '0': 'Market St', '100': 'Chestnut St', '200': 'Walnut St', '300': 'Spruce St', '400': 'Lombard St', '500': 'South St', '600': 'Christian St', '700': 'Washington Ave', '800': 'Passyunk Ave' };
export const streetName = (axis, v) => (axis === 'x' ? XN[v === JOG.x ? JOG.from : v] : ZN[v]) || '';

export function districtAt(x, z) {
  if (x < SCHUYLKILL.x0) return 'University City';
  if (x < -600) return z < -500 ? 'Boathouse Row' : 'Schuylkill Banks';
  if (x > 700) return "Penn's Landing";
  if (Math.abs(x + z) < 90 && x < -60 && x > -620) return 'Ben Franklin Parkway';
  if (x < -480 && z < -480) return 'Fairmount';
  if (x > 100 && x < 300 && z > -300 && z < -100) return 'Chinatown';
  if (Math.abs(x) <= 300 && Math.abs(z) <= 300) return x < 0 ? (z > 100 ? 'Rittenhouse' : 'Center City West') : 'Center City East';
  if (x > 300 && z <= 100 && z > -300) return x > 500 ? 'Old City' : 'Independence Mall';
  if (x > 300 && z > 100 && z < 450) return 'Society Hill';
  if (z >= 450 && z <= 550) return 'South Street';
  if (z > 550 && x > 200 && x < 500) return 'Italian Market';
  if (z > 550) return 'South Philly';
  if (x > 300 && z <= -300) return 'Northern Liberties';
  if (z <= -300 && x >= 0) return 'North Philly / Temple';
  return 'Spring Garden';
}

const ASPHALT = { mu: 1.0, kind: 'asphalt' }, GRASS = { mu: 0.62, kind: 'grass' };
let zones = null;
// ground type map painted by the city (2 m per cell): 1 and 10 are grass
export function setSurfaceZones(c, b) { zones = { d: c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, x0: b.x0, z0: b.z0 }; }
export function surfaceAt(x, z) { // friction multiplier and label (PRD 9.5)
  if (x > 500 && x < 700 && z < 100 && z > -300) return { mu: 0.8, kind: 'cobble' };
  if (zones) { const i = Math.floor((x - zones.x0) / 2), j = Math.floor((z - zones.z0) / 2), v = i >= 0 && j >= 0 && i < zones.w && j < zones.h ? zones.d[(j * zones.w + i) * 4] : 0; if (v === 1 || v === 10) return GRASS; }
  return ASPHALT;
}

// Sidewalk point in front of a block's north ('n') or south ('s') face
export const door = (cx, cz, side) => { const lz = side === 'n' ? cz - 50 : cz + 50; const off = roadHalf('z', lz) + SIDEWALK / 2; return { x: cx, z: side === 'n' ? lz + off : lz - off }; };

// Landmark / point-of-interest catalogue (blocks are addressed by their center)
export const POI = {
  cityHall: { x: 0, z: 0, name: 'City Hall' },
  lovePark: { x: -150, z: -150, name: 'LOVE Park' },
  logan: { x: -300, z: -300, name: 'Logan Circle' },
  artMuseum: { x: -560, z: -575, name: 'Art Museum' },
  steps: { x: -528, z: -543, name: 'Art Museum steps' },
  boathouse: { x: -650, z: -700, name: 'Boathouse Row' },
  indHall: { x: 450, z: 175, name: 'Independence Hall' },
  libertyMall: { x: 450, z: 0, name: 'Independence Mall' },
  magicGardens: { x: 175, z: 508, name: 'Magic Gardens' },
  segerPark: { x: 173, z: 440, name: 'Seger Park' },
  cheesesteak: { x: 318, z: 718, name: "Pops' Steaks" },
  rivalSteak: { x: 382, z: 718, name: 'Gino-ish Steaks' },
  readingTerminal: { x: 150, z: -45, name: 'Reading Terminal Market' },
  templeBell: { x: 226, z: -690, name: 'Temple Bell Tower' },
  richies: { x: 408, z: -745, name: "Richie's Cafe" },
  bfBridge: { x: 800, z: -300, name: 'Ben Franklin Bridge' },
  station30: { x: -890, z: 0, name: '30th Street Station' },
  rittenhouse: { x: -300, z: 300, name: 'Rittenhouse Square' },
  hospital: { x: 250, z: -150, name: 'Jefferson-ish Hospital', spawn: door(250, -150, 's') },
  precinct: { x: 350, z: -250, name: 'The Roundhouse (police)', spawn: door(350, -250, 's') },
  paint: { x: 550, z: -450, name: 'Fishtown Body & Paint', door: door(550, -450, 's') },
  clothes: { x: -250, z: 150, name: 'Walnut St Threads', door: door(-250, 150, 's') },
  guns: { x: 550, z: 650, name: 'Liberty Arms', door: door(550, 650, 'n') },
  safeDez: { x: 150, z: 650, name: "Dez's rowhouse", door: door(150, 650, 'n') },
  safeGina: { x: 550, z: -650, name: "Gina's loft", door: door(550, -650, 's') },
  chopShop: { x: 650, z: 750, name: "Pops' garage (Navy Yard road)", door: door(650, 750, 'n') },
  bank: { x: -150, z: 100, name: 'Keystone Savings Bank', door: door(-150, 150, 'n') },
  cornerStore: { x: 50, z: 550, name: 'Corner store', door: door(50, 550, 'n') },
  gas1: { x: -450, z: 350, name: 'Gas station', pump: { x: -450, z: 350 } },
  gas2: { x: 450, z: -550, name: 'Gas station', pump: { x: 450, z: -550 } },
  gas3: { x: -50, z: 750, name: 'Gas station', pump: { x: -50, z: 750 } },
};
export const ATMS = [ { x: -100 + 12, z: 8 }, { x: 300 - 12, z: 508 }, { x: 200 + 9, z: 708 }, { x: -300 + 9, z: -208 }, { x: 600 - 9, z: 108 }, { x: 100 - 9, z: -708 } ];

// Blocks with special content keyed "cx,cz"
export const SPECIAL = {
  '-50,-50': 'lovepark', '50,-50': 'plaza', '-50,50': 'plaza', '50,50': 'plaza',
  '-150,-150': 'parkway', '-250,-250': 'parkway', '-350,-350': 'logan', '-450,-450': 'parkway',
  '-550,-550': 'artmuseum', '-550,-650': 'museumback', '-550,-750': 'park', '-450,-550': 'park', '-550,-450': 'park',
  '450,-50': 'mall', '450,50': 'mall', '450,150': 'indhall', '-250,250': 'rittenhouse',
  '150,450': 'seger', '350,550': 'magicgardens', '350,750': 'cheesesteak', '150,-50': 'reading',
  '250,-750': 'temple', '-450,350': 'gas', '450,-550': 'gas', '-50,750': 'gas', '550,-450': 'paint',
  '650,750': 'chop', '-150,150': 'bank', '250,-150': 'hospital', '350,-250': 'precinct',
};

// what a block is now, where that is not what the city was first dealt as (see wasType)
const NOW = { '150,450': 'seger', '150,350': 'lombard', '250,350': 'lombard', '-150,-150': 'lovepark', '150,550': 'magicgardens', '350,550': 'southst', '-250,50': 'liberty1', '-150,50': 'liberty2', '-250,-50': 'comcast1', '50,-750': 'northbroad', '50,-650': 'northbroad', '450,-750': 'richies' };
export const blockType = (cx, cz) => lotAt(cx, cz)?.type || NOW[cx + ',' + cz] || firstType(cx, cz);
function firstType(cx, cz) {
  const s = SPECIAL[cx + ',' + cz]; if (s) return s;
  // Parkway diagonal: blocks adjacent to the diagonal get trimmed (handled as 'parkside')
  if (cx < 0 && cz < 0 && Math.abs(cx - cz) === 100 && cx > -560 && cz > -560) return 'parkside';
  if (Math.abs(cx) <= 300 && Math.abs(cz) <= 300) return cx < 0 && cz < 150 ? 'tower' : 'midrise';
  if (cx > 300 && cz < 150 && cz > -300) return 'oldcity';
  if (cx > 300 && cz >= 150 && cz < 450) return 'colonial';
  if (cz >= 450 && cz <= 550) return 'southst';
  if (cz > 550) return 'rowhouse';
  if (cx > 300 && cz <= -300) return 'warehouse';
  if (cz <= -300) return 'rowhouse';
  return 'midrise';
}

// Lot rectangle for a block (inner edge of sidewalks)
export function blockRect(cx, cz) {
  const l = lotAt(cx, cz); if (l) return { x0: l.ix0 + SIDEWALK, x1: l.ix1 - SIDEWALK, z0: l.iz0 + SIDEWALK, z1: l.iz1 - SIDEWALK };
  const rc = gridRect(cx, cz); if (cz === 450 && cx === 150) rc.x1 = JOG.x - 7 - SIDEWALK; if (cz === 450 && cx === 250) rc.x0 = JOG.x + 7 + SIDEWALK; return rc;
}
// The city deals out random numbers block by block. Blocks that were rebuilt later are first dealt as what they used to be,
// so that every other building, tree and door stays what it was. Returns that first type, or nothing for an unchanged block.
export const wasType = (cx, cz) => (lotAt(cx, cz) || NOW[cx + ',' + cz] || (cx === 250 && cz === 450) ? firstType(cx, cz) : null);
export function gridRect(cx, cz) {
  const xa = cx - 50, xb = cx + 50, za = cz - 50, zb = cz + 50;
  return {
    x0: xa + roadHalf('x', xa) + SIDEWALK, x1: xb - roadHalf('x', xb) - SIDEWALK,
    z0: za + roadHalf('z', za) + SIDEWALK, z1: zb - roadHalf('z', zb) - SIDEWALK,
  };
}

const cells = () => { const out = []; for (let i = 0; i < X_LINES.length - 1; i++) for (let j = 0; j < Z_LINES.length - 1; j++) out.push([X_LINES[i] + 50, Z_LINES[j] + 50]); return out; };
// the blocks as the city was first dealt: unchanged ones as they are, the others as ghosts
export const firstBlocks = () => cells().map(([cx, cz]) => { const was = wasType(cx, cz); return was ? { cx, cz, type: was, rect: gridRect(cx, cz), ghost: true } : { cx, cz, type: blockType(cx, cz), rect: blockRect(cx, cz) }; });
export function allBlocks() {
  const out = LOTS.map((l) => ({ cx: l.cx, cz: l.cz, type: l.type, rect: blockRect(l.cx, l.cz) }));
  for (let i = 0; i < X_LINES.length - 1; i++) for (let j = 0; j < Z_LINES.length - 1; j++) {
    const cx = X_LINES[i] + 50, cz = Z_LINES[j] + 50; if (lotAt(cx, cz)) continue;
    out.push({ cx, cz, type: blockType(cx, cz), rect: blockRect(cx, cz) });
  }
  return out;
}

// ---- Road graph for traffic AI and GPS ----
export function buildRoadGraph() {
  const nodes = new Map(); // key "x,z"
  const key = (x, z) => x + ',' + z;
  for (const x of X_LINES) for (const z of Z_LINES) {
    if (x === 0 && z === 0) continue; // City Hall sits on the Broad & Market intersection
    if (x === -600 && z === -600) continue; // Art Museum hill
    nodes.set(key(x, z), { x, z, edges: [], light: (x === 700 || Math.abs(z) === 800 || x === -600) ? null : { off: ((x + z) / 100) % 2 ? 0 : 7 } });
  }
  for (const z of [JOG.z0, JOG.z1]) nodes.set(key(JOG.x, z), { x: JOG.x, z, edges: [], light: null });
  const link = (a, b) => { if (a && b && !closed(a.x, a.z, b.x, b.z)) { a.edges.push(b); b.edges.push(a); } };
  for (const x of X_LINES) for (let j = 0; j < Z_LINES.length - 1; j++) { const w = x === JOG.from && Z_LINES[j] === JOG.z0 ? JOG.x : x; link(nodes.get(key(w, Z_LINES[j])), nodes.get(key(w, Z_LINES[j + 1]))); }
  for (const z of Z_LINES) for (let i = 0; i < X_LINES.length - 1; i++) { const a = nodes.get(key(X_LINES[i], z)), b = nodes.get(key(X_LINES[i + 1], z)), m = X_LINES[i] === JOG.from && nodes.get(key(JOG.x, z)); if (m) { link(a, m); link(m, b); } else link(a, b); }
  for (const [k, n] of nodes) if (!n.edges.length) nodes.delete(k); // corners inside a lot
  return { nodes, key, list: [...nodes.values()] };
}

export function nearestNode(graph, x, z) {
  const sx = Math.round(x / 100) * 100, sz = Math.round(z / 100) * 100;
  let n = graph.nodes.get(sx + ',' + sz);
  if (n) return n;
  let best = null, bd = 1e9;
  for (const m of graph.list) { const d = (m.x - x) ** 2 + (m.z - z) ** 2; if (d < bd) { bd = d; best = m; } }
  return best;
}

// A* over the road grid (used by GPS + police)
export function route(graph, ax, az, bx, bz) {
  const s = nearestNode(graph, ax, az), t = nearestNode(graph, bx, bz);
  if (!s || !t) return [];
  const open = [s], came = new Map(), g = new Map([[s, 0]]), f = new Map([[s, Math.hypot(s.x - t.x, s.z - t.z)]]);
  const closed = new Set();
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (f.get(open[i]) < f.get(open[bi])) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur === t) { const path = [cur]; let c = cur; while (came.has(c)) { c = came.get(c); path.unshift(c); } return path; }
    closed.add(cur);
    for (const n of cur.edges) {
      if (closed.has(n)) continue;
      const ng = g.get(cur) + Math.hypot(n.x - cur.x, n.z - cur.z);
      if (ng < (g.get(n) ?? 1e12)) { came.set(n, cur); g.set(n, ng); f.set(n, ng + Math.hypot(n.x - t.x, n.z - t.z)); if (!open.includes(n)) open.push(n); }
    }
  }
  return [];
}

export const isOnRoad = (x, z) => {
  if (lotAt(x, z)) return false;
  const lx = xLineAt(x, z); if (Math.abs(x - lx) < roadHalf('x', lx)) return z > -805 && z < 805;
  for (const lz of Z_LINES) if (Math.abs(z - lz) < roadHalf('z', lz)) return x > -605 && x < 705;
  return false;
};

export const colliders = new StaticGrid(25);
export const seededRng = rng(1776);
