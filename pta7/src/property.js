// Buying places: four homes and six businesses behind real street doors. A home gives you a bed, clothes, a safe and
// parking out front where cars are kept for good. A business earns by the in-game day into a till, and now and then
// something comes up there that only the owner can sort out.
import * as THREE from 'three';
import { POI, X_LINES, Z_LINES, roadHalf } from './map.js';
import { Vehicle, TYPES } from './vehicles.js';
import { heightAt } from './city.js';
import { POSES, UPPER_POSES } from './character.js';
import { G as Geo } from './kit.js';
import { fmtMoney, hyp, clamp, R, rng } from './util.js';

const RZ = 3000; // rooms are built around (0, 3000), see interiors.js
const TILL_DAYS = 3, MANAGER_DAYS = 5, MANAGER_CUT = 0.2; // what stops an idle owner getting rich
const near = (a, b, r) => hyp(a.x - b.x, a.z - b.z) < r;
const both = (d) => { const o = { ...d }; for (const k in d) o[k.replace('Left', 'Right')] = [-d[k][0], d[k][1], d[k][2]]; return o; };

// wiping a counter, and lifting a crate off the ground and handing it on
{
  const arm = (x, z) => ({ Spine: [0, 0.86, 0.5], Neck: [0, 0.92, 0.38], LeftArm: [0.3, -0.85, 0.42], LeftForeArm: [0, -0.4, 0.9], RightArm: [-0.2 + x * 0.5, -0.66, 0.7], RightForeArm: [0.1 + x, -0.25, 0.8 + z] });
  POSES.wipe = { dur: 1, upper: 1, frames: [[0.25, 0], [0, 0.2], [-0.35, 0], [0, -0.2], [0.25, 0]].map(([x, z], i) => ({ t: i / 4, d: arm(x, z) })) }; UPPER_POSES.add('wipe');
  const legs = both({ LeftUpLeg: [0.2, -0.75, 0.62], LeftLeg: [0.02, -0.8, -0.6] }), hold = both({ LeftArm: [0.18, -0.75, 0.62], LeftForeArm: [-0.12, 0, 1] });
  const down = { ...legs, ...both({ LeftArm: [0.14, -0.72, 0.68], LeftForeArm: [-0.08, -0.6, 0.8] }), Spine: [0, 0.72, 0.7], Neck: [0, 0.9, 0.4] };
  POSES.crate = { dur: 1.7, frames: [{ t: 0, d: {} }, { t: 0.4, hy: -0.34, d: down }, { t: 0.58, hy: -0.34, d: down }, { t: 0.95, d: { ...hold, Spine: [0, 0.99, 0.02] } }, { t: 1.25, d: { ...hold, Spine: [0, 0.99, 0.05] } }, { t: 1.45, d: { ...both({ LeftArm: [0.16, -0.4, 0.9], LeftForeArm: [-0.08, -0.15, 1] }), Spine: [0, 0.93, 0.35] } }, { t: 1.7, d: {} }] };
}

// ---------- what is for sale ----------
// x, z: roughly where; the nearest ordinary street door becomes the entrance
const HOMES = {
  rowhouse: { name: 'South Philly rowhouse', at: 'Christian St', price: 15000, cars: 1, x: -150, z: 611, gets: 'Bed, closet, safe and one parking spot out front.' },
  twin: { name: 'Fairmount twin', at: 'Fairmount Ave', price: 48000, cars: 2, x: -351, z: -611, gets: 'Bed, closet, safe, fireplace and two parking spots.' },
  loft: { name: 'Old City loft', at: '2nd St', price: 85000, cars: 1, x: 589, z: -50, gets: 'Exposed brick, bed, closet, safe and one parking spot.' },
  apartment: { name: 'Rittenhouse apartment', at: 'Walnut St', price: 250000, cars: 2, x: -264, z: 189, gets: 'Steps from the square. Bed, closet, safe and two parking spots.' },
};
const SHOPS = {
  ice: { name: "Marla's Water Ice", at: 'Washington Ave', price: 5000, day: 350, who: 'Marla', x: 242, z: 689, bg: '#2c6b6e', stock: 'syrup and cups', hello: ['Boss! Mango\'s movin\' like crazy.', 'Hey hon. You want a cherry or you here for the money?'] },
  laundry: { name: 'Owl Wash & Fold', at: 'Fairmount Ave', price: 14000, day: 700, who: 'Dot', x: 150, z: -611, bg: '#2f4a6b', stock: 'soap and hangers', hello: ['Boss. Some kid put sneakers in number four again.', 'Finals week. Every machine\'s goin\'.'] },
  grocery: { name: 'Ninth St Grocery', at: 'Christian St', price: 28000, day: 1200, who: 'Sal', x: 248, z: 611, bg: '#3f6b35', stock: 'rolls and lunch meat', hello: ['There he is, the landlord.', 'We\'re low on Amoroso-ish rolls, but we\'re good.'], helloF: 'There she is, the landlord.' },
  wash: { name: 'Suds Car Wash', at: 'Girard Ave', price: 60000, day: 2300, who: 'Tone', x: 450, z: -689, bg: '#1f4a7a', stock: 'wax and towels', hello: ['Yo boss! Salt season, line\'s around the block.', 'Boss. Don\'t look at bay two. It\'s handled.'] },
  bar: { name: "Dooley's Tap", at: 'South St', price: 95000, day: 3400, who: 'Kath', x: 541, z: 489, bg: '#3a2418', stock: 'kegs', hello: ['The usual? It\'s on you, you own the place.', 'Quiet night. Only two guys cried about the Birds.'] },
  crane: { name: 'Golden Crane', at: '10th St, Chinatown', price: 160000, day: 5200, who: 'Mei', x: 189, z: -150, bg: '#8c1f1f', stock: 'ducks and greens', hello: ['Boss. Your table is ready, as always.', 'Full house for dinner. You picked a good one.'] },
};
const UPGRADES = { staff: ['Hire another hand', 'Extra hand hired'], gear: ['New equipment', 'New equipment is in'], stock: ['Better stock', 'Better stock on the shelves'] };
const ALL = { ...HOMES, ...SHOPS };
const PICKUPS = [{ x: 690.5, z: 640, n: 'the produce terminal on Columbus Blvd' }, { x: 540, z: -390.5, n: 'the warehouse on Callowhill St' }, { x: 340, z: 590.5, n: 'the wholesaler by the Italian Market' }, { x: -590.5, z: 140, n: 'the loading dock on 23rd St' }];

let crateGeo = null, crateMat = null;
const crate = () => { crateGeo ||= new THREE.BoxGeometry(0.48, 0.34, 0.36); crateMat ||= new THREE.MeshStandardMaterial({ color: '#9a7448', roughness: 0.9 }); const m = new THREE.Mesh(crateGeo, crateMat); m.castShadow = true; return m; };
// a crate held in both hands (the grip is the right hand)
const heldCrate = () => { const g = new THREE.Group(), m = crate(); m.position.set(0.2, 0, 0.1); g.add(m); return g; };
let keysMesh = null;
const keys = () => { if (keysMesh) return keysMesh; const m = new THREE.MeshStandardMaterial({ color: '#c9b06a', metalness: 0.8, roughness: 0.35 }), g = keysMesh = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14), m); g.add(ring); for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.004), m); k.position.set(s * 0.012, -0.05, 0); k.rotation.z = s * 0.2; g.add(k); } return g; };

// parking against the curb in front of a door, on the side of the street traffic there drives on
function curb(d, n) {
  const ns = !!d.nz, v = ns ? d.z : d.x, L = (ns ? Z_LINES : X_LINES).reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a), s = Math.sign(v - L), off = L + s * (roadHalf(ns ? 'z' : 'x', L) - 1.3);
  const u = ns ? d.x : d.z, c = Math.floor(u / 100) * 100, h = ns ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : s > 0 ? Math.PI : 0;
  return [6.5, -6.5].slice(0, n).map((o) => { const a = clamp(u + o, c + 20, c + 80); return ns ? { x: a, z: off, h } : { x: off, z: a, h }; });
}

export class Property {
  constructor(G) {
    this.G = G; this.doors = {}; this.spots = {}; this.live = new Map(); this.slow = 0; this.goons = [];
    for (const id in HOMES) this.doors[id] = this.claim(id, HOMES[id], null, (r) => this.homeRoom(id, r));
    for (const id in SHOPS) this.doors[id] = this.claim(id, SHOPS[id], { bg: SHOPS[id].bg }, (r) => this.shopRoom(id, r));
    this.homes = { safeDez: { name: "Dez's rowhouse", cars: 1 }, safeGina: { name: "Gina's loft", cars: 1 }, ...HOMES };
    for (const id in this.homes) { const d = this.doors[id] || G.interiors.byId[id]; if (d) this.spots[id] = id === 'safeDez' ? [{ x: 158, z: 605.7, h: Math.PI / 2 }] : curb(d, this.homes[id].cars); }
    this.scenery();
    G.events.on('lifeEnd', () => this.close());
    // picking a time of day in the settings is not a day's trade
    document.addEventListener('change', (e) => { if (e.target?.id === 's-t') this.hour = undefined; });
  }
  claim(id, p, sign, build) { return this.G.interiors.claim('own_' + id, p.name, p.x, p.z, build, { r: 45, sign }); }
  get st() { const s = this.G.state.property ??= {}; s.own ??= {}; s.cars ??= {}; s.h ??= 0; s.stash ??= 0; s.earned ??= 0; return s; }
  owned(id) { return id === 'safeDez' || (id === 'safeGina' ? this.G.player.ginaUnlocked : !!this.st.own[id]); }
  get money() { return this.G.state.cash + this.G.state.bank; }
  pay(n) { const s = this.G.state, c = Math.min(s.cash, n); s.cash -= c; s.bank -= n - c; this.G.audio.cash(); }

  // ---------- signs and parking lines ----------
  scenery() {
    const G = this.G, c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#f1ede2'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#8c1f1f'; g.fillRect(8, 8, 240, 92); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = '700 62px "Saira Condensed", sans-serif'; g.fillText('For sale', 128, 57); g.fillStyle = '#22262c'; g.font = '600 32px "Saira Condensed", sans-serif'; g.fillText('215 555 0142', 128, 130);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), post = new THREE.MeshStandardMaterial({ color: '#d8d3c6', roughness: 0.8 }); this.boards = {};
    const add = (m) => { m.updateMatrixWorld(true); m.userData.still = true; m.visible = false; G.scene.add(m); return m; };
    for (const id in ALL) {
      const d = this.doors[id]; if (!d) continue; const a = Math.atan2(d.nx, d.nz), b = new THREE.BoxGeometry(0.96, 0.6, 0.05); b.rotateY(a); b.translate(d.wx + d.nx * 0.09 + d.nz * 1.25, heightAt(d.x, d.z) + 1.75, d.wz + d.nz * 0.09 - d.nx * 1.25);
      this.boards[id] = add(new THREE.Mesh(b, [post, post, post, post, mat, post]));
    }
    const line = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.lines = {};
    for (const id in this.spots) { // each home's bays are one small mesh
      const p = [], idx = []; for (const s of this.spots[id]) { const f = [Math.sin(s.h), Math.cos(s.h)], q = [f[1], -f[0]], y = heightAt(s.x, s.z) + 0.03; for (const [u, v, a, b] of [[2.9, 0, 0.06, 1.15], [-2.9, 0, 0.06, 1.15], [0, 1.15, 2.96, 0.06], [0, -1.15, 2.96, 0.06]]) { const n = p.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const U = u + i * a, V = v + j * b; p.push(s.x + f[0] * U + q[0] * V, y, s.z + f[1] * U + q[1] * V); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); } }
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.setIndex(idx); b.computeVertexNormals(); const m = new THREE.Mesh(b, line); line.side = THREE.DoubleSide; m.receiveShadow = true; this.lines[id] = add(m);
    }
  }

  // ---------- choices from a short list ----------
  // opts: [[label, fn], ...]; outside an event the last one is what E does
  ask(opts) { const P = this.G.player.pos; for (let i = 1; i < 10; i++) this.G.input.pressed.delete('Digit' + i); this.menu = { opts, x: P.x, z: P.z, room: this.G.interiors.room }; this.G.hud.dialog((this.G.interact.act ? opts : opts.slice(0, -1)).map((o) => o[0])); }
  close() { if (this.menu) { this.menu = null; this.G.hud.dialog(null); } }
  menuStep() {
    const m = this.menu, G = this.G, P = G.player; if (!m) return;
    if (P.dead || P.vehicle || m.room !== G.interiors.room || G.missions.active || hyp(P.pos.x - m.x, P.pos.z - m.z) > 2.6) { this.close(); m.gone?.(); return; }
    if (G.phone?.open) return;
    for (let i = 0; i < m.opts.length; i++) if (G.input.hit('Digit' + (i + 1))) { this.close(); G.input.pressed.delete('Digit' + (i + 1)); m.opts[i][1]?.(); return; }
  }

  // ---------- buying ----------
  onFoot() {
    const G = this.G, P = G.player, first = { first: true, always: true };
    if (this.deal) return [];
    if (this.menu) { const o = this.menu.opts[this.menu.opts.length - 1]; return [[o[0], () => { this.close(); o[1]?.(); }, first]]; }
    if (G.inside || G.missions.active || G.police.stars || G._fade) return [];
    const ev = this.st.ev;
    for (const id in ALL) {
      const d = this.doors[id]; if (!d || !near(P.pos, d, 1.6)) continue; const p = ALL[id];
      if (!this.owned(id)) return [[`${p.name}, for sale (${fmtMoney(p.price)})`, () => this.view(id), { first: true }], ['Look inside', () => G.interiors.enter(d), { first: true }]];
      if (ev?.id === id && ev.k !== 'shakedown') return [[ev.k === 'supply' ? 'Do the supply run' : 'Get ready for the inspector', () => this.startEvent(), { first: true }], ['Go inside', () => G.interiors.enter(d), { first: true }]];
      return [];
    }
    for (const [rec, v] of this.live) if (rec.wreck && v.dead && near(P.pos, v, 3.4)) { const cost = this.rebuildCost(v); return [[`Have the ${v.T.name} rebuilt (${fmtMoney(cost)})`, () => this.rebuild(rec, v, cost)], ['Scrap it', () => this.scrap(rec, v)]]; }
    return [];
  }
  gets(id) { const s = SHOPS[id]; return s ? `Takes in about ${fmtMoney(s.day)} a day.` : HOMES[id].gets; }
  view(id) {
    const G = this.G, p = ALL[id]; G.player.act('lookout', 1.6);
    G.hud.subtitle(`<b>${p.name}, ${p.at}:</b> ${this.gets(id)} You have ${fmtMoney(this.money)}.`, 9);
    this.ask([[`Buy it for ${fmtMoney(p.price)}`, () => this.buy(id)], ['Not now', () => G.hud.subtitle('', 0)]]);
  }
  buy(id) {
    const G = this.G, p = ALL[id], P = G.player; if (this.owned(id) || this.deal || G._fade) return;
    if (this.money < p.price) { P.act('shrug', 1.4); G.hud.subtitle('', 0); return G.toast(`You need <b>${fmtMoney(p.price - this.money)}</b> more. Cash and bank both count.`); }
    this.pay(p.price); const st = this.st; st.own[id] = SHOPS[id] ? { till: 0, seen: st.h } : { on: 1 }; st.next ??= st.h + 10; G.hud.subtitle('', 0);
    // the agent meets you at the door and hands over the keys
    this.deal = { id, t: 0, step: 0, ped: null, who: P.active };
    G.fade(() => {
      const d = this.doors[id], D = this.deal; if (!D || P.dead) return; const tx = d.nz, tz = -d.nx, put = (s) => { const q = { x: d.x + tx * s + d.nx * 0.55, z: d.z + tz * s + d.nz * 0.55 }; G.colliders.resolveCircle(q, 0.4, heightAt(q.x, q.z) + 1); return q; }, a = put(0.5), b = put(-0.5), h = Math.atan2(b.x - a.x, b.z - a.z);
      const o = D.ped = G.peds.spawn({ ...G.peds.makeLook('civ'), cast: 'suit', tintShirt: null, tintPants: null }, a.x, a.z, { role: 'civ', state: 'script', h }); o.keep = true; o.scriptAnim = 'talk'; o.char.hold(keys());
      P.setWeapon('fists'); P.ped.setPos(b.x, b.z, h + Math.PI); if (P.vel) P.vel.x = P.vel.z = 0; G.camRig.yaw = Math.atan2(d.nx, d.nz) + 0.35; G.camRig.eye = undefined;
    });
  }
  dealStep(dt) {
    const D = this.deal, G = this.G, P = G.player, o = D.ped; if (P.dead || P.active !== D.who) return this.dealEnd(); if (!o) { if (!G._fade && (D.t += dt) > 1) this.dealEnd(); return; } D.t += dt;
    if (D.step === 0) { D.step = 1; o.char.say(1.6); G.hud.subtitle(`<b>Agent:</b> ${SHOPS[D.id] ? 'Signed and filed. Try not to burn it down.' : 'Congratulations. Trash day is Tuesday, don\'t test the neighbors.'}`, 3.2); P.act('listen', 1.5, { lock: true }); }
    else if (D.step === 1 && D.t > 1.5) { D.step = 2; o.scriptAnim = 'give'; o.char.anim = ''; P.act('give', 0.9, { lock: true }); }
    else if (D.step === 2 && D.t > 2.1) { D.step = 3; o.char.hold(null); this.slow = 0; G.audio.missionPassed(); G.big('Sold', ALL[D.id].name, 3.2); }
    else if (D.step === 3 && D.t > 2.7) { D.step = 4; o.scriptAnim = 'idle'; P.act('fistpump', 1); G.toast(SHOPS[D.id] ? 'Collect the takings in person, or put in a manager. Your phone has a <b>Property</b> app now.' : `Sleep, change and stash cash here. Cars parked in ${HOMES[D.id].cars > 1 ? 'the marked spots' : 'the marked spot'} stay yours.`, 8); }
    else if (D.step === 4 && D.t > 3.8) { this.dealEnd(); G.save(true); }
  }
  dealEnd() { const o = this.deal?.ped; this.deal = null; if (o && !o.removed) { o.char.hold(null); o.keep = false; if (o.state === 'script') o.state = 'walk'; } }

  // ---------- time and money ----------
  // takings a day right now
  rate(id) { const b = this.st.own[id], h = this.st.h; if (h < (b.shut || 0)) return 0; return SHOPS[id].day * (1 + 0.25 * ((b.staff || 0) + (b.gear || 0) + (b.stock || 0))) * (h < (b.until || 0) ? b.k : 1); }
  clock() {
    const G = this.G, st = this.st, now = G.env.hour; let dh = this.hour === undefined ? 0 : now - this.hour; this.hour = now; if (dh < -0.001) dh += 24; if (dh <= 0) return; // sleeping past midnight wraps
    const day = Math.floor(st.h / 24); let banked = 0;
    const cut = Math.floor((st.h + dh) / 24) > day; st.h += dh; if (st.ev && G.missions.active) st.ev.until += dh;
    for (const id in SHOPS) {
      const b = st.own[id]; if (!b) continue; b.till = Math.max(b.till, Math.min(SHOPS[id].day * TILL_DAYS * (1 + 0.25 * ((b.staff || 0) + (b.gear || 0) + (b.stock || 0))), b.till + this.rate(id) * dh / 24));
      if (cut && b.boss && st.h - b.seen < MANAGER_DAYS * 24) banked += this.bank(id);
    }
    if (banked > 0) G.toast(`Your managers banked <b>${fmtMoney(banked)}</b>.`);
  }
  bank(id) { const b = this.st.own[id], n = Math.floor(b.till * (1 - MANAGER_CUT)); b.till = 0; this.G.state.bank += n; this.st.earned += n; return n; }
  // at the register: what the owner can do
  office(id) {
    const G = this.G, b = this.st.own[id]; if (!b || G.interact.act) return []; const n = Math.floor(b.till), o = [];
    if (n > 0) o.push([`Collect ${fmtMoney(n)}`, () => { b.till = 0; G.state.cash += n; this.st.earned += n; G.player.act('give', 0.9); G.audio.cash(); G.toast(`Collected <b>${fmtMoney(n)}</b>.`); }]);
    o.push(['Run the place', () => this.manage(id)]); return o;
  }
  manage(id) {
    const G = this.G, P = G.player, b = this.st.own[id], cost = Math.round(SHOPS[id].price * 0.25 / 100) * 100, o = [];
    for (const k in UPGRADES) if (!b[k]) o.push([`${UPGRADES[k][0]}, ${fmtMoney(cost)} (+25% a day)`, () => { if (this.money < cost) { P.act('shrug', 1.4); return G.toast(`That costs <b>${fmtMoney(cost)}</b>. You're short.`); } this.pay(cost); b[k] = 1; P.act('give', 0.9); G.toast(`${UPGRADES[k][1]}. ${SHOPS[id].name} now makes about <b>${fmtMoney(this.rate(id))}</b> a day.`); if (k === 'staff') this.helper(id, G.interiors.room); }]);
    o.push([b.boss ? 'Let the manager go' : `Put ${SHOPS[id].who} in charge (keeps 20%, banks the rest daily)`, () => { b.boss = b.boss ? 0 : 1; b.seen = this.st.h; P.act(b.boss ? 'agree' : 'talk', 1.6); this.line(id, b.boss ? 'You got it, boss. Stop by every few days so I know you\'re alive.' : 'Fine by me. You count it, then.'); }]);
    o.push(['Done', null]); G.hud.subtitle(`<b>${SHOPS[id].name}:</b> about ${fmtMoney(this.rate(id))} a day. The till holds three days.`, 7); this.ask(o);
  }
  staffOf(room = this.G.interiors.room) { return room?.peds.find((p) => p.staff && !p.dead); }
  line(id, text, sec = 3.2) { this.G.hud.subtitle(`<b>${SHOPS[id].who}:</b> ${text}`, sec); const p = this.staffOf(); if (p) { p.char.say(sec - 0.6); p.sayT = sec - 0.8; } }

  // ---------- cars ----------
  // first frame after a load: every kept car is waiting at its home
  garage() {
    const G = this.G, st = this.st, own = G.vehicles.find((v) => v.owned && hyp(v.x - 158, v.z - 605.7) < 4 && v.type === 'sedan'); this.ready = true;
    if (st.cars.safeDez) { if (own && own !== G.player.vehicle) G.removeVehicle(own); } // the record says what became of the sedan
    else { st.cars.safeDez = []; if (own) { const r = this.record(own, 0); st.cars.safeDez.push(r); this.live.set(r, own); } }
  }
  record(v, slot) { return { type: v.type, color: v.color, mods: v.mods || null, modId: v.modId, // mods: what the car shop put on it
     hp: +(v.health / v.maxHealth).toFixed(3), fuel: +(v.fuel / v.fuelMax).toFixed(2), slot }; }
  homeOf(v) { for (const id in this.st.cars) for (const r of this.st.cars[id]) if (this.live.get(r) === v) return [id, r]; return null; }
  build(rec, s) {
    const v = new Vehicle(rec.type, rec.color); v.place(s.x, s.z, s.h); v.owned = v.keep = true; v.locked = v.alarm = false; v.fuel = v.fuelMax * rec.fuel; this.G.addVehicle(v); this.live.set(rec, v); if (rec.mods) { this.G.features.carshop?.fit(v, rec.mods); v.modId = rec.modId; }
    if (rec.wreck) { v.health = 0; v.dead = true; v.mode = 'wreck'; v.char(); } else v.health = v.maxHealth * rec.hp;
    const f = rec.wreck ? 0.2 : rec.hp, r = rng((rec.slot + 3) * 97 + Math.round(f * 50)); if (f < 0.92 && !v.T.bike && !v.T.boat) for (let i = 0, n = Math.ceil((1 - f) * 7); i < n; i++) v.dent((r() < 0.5 ? -1 : 1) * v.T.W / 2 * r.range(0.6, 1), (r() < 0.5 ? -1 : 1) * v.T.L / 2 * r.range(0.75, 1), 0.1 + (1 - f) * 0.22);
    return v;
  }
  cars() {
    const G = this.G, P = G.player, st = this.st, at = G.wpos();
    for (const id in st.cars) for (const rec of [...st.cars[id]]) {
      const s = this.spots[id]?.[rec.slot]; if (!s || !TYPES[rec.type]) continue; const v = this.live.get(rec), d = hyp(s.x - at.x, s.z - at.z);
      if (v) {
        if (v.owned === false) { this.live.delete(rec); st.cars[id].splice(st.cars[id].indexOf(rec), 1); continue; } // given away on a job
        const here = G.vehicles.includes(v); if (here || v.dead) { rec.color = v.color; rec.mods = v.mods || null; rec.modId = v.modId; rec.fuel = +clamp(v.fuel / v.fuelMax, 0, 1).toFixed(2); rec.hp = +clamp(v.health / v.maxHealth, 0, 1).toFixed(3); rec.wreck = v.dead || v.sunk || v.health <= 0 ? 1 : 0; }
        if (!here) { this.live.delete(rec); continue; } if (v === P.vehicle) continue; const home = near(v, s, 5), far = hyp(v.x - at.x, v.z - at.z);
        if (home ? far > 320 && v.id !== P.lastCarId : rec.wreck && far > 120 && !G.inView(v.x, v.y + 1, v.z, 4)) { this.live.delete(rec); G.removeVehicle(v); } // a wreck gets towed home
        continue;
      }
      if (d > 280 || this.booted && !G.inside && G.inView(s.x, 1, s.z, 4) && d < 160) continue;
      const by = G.vehicles.find((o) => hyp(o.x - s.x, o.z - s.z) < o.T.L / 2 + 2.6); if (by) { if (this.stray(by)) G.removeVehicle(by); else continue; } if (hyp(at.x - s.x, at.z - s.z) < 3 && !G.inside) continue;
      this.build(rec, s);
    }
    // nobody else parks in a bay you own
    for (const id in this.spots) if (this.owned(id)) for (const s of this.spots[id]) if (Math.abs(s.x - at.x) < 240 && Math.abs(s.z - at.z) < 240) for (const v of G.vehicles) if (hyp(v.x - s.x, v.z - s.z) < 4 && this.stray(v)) { G.removeVehicle(v); break; }
    this.booted = true;
  }
  stray(v) { const G = this.G; return v.mode === 'parked' && !v.keep && !v.owned && !v.missionCar && v !== G.player.vehicle && v !== G.player.enterTarget && (!this.booted || !G.inView(v.x, 1, v.z, 4)); }
  bay(v) { for (const id in this.spots) if (this.owned(id)) for (const s of this.spots[id]) if (near(v, s, 5)) return id; return null; }
  inCar(v) {
    if (v.speed > 1.5 || v.T.bus || v.T.boat || v.missionCar || v.dead || v.fireT > 0 || this.G._fade || this.G.police.stars) return []; const id = this.bay(v); if (!id) return [];
    if (v.police) { this.G.hud.prompt('Not a cop car. Not out front.'); return []; } const L = this.st.cars[id] ||= [], mine = this.homeOf(v);
    if (mine?.[0] === id) { const s = this.spots[id][mine[1].slot]; return near(v, s, 0.6) ? [] : [['Park it', () => this.park(v, id, mine[1].slot)]]; }
    const free = this.spots[id].findIndex((s, i) => !L.some((r) => r.slot === i)); if (free >= 0) return [[`Keep this car at ${this.homes[id].name}`, () => this.park(v, id, free)]];
    let k = 0, bd = 1e9; this.spots[id].forEach((s, i) => { const d = hyp(v.x - s.x, v.z - s.z); if (d < bd) { bd = d; k = i; } }); const old = L.find((r) => r.slot === k);
    return [[`Keep this one and let the ${this.carName(old)} go`, () => this.park(v, id, k, old)]];
  }
  carName(rec) { return this.live.get(rec)?.T.name || TYPES[rec.type]?.name || 'old one'; }
  park(v, id, slot, old) {
    const G = this.G, P = G.player; G.fade(() => {
      if (P.vehicle !== v || P.dead) return; const s = this.spots[id][slot], L = this.st.cars[id];
      if (old) { const o = this.live.get(old); L.splice(L.indexOf(old), 1); this.live.delete(old); if (o && G.vehicles.includes(o)) { o.owned = o.keep = false; G.features.carshop?.forget(o); if (near(o, s, 7)) G.removeVehicle(o); else G.traffic.adopt(o); } }
      for (const o of [...G.vehicles]) if (o !== v && hyp(o.x - s.x, o.z - s.z) < 4 && !o.owned && !o.missionCar && o.mode === 'parked') G.removeVehicle(o);
      const was = this.homeOf(v); let rec = was?.[1]; if (was && was[0] !== id) { this.st.cars[was[0]].splice(this.st.cars[was[0]].indexOf(rec), 1); this.live.delete(rec); rec = null; }
      if (!rec) { rec = this.record(v, slot); L.push(rec); this.live.set(rec, v); }
      v.place(s.x, s.z, s.h); v.steer = 0; v.owned = v.keep = true; v.locked = v.alarm = false; P.exit(true); G.camRig.eye = undefined; G.toast(`Parked. The <b>${v.T.name}</b> will be here when you come back.`); G.save(true);
    });
  }
  rebuildCost(v) { return Math.round((v.T.P / 1000 * 6 + 200) / 50) * 50; }
  rebuild(rec, v, cost) {
    const G = this.G, P = G.player; if (this.money < cost) { P.act('shrug', 1.4); return G.toast(`That costs <b>${fmtMoney(cost)}</b>. You're short.`); }
    this.pay(cost); P.act('phone', 2.2, { hit: 1.7, onHit: () => G.fade(() => { if (!G.vehicles.includes(v)) return; this.live.delete(rec); G.removeVehicle(v); rec.wreck = 0; rec.hp = 1; rec.fuel = 1; this.build(rec, this.spots[this.whose(rec)][rec.slot]); G.env.setHour(G.env.hour + 3); G.toast('Three hours and a lot of filler later, she runs.'); }) }); G.hud.subtitle('<b>Mechanic:</b> That thing? Yeah, I seen worse. Give me three hours.', 3);
  }
  whose(rec) { return Object.keys(this.st.cars).find((id) => this.st.cars[id].includes(rec)); }
  scrap(rec, v) { const G = this.G; G.player.act('phone', 2, { hit: 1.6, onHit: () => G.fade(() => { const L = this.st.cars[this.whose(rec)]; L?.splice(L.indexOf(rec), 1); this.live.delete(rec); G.features.carshop?.forget(v); if (G.vehicles.includes(v)) G.removeVehicle(v); G.state.cash += 150; G.audio.cash(); G.toast('The scrap man left you <b>$150</b>.'); }) }); }

  // ---------- things that come up ----------
  events() {
    const G = this.G, st = this.st, ev = st.ev, P = G.player, act = G.interact.act; if (G.missions.active || P.dead) return;
    if (!ev) {
      if (st.next === undefined || st.h < st.next || act || G.police.stars || G.inside || this.deal || P.inCombat) return; const L = Object.keys(SHOPS).filter((id) => st.own[id]); if (!L.length) return;
      const id = R.pick(L), k = R.pick(['shakedown', 'supply', 'inspector'].filter((q) => q !== st.last)); this.raise(k, id); return;
    }
    if (st.h > ev.until && !act) { this.settle(false, { shakedown: 'Nobody showed up, so they cleaned out the till', supply: 'The shelves ran low. Slow day tomorrow', inspector: 'The inspector found the place a mess' }[ev.k]); return; }
    if (ev.k === 'shakedown') this.crew(ev);
  }
  raise(k, id) {
    const G = this.G, st = this.st, s = SHOPS[id]; st.last = k; st.ev = { k, id, until: st.h + 9 };
    const say = { shakedown: 'Boss, two guys are out front sayin\' we owe them. Can you come down here?', supply: `Boss, we're out of ${s.stock} and the truck didn't show. Can you make a run?`, inspector: 'Boss, heads up. Health inspector\'s on the block. Come help me clean this place.' }[k];
    if (!G.player.vehicle && !G.player.gesture && !(G.player.ped.speed > 0.5)) G.player.act('phone', 3); G.audio.beep(880, 0.12, 0.08, 'sine'); G.audio.beep(1100, 0.12, 0.08, 'sine', 0.16); G.hud.subtitle(`<b>${s.who}:</b> ${say}`, 5); G.toast(`Trouble at <b>${s.name}</b>. It's on your map and in the Property app.`, 7);
  }
  // the event is over, one way or the other
  settle(ok, why) {
    const G = this.G, st = this.st, ev = st.ev; if (!ev) return; const b = st.own[ev.id], s = SHOPS[ev.id]; st.ev = null; st.next = st.h + R.range(14, 24);
    if (ok) { if (ev.k !== 'shakedown') { b.k = ev.k === 'supply' ? 1.5 : 1.25; b.until = st.h + 48; } }
    else if (ev.k === 'shakedown') b.till = 0; else if (ev.k === 'supply') { b.k = 0.5; b.until = st.h + 24; } else { b.shut = st.h + 12; }
    if (why) G.toast(`<b>${s.name}:</b> ${why}.`, 6); for (const p of this.goons) this.release(p); this.goons = [];
  }
  release(p) { if (!p || p.removed) return; p.keep = false; if (p.state === 'script') p.state = 'walk'; }
  // two men waiting outside the door
  crew(ev) {
    const G = this.G, d = this.doors[ev.id], P = G.player, at = G.wpos(), dd = hyp(d.x - at.x, d.z - at.z); this.goons = this.goons.filter((p) => !p.removed);
    if (dd > 170 && this.goons.length) { for (const p of this.goons) G.peds.remove(p); this.goons = []; return; }
    if (!this.goons.length) { if (dd > 120 || G.inside && G.inside.id === d.id || dd < 60 && G.inView(d.x, 1, d.z, 3) && !G.inside) return; for (const s of [-1, 1]) { const q = { x: d.x + d.nz * s * 1.3 + d.nx * 1.1, z: d.z - d.nx * s * 1.3 + d.nz * 1.1 }; G.colliders.resolveCircle(q, 0.4, heightAt(q.x, q.z) + 1); const p = G.peds.spawn({ ...G.peds.makeLook('civ'), female: false, tough: true, tintShirt: s > 0 ? '#1f2124' : '#4a1f1f', tintPants: '#26272b' }, q.x, q.z, { role: 'gang', state: 'script', health: 90, h: Math.atan2(d.nx, d.nz) - s * 0.5 }); p.keep = true; p.scriptAnim = s > 0 ? 'idle' : 'phone'; this.goons.push(p); } return; }
    if (G.interact.act || G.inside || G._fade || this.menu) return; const hit = this.goons.some((p) => p.dead || p.state !== 'script' || p.health < 90);
    if (hit) return void (G.interact.begin(this.shakedown(ev, true))); if (!P.vehicle && !G.police.stars && this.goons.some((p) => near(p.pos, P.pos, 3.2))) G.interact.begin(this.shakedown(ev, false));
  }
  shakedown(ev, fighting) {
    const G = this.G, P = G.player, me = this, price = Math.max(100, Math.round(SHOPS[ev.id].day * 0.6 / 50) * 50), crew = this.goons; let t = 0, stage = 'talk', done = false;
    const fight = () => { stage = 'fight'; me.close(); G.hud.objective('Run them <b>off the block</b>.'); for (const p of crew) if (!p.dead && p.state === 'script') { p.char.hold(null); p.state = 'fight'; p.target = P.ped; } G.peds.alarm(P.pos.x, P.pos.z, 14, 0); };
    const over = (ok, why) => { done = true; me.settle(ok, why); G.interact.endAct(); };
    return { kind: 'property', update: (dt) => {
      if (stage === 'talk' && !fighting && t === 0) { P.setWeapon('fists'); P.act('listen', 2, { lock: 1 }); crew[0].scriptAnim = 'talk'; crew[0].char.say(3); G.hud.subtitle(`<b>Guy out front:</b> Nice place. Be a shame. ${fmtMoney(price)} and it stays nice.`, 6);
        const no = ['Get off my block', () => { P.act('point', 1.1, { lock: true }); G.hud.subtitle('<b>Guy out front:</b> Wrong answer.', 2); fight(); }];
        me.ask([...(me.money >= price ? [[`Pay them ${fmtMoney(price)}`, () => { me.pay(price); P.act('give', 0.9); crew[0].scriptAnim = 'give'; stage = 'paid'; t = 0; G.hud.subtitle('<b>Guy out front:</b> Pleasure. See you around.', 3); }]] : []), no]); me.menu.gone = fight; } // walking off is an answer too
      t += dt || 1e-4; if (fighting && stage === 'talk') fight();
      for (const p of crew) if (!p.dead && !p.removed && p.state !== 'flee') p.h += Math.atan2(Math.sin(Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z) - p.h), Math.cos(Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z) - p.h)) * Math.min(1, dt * 5);
      if (stage === 'talk' && crew.some((p) => p.dead || p.health < 90)) fight();
      if (stage === 'paid' && t > 1.4) return over(true, 'they took the money and left');
      if (stage !== 'fight') return;
      for (const p of crew) if (!p.dead && !p.ran && p.health < 38 && !(p.down > 0)) { p.ran = true; p.flee(P.pos); p.t = 20; }
      if (crew.every((p) => p.dead || p.ran || p.removed)) { P.act('fistpump', 1); G.state.rep.city = (G.state.rep.city || 0) + 3; return over(true, 'they won\'t be back soon'); }
      if (hyp(P.pos.x - me.doors[ev.id].x, P.pos.z - me.doors[ev.id].z) > 80) over(false, 'you left, so they cleaned out the till');
    }, end: () => { me.close(); if (!done) me.settle(false, 'they cleaned out the till'); } };
  }
  startEvent() { const ev = this.st.ev; if (!ev) return; this.G.interact.begin(ev.k === 'supply' ? this.supply(ev) : this.inspector(ev)); }
  // the player goes somewhere on the map
  mark(p) { this.G.missions.marker = p && { x: p.x, z: p.z }; this.G.gps.set(this.G.missions.marker); }
  supply(ev) {
    const G = this.G, P = G.player, me = this, d = this.doors[ev.id], s = SHOPS[ev.id], from = R.pick(PICKUPS.filter((p) => { const q = hyp(p.x - d.x, p.z - d.z); return q > 180; })), site = { x: from.x, z: from.z }; let left = 3, inCar = 0, car = null, hp = 0, stage = 'go', done = false, t = 200 + hyp(site.x - d.x, site.z - d.z) * 0.22, busy = 0;
    G.colliders.resolveCircle(site, 0.6, heightAt(site.x, site.z) + 1); const pile = [[0, 0], [0.55, 0], [0.27, 0.34]].map(([a, y]) => { const m = crate(); m.position.set(site.x + a, heightAt(site.x, site.z) + 0.17 + y, site.z); G.scene.add(m); return m; });
    const man = G.peds.spawn({ ...G.peds.makeLook('civ'), female: false, cast: 'worker', tintShirt: null, tintPants: null }, site.x - 1.2, site.z, { role: 'civ', state: 'script', h: 0 }); man.keep = true; man.scriptAnim = 'phone'; this.mark(site);
    const over = (ok, why) => { done = true; me.settle(ok, why); G.interact.endAct(); };
    G.hud.objective(`Drive to <b>${from.n}</b>.`); G.hud.subtitle(`<b>${s.who}:</b> Three crates, already paid for. Bring somethin' with a trunk.`, 4);
    return { kind: 'property', update: (dt) => {
      t -= dt; G.hud.timer(t); if (t <= 0) return over(false, 'too slow, they ran out');
      if (busy > 0) { busy -= dt; return; }
      if (stage === 'go') {
        if (man.dead) return over(false, 'the supplier won\'t be selling to you');
        if (near(P.pos, site, 14)) { if (P.vehicle) { const v = P.vehicle; if (v.T.bike || v.T.boat) return void G.hud.prompt('You need something with a trunk'); if (v.speed < 1) G.hud.prompt('Get out and load up'); car = v; } else if (car && !car.dead && near(car, site, 16)) { stage = 'load'; man.scriptAnim = 'wave'; man.char.say(1.5); G.hud.subtitle('<b>Supplier:</b> Take \'em, they\'re yours. Lift with your legs.', 2.5); G.hud.objective('Load the <b>crates</b>.'); } else G.hud.objective('You need a <b>car</b> to carry this.'); }
      } else if (stage === 'load') {
        if (car.dead || !G.vehicles.includes(car)) return over(false, 'the car is gone and so is the stock'); if (man.scriptAnim === 'wave') man.scriptAnim = 'idle';
        if (near(P.pos, site, 2.3) && !P.vehicle) { G.hud.prompt(`<kbd>E</kbd>Load a crate (${left} left)`); if (G.input.hit('KeyE')) { G.input.pressed.delete('KeyE'); P.setWeapon('fists'); busy = 1.75; const m = pile[--left]; P.act('crate', 1.7, { lock: true, hit: 0.55, onHit: () => { G.scene.remove(m); const c = heldCrate(); P.ped.char.hold(c); P.gesture && (P.gesture.prop = c); }, done: () => { if (done) return; G.audio.thud?.(P.pos.x, P.pos.z, 0.5); inCar++; if (inCar === 3) { stage = 'back'; hp = car.health; me.mark(d); G.hud.objective(`Drive it back to <b>${s.name}</b>. Easy on the bumps.`); } } }); } }
        else if (!P.vehicle) G.hud.prompt('Go to the crates');
      } else {
        if (car.dead || !G.vehicles.includes(car)) return over(false, 'the stock went up with the car');
        if (P.vehicle !== car && !near(car, d, 26)) { G.hud.objective('Get back in the <b>car</b> with the crates.'); me.mark(car); stage = 'lost'; return; }
        if (stage === 'lost') { if (P.vehicle === car) { stage = 'back'; me.mark(d); G.hud.objective(`Drive it back to <b>${s.name}</b>.`); } return; }
        if (near(car, d, 26) && !P.vehicle && near(P.pos, d, 2)) { G.hud.prompt('<kbd>E</kbd>Carry the crates in'); if (G.input.hit('KeyE')) { G.input.pressed.delete('KeyE'); busy = 1.75; const c = heldCrate(); P.act('crate', 1.7, { lock: true, prop: c, done: () => { if (done || P.dead) return; const k = clamp(car.health / Math.max(1, hp), 0.2, 1), pay = Math.round(s.day * 0.35 * k / 10) * 10; G.state.cash += pay; G.audio.cash(); G.big('Stocked up', `+${fmtMoney(pay)}`, 3); over(true, k > 0.9 ? 'every crate in one piece. Sales are up for two days' : 'some of it got smashed, but sales are up for two days'); } }); } }
        else if (near(car, d, 26) && P.vehicle === car && car.speed < 1) G.hud.prompt('Get out and carry the crates in');
      }
    }, end: () => { for (const m of pile) G.scene.remove(m); me.release(man); if (!done) { done = true; me.settle(false, 'the run fell through'); } } };
  }
  inspector(ev) {
    const G = this.G, P = G.player, me = this, d = this.doors[ev.id], s = SHOPS[ev.id], fine = Math.max(100, Math.round(s.day * 0.5 / 50) * 50); let t = 70, stage = 'clean', n = 0, busy = 0, man = null, done = false, w = 0;
    const jobs = s.fix.map(([x, z, label, anim]) => ({ x, z: RZ + z, label, anim })), over = (ok, why) => { done = true; me.settle(ok, why); G.interact.endAct(); };
    G.hud.subtitle(`<b>${s.who}:</b> He's two doors down! Grab a rag.`, 3); if (G.inside?.id !== d.id) G.interiors.enter(d);
    return { kind: 'property', update: (dt) => {
      if (stage === 'verdict') { w += dt; if (man?.dead) return over(false, 'you can\'t do that to an inspector'); return; }
      const inside = G.inside?.id === d.id && !G._fade; if (stage === 'clean') { t -= dt; G.hud.timer(Math.max(0, t)); }
      if (busy > 0) { busy -= dt; return; }
      if (stage === 'clean' && inside && (n === 3 || t <= 0)) { stage = 'arrive'; G.hud.timer(null); G.missions.marker = null; G.hud.objective('');
        G.fade(() => { const r = G.interiors.room; if (!r || done) return; stage = 'verdict'; P.ped.setPos(r.exit.x, r.exit.z - 2.9, 0); G.camRig.yaw = Math.PI + 0.5; G.camRig.eye = undefined; if (P.vel) P.vel.x = P.vel.z = 0;
          man = G.peds.spawn({ ...G.peds.makeLook('civ'), female: false, cast: 'suit', tintShirt: null, tintPants: null }, r.exit.x, r.exit.z - 1.3, { role: 'civ', state: 'script', h: Math.PI }); man.keep = true; man.scriptAnim = 'talk'; man.char.say(2.5);
          if (n === 3) { G.hud.subtitle('<b>Inspector:</b> Huh. I could eat off this floor. Not that I would. You pass.', 4); P.act('agree', 2, { lock: 1 }); me.ask([['Have a good one', () => { P.act('wave', 1.6); G.big('Passed', s.name, 3); over(true, 'the A is in the window. More customers for two days'); }]]); me.menu.gone = () => over(true, 'the A is in the window. More customers for two days'); }
          else { G.hud.subtitle(`<b>Inspector:</b> ${n ? 'Halfway there isn\'t there.' : 'I seen cleaner platforms at City Hall station.'} That's ${fmtMoney(fine)}, or I close you for the night.`, 6);
            const shut = () => { P.act('shrug', 1.4); over(false, 'closed until the morning'); }; me.ask([[`Pay the fine (${fmtMoney(fine)})`, () => { if (me.money < fine) return shut(); me.pay(fine); P.act('give', 0.9); man.scriptAnim = 'give'; const e = me.st.ev; me.st.ev = null; me.st.next = me.st.h + R.range(14, 24); done = true; G.toast(`<b>${SHOPS[e.id].name}:</b> fine paid, doors open.`); G.interact.endAct(); }], ['Close for the night', shut]]); me.menu.gone = shut; } });
        return; }
      if (stage !== 'clean') return;
      if (t <= -8) return over(false, 'the inspector found the place a mess'); // never went in
      if (!inside) { G.hud.objective(`Get inside <b>${s.name}</b>.`); G.missions.marker = { x: d.x, z: d.z }; if (!G.inside) G.interiors.offer(); else G.interiors.update(); return; }
      let j = null, bd = 1e9; for (const q of jobs) { if (q.done) continue; const e = hyp(q.x - P.pos.x, q.z - P.pos.z); if (e < bd) { bd = e; j = q; } }
      G.hud.objective(`Get the place ready, <b>${n}</b> of 3 done.`); if (!j) return; if (!G.missions.marker || G.missions.marker.x !== j.x || G.missions.marker.z !== j.z) G.missions.marker = { x: j.x, z: j.z };
      if (bd < 1.5) { G.hud.prompt(`<kbd>E</kbd>${j.label}`); if (G.input.hit('KeyE')) { G.input.pressed.delete('KeyE'); P.setWeapon('fists'); busy = 2.6; P.act(j.anim, 2.6, { lock: true }); j.done = true; n++; } } else G.interiors.update();
    }, end: () => { me.close(); if (man && !man.removed) { man.state = 'crowd'; man.home = { x: man.pos.x, z: man.pos.z }; man.idleAnim = 'phone'; } if (!done) me.settle(false, 'the inspector closed the place for the night'); } };
  }

  // ---------- every frame ----------
  update(dt) {
    const G = this.G; if (!this.ready) this.garage(); if (this.deal) this.dealStep(dt); this.menuStep();
    if (G.interact.act?.kind === 'property') { if ((this.lead ??= G.player.active) !== G.player.active) G.interact.endAct(); } else this.lead = undefined; // you switched to the other lead mid-job
    const room = G.interiors.room; if (room !== this.was) { this.was = room; this.hi = room ? 0.7 : 0; }
    if (this.hi > 0 && !G._fade && (this.hi -= dt) <= 0) this.greet(room);
    if (this.waver && (this.waver.t -= dt) <= 0) { this.waver.p.idleAnim = this.waver.a; this.waver = null; }
    this.slow -= dt; if (this.slow > 0) return; this.slow = 1; const P = G.wpos();
    this.clock(); if (!G._fade) { this.cars(); this.events(); }
    for (const id in this.boards) { const d = this.doors[id]; this.boards[id].visible = !this.owned(id) && this.deal?.id !== id && hyp(d.x - P.x, d.z - P.z) < 95; }
    for (const id in this.lines) { const s = this.spots[id][0]; this.lines[id].visible = this.owned(id) && hyp(s.x - P.x, s.z - P.z) < 80; }
  }
  greet(room) {
    const id = room?.door.id?.slice(4), b = SHOPS[id] && this.st.own[id]; if (!b || room.door.id !== 'own_' + id) return; b.seen = this.st.h; if (this.G.interact.act) return; const p = this.staffOf(room); if (!p) return;
    this.waver = { p, a: p.idleAnim, t: 1.8 }; p.idleAnim = 'wave'; this.G.hud.subtitle(`<b>${SHOPS[id].who}:</b> ${this.G.player.active === 'gina' && SHOPS[id].helloF ? SHOPS[id].helloF : R.pick(SHOPS[id].hello)}`, 3); p.char.say(1.8);
  }

  // ---------- map, phone, menu ----------
  icons() {
    const out = [], ev = this.st.ev; for (const id in ALL) { const d = this.doors[id]; if (!d) continue; const own = this.owned(id), hot = ev?.id === id; out.push({ x: d.x, z: d.z, c: hot ? '#f2b632' : own ? '#4fae6a' : '#9a9a96', t: hot ? '!' : HOMES[id] ? 'H' : 'B', small: true, label: ALL[id].name + (own ? '' : ', for sale') }); } return out;
  }
  phoneList() { return [...Object.keys(ALL).filter((id) => this.owned(id)), ...Object.keys(ALL).filter((id) => !this.owned(id) && this.doors[id])]; }
  apps() {
    return [{ n: 'Property', c: '#4a7a5c', i: '<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6"/>', items: () => (queueMicrotask(() => document.querySelector('.ph-item.sel')?.scrollIntoView({ block: 'nearest' })), 0) || [['Your money', `${fmtMoney(this.money)} in cash and bank. ${fmtMoney(this.st.earned)} earned from businesses so far`], ...this.phoneList().map((id) => {
      const p = ALL[id], b = this.st.own[id], ev = this.st.ev; if (!this.owned(id)) return [p.name, `For sale, ${fmtMoney(p.price)}. ${p.at}. Enter for directions`];
      if (HOMES[id]) return [p.name, `Home. ${(this.st.cars[id] || []).length} of ${p.cars} parking ${p.cars > 1 ? 'spots' : 'spot'} used. Enter for directions`];
      const gone = b.boss && this.st.h - b.seen >= MANAGER_DAYS * 24; return [p.name, `${fmtMoney(Math.floor(b.till))} in the till, about ${fmtMoney(this.rate(id))} a day. ${ev?.id === id ? { shakedown: 'Two guys are shaking the place down.', supply: 'Out of stock, needs a supply run.', inspector: 'The health inspector is coming.' }[ev.k] + ' Enter for directions' : this.st.h < (b.shut || 0) ? 'Closed until the morning' : gone ? `${p.who} wants to see you first. Enter for directions` : b.boss && b.till >= 1 ? `Enter to have ${p.who} bank it` : 'Enter for directions'}`];
    })], use: (i) => {
      const G = this.G, id = this.phoneList()[i - 1]; if (!id) return; const b = this.st.own[id], d = this.doors[id];
      if (SHOPS[id] && b?.boss && b.till >= 1 && this.st.ev?.id !== id && this.st.h - b.seen < MANAGER_DAYS * 24) { const n = this.bank(id); G.audio.cash(); G.toast(`${SHOPS[id].who} banked <b>${fmtMoney(n)}</b> after the cut.`); return; }
      G.state.waypoint = { x: d.x, z: d.z }; if (!G.missions.marker) G.gps.set(G.state.waypoint); G.phone.toggle(); G.toast(`${ALL[id].name} is marked on your map.`);
    } }];
  }
  brief() { return [['Property', 'Homes and businesses for sale are the grey H and B marks on the map. Walk up to the door to buy one.']]; }
  stats() { const o = Object.keys(this.st.own); return [['Property', `${o.filter((k) => HOMES[k]).length} homes, ${o.filter((k) => SHOPS[k]).length} businesses, ${fmtMoney(this.st.earned)} earned`]]; }

  // ---------- rooms ----------
  sleep() { const g = this.G; g.fade(() => { g.env.setHour(g.env.hour + 8); g.player.health = 100; g.save(); g.big('Saved', g.env.timeString, 2); }); }
  homeRoom(id, r) {
    const mine = this.owned(id), g = this.G; let closet, safe;
    if (id === 'rowhouse' || id === 'loft') { const d = r.door, was = d.id; d.id = id === 'loft' ? 'safeGina' : 'safeDez'; r.home(id === 'loft' ? 'loft' : 'home'); d.id = was; closet = id === 'loft' ? [0.1, -4.2] : [-0.1, -4.45]; safe = id === 'loft' ? [0.9, 4.2] : [0.35, 4.45]; } // furnished like the safehouses, with nobody living there
    else if (id === 'twin') {
      r.size(9, 10.5, 3.1, { wall: '#aebaa9', rail: '#efe9dc', floor: 'wood', windows: [[1.4, 1.8]], curtain: '#c8b48a', door: -2.4, doorC: '#24384a' });
      r.box('stone', 1.9, 1.15, 0.4, '#a39a8a', 4.28, 0, 1.6, Math.PI / 2); r.box('vc', 1.0, 0.75, 0.06, '#15110e', 4.05, 0.08, 1.6, Math.PI / 2); r.box('glow', 0.7, 0.2, 0.05, '#ff8a3a', 4.02, 0.14, 1.6, Math.PI / 2); r.box('wood', 2.1, 0.08, 0.5, '#5a3a24', 4.24, 1.15, 1.6, Math.PI / 2); r.solid(4.28, 1.6, 0.45, 1.9, 1.3); r.lights.push({ x: 3.6, y: 0.6, z: RZ + 1.6, c: [1, 0.55, 0.25], k: 5 }); r.picture(4.46, 1.85, 1.6, -Math.PI / 2, 1.1, 0.7);
      r.sofa(1.6, 1.6, Math.PI / 2, '#6b3f34'); r.rug(2.7, 1.6, 1.7, 2.6, '#7a3b36', '#d8c7a0'); r.table(-2.9, -0.4, 1.3, 0.85, '#6b4428'); r.chair(-2.9, -1.15, 0); r.chair(-2.9, 0.35, Math.PI); r.shelf(-4.3, 2.6, Math.PI / 2, 1.8, { stock: 'books', c: '#efe9dc', d: 0.3 }); r.plant(4, 4.7, 1.2); this.kitchen(r, -2.28, -4.9, 2.8, '#7f9a92'); r.bed(3.1, -4.05, '#35506b'); r.floorLamp(1.8, -4.9);
      r.spot(3.1, -4.0, 2.1, [['Sleep 8 hours and save', () => this.sleep()]]); r.spot(-2.3, -3.9, 1.2, [['Grab a snack', () => r.snack()]]); closet = [0.4, -4.95]; safe = [0.1, 4.95];
    } else {
      r.size(12, 10, 3.4, { wall: '#e3ddd0', floor: 'wood', windows: [[-3.6, 3.2], [3.6, 3.2]], curtain: '#4a5058', door: 0, doorC: '#2b2420', trim: '#f4f0e6', bright: 1.15 });
      r.sofa(-3.6, 0.6, Math.PI, '#59636b', 2.6); r.rug(-3.6, 2.0, 3, 2.4, '#9a8f7c', '#e9e2d2'); r.table(-3.6, 2.1, 1.2, 0.7, '#2e2925', 0.42); r.tv(-5.65, 2.3, Math.PI / 2); r.floorLamp(-1.9, 0.6); r.plant(-5.5, 4.4, 1.5); r.plant(5.5, 4.4, 1.5);
      this.kitchen(r, -3.2, -4.65, 3.9, '#34383c'); r.counter(-3.6, -2.6, 2.8, 0.8, '#efece4', '#34383c', 0.94); r.stool(-4.4, -1.85, '#2e2925', 0.66); r.stool(-2.8, -1.85, '#2e2925', 0.66);
      r.box('grain', 0.12, 3.4, 4.2, '#e3ddd0', 1.7, 0, -2.9); r.solid(1.7, -2.9, 0.12, 4.2, 3.4); r.bed(4.2, -3.8, '#59636b'); r.rug(4.2, -1.9, 2.8, 1.4, '#4a5058', '#cfc7b8'); r.picture(4.2, 1.9, -4.96, 0, 1.6, 0.8); r.picture(5.96, 1.8, 1.6, -Math.PI / 2, 1.8, 1); r.table(3.8, 1.8, 1.8, 1, '#2e2925'); for (const s of [-1, 1]) { r.chair(3.8 + s * 0.5, 1.0, 0); r.chair(3.8 + s * 0.5, 2.6, Math.PI); }
      r.spot(4.2, -3.4, 2.1, [['Sleep 8 hours and save', () => this.sleep()]]); r.spot(-3.6, -3.6, 1.2, [['Grab a snack', () => r.snack()]]); closet = [0.6, -4.7]; safe = [1.6, 4.7];
    }
    const [cx, cz] = closet, [sx, sz] = safe; r.box('vc', 1.3, 2.05, 0.55, '#5a3d28', cx, 0, cz); for (const s of [-1, 1]) { r.box('vc', 0.6, 1.9, 0.03, '#75523a', cx + s * 0.31, 0.08, cz + 0.28); r.box('vc', 0.46, 1.6, 0.02, '#694832', cx + s * 0.31, 0.23, cz + 0.295); r.ball('gold', 0.022, '#e2c070', cx + s * 0.06, 1.02, cz + 0.31); } r.solid(cx, cz, 1.3, 0.55, 2.05);
    r.box('metal', 0.6, 0.7, 0.5, '#3b4148', sx, 0, sz); r.box('metal', 0.52, 0.62, 0.03, '#4c545c', sx, 0.04, sz - 0.26); r.B.add('gold', Geo.cyl(0.07, 0.07, 0.04, 16), '#d9b56a', { pos: [sx + 0.08, 0.38, sz - 0.29], rot: [Math.PI / 2, 0, 0] }); r.solid(sx, sz, 0.6, 0.5, 0.7);
    if (!mine) { r.spots.length = 0; return; } // a viewing: look, don't touch
    const names = ['Everyday', 'Work suit', 'Night out', 'Weekend'];
    r.spot(cx, cz + 0.95, 1.1, () => { const n = (g.player.lead.outfit + 1) % 4; return [[`Change into "${names[n]}"`, () => g.fade(() => g.changeOutfit(n, true))]]; });
    r.spot(sx, sz - 0.95, 1.1, () => { const s = g.state, st = this.st, o = []; if (s.cash > 0) o.push([`Put ${fmtMoney(s.cash)} in the safe`, () => { g.player.act('tinker', 1); st.stash += s.cash; s.cash = 0; g.audio.cash(); }]); if (st.stash > 0) o.push([`Take out ${fmtMoney(st.stash)}`, () => { g.player.act('tinker', 1); s.cash += st.stash; st.stash = 0; g.audio.cash(); }]); return o; });
  }
  kitchen(r, x, z, w, c) { r.counter(x, z, w, 0.62, '#d8d3c8', c, 0.92); r.box('metal', 0.55, 0.03, 0.5, '#2a2c30', x + w / 4, 0.93, z); r.box('metal', 0.5, 0.02, 0.4, '#a8adb3', x - w / 4, 0.93, z); r.box('vc', w, 0.7, 0.35, c, x, 1.55, z - 0.12); r.box('metal', 0.75, 1.85, 0.68, '#cfd3d6', x - w / 2 - 0.42, 0, z + 0.05); r.solid(x - w / 2 - 0.42, z + 0.05, 0.75, 0.68, 1.85); }
  // an extra hand, once you've hired one
  helper(id, r) { if (!r || r.door.id !== 'own_' + id) return; const [x, z, h] = SHOPS[id].hand; r.person('civ', x, z, h, 'idle', { look: { cast: id === 'wash' ? 'worker' : 'staff', tintShirt: SHOPS[id].bg } }); }
  shopRoom(id, r) {
    const b = this.st.own[id], S = SHOPS[id], shirt = { cast: 'staff', tintShirt: S.bg }; this['_' + id](r, S, shirt); if (!b) return;
    if (b.staff) this.helper(id, r); if (b.gear) this.extra(id, r); r.spot(S.till[0], S.till[1], 1.35, () => this.office(id));
  }
  // what new equipment looks like
  extra(id, r) { const [x, z] = S_GEAR[id]; if (id === 'laundry') this.washer(r, x, z, 0, '#3b4148'); else if (id === 'bar') { r.box('wood', 1.0, 1.35, 0.6, '#5a2a1c', x, 0, z); r.box('glow', 0.8, 0.5, 0.02, '#e8a24a', x, 0.75, z + 0.31); r.solid(x, z, 1, 0.6, 1.35); } else { r.box('metal', 0.9, 1.9, 0.65, '#d3d8db', x, 0, z); r.box('glow', 0.7, 0.9, 0.02, '#a9d3e0', x, 0.8, z + 0.33); r.solid(x, z, 0.9, 0.65, 1.9); } }
  washer(r, x, z, ry, c = '#e4e7e8') { r.at(x, z, ry, (q, p) => { q('vc', 0.74, 0.98, 0.7, c, 0, 0, 0); q('vc', 0.7, 0.14, 0.02, '#2b3036', 0, 0.8, 0.35); q('glow', 0.12, 0.05, 0.01, '#7fd08a', 0.2, 0.845, 0.363); const [cx, cz] = p(0, 0.36), rot = [Math.PI / 2, 0, -ry]; r.B.add('metal', Geo.cyl(0.25, 0.25, 0.05, 20), '#aeb4b9', { pos: [cx, 0.44, cz], rot }); const [gx, gz] = p(0, 0.385); r.B.add('vc', Geo.cyl(0.19, 0.19, 0.05, 20), '#26394a', { pos: [gx, 0.44, gz], rot }); }); r.solid(x, z, 0.74, 0.74, 1); }
  _ice(r, S, shirt) {
    r.size(7, 6.5, 3, { wall: '#dcebe8', rail: '#2c6b6e', floor: 'check', tile: 2, lamp: 'panel', light: [1, 0.97, 0.9], windows: [[1.9, 2]], door: -1.4, glassDoor: true });
    r.counter(0.3, -1.1, 5, 0.75, '#f0ede4', '#2c6b6e'); r.register(-1.6, -1.1, 0); r.box('metal', 3.4, 0.08, 0.6, '#b9c0c4', 1.0, 1.03, -1.1); ['#c8202e', '#f2c230', '#f08a2a', '#5aa84a', '#3f7ac2', '#8c3a8c'].forEach((c, i) => { r.cyl('metal', 0.22, 0.22, 0.06, '#dfe4e6', -0.4 + i * 0.55, 1.08, -1.1, 18); r.cyl('vc', 0.19, 0.19, 0.075, c, -0.4 + i * 0.55, 1.085, -1.1, 18); });
    for (let i = 0; i < 5; i++) r.cyl('vc', 0.045, 0.03, 0.12 + i * 0.05, '#f7f4ec', -2.05, 1.03, -0.95 - i * 0.02, 10); r.fridge(-2.4, -2.85, 0, 1.5); r.fridge(-0.6, -2.85, 0, 1.5); r.sign('', 2.6, 1.0, 1.9, 1.9, -3.22, 0, { lines: ['Water ice  small 3  large 5', 'Cherry  Mango  Lemon', 'Gelati 6    Soft pretzel 2'], bg: S.bg, size: 44 });
    r.table(2.5, 1.6, 0.8, 0.8, '#f0ede4'); r.stool(1.85, 1.6, '#c8202e', 0.5); r.stool(2.5, 2.35, '#c8202e', 0.5); r.plant(3.1, 2.8, 0.9); r.person('civ', -0.8, -1.95, 0, 'idle', { staff: 1, look: { female: true, tintShirt: S.bg, tintPants: '#26272b' } }); r.person('student', 0.9, -0.15, Math.PI, 'phone'); r.spot(1.3, -0.1, 1.3, [['Cherry water ice ($3)', () => r.food(3, 25, 'pretzel')]]);
  }
  _laundry(r, S, shirt) {
    r.size(9, 10, 3, { wall: '#d6dee4', rail: '#2f4a6b', floor: 'tile', tile: 1.8, lamp: 'panel', light: [0.95, 0.98, 1], windows: [[-2.6, 2.6], [2.8, 2.2]], glassDoor: true });
    for (let i = 0; i < 7; i++) this.washer(r, -4.1, -3.9 + i * 0.86, Math.PI / 2); for (let i = 0; i < 6; i++) { this.washer(r, 4.1, -2.6 + i * 0.86, -Math.PI / 2, '#cfd4d8'); r.box('vc', 0.7, 0.9, 0.7, '#cfd4d8', 4.1, 1.0, -2.6 + i * 0.86); r.box('vc', 0.03, 0.5, 0.5, '#26394a', 3.74, 1.2, -2.6 + i * 0.86); }
    for (const z of [-1.4, 0.8]) { r.table(0, z, 1, 1.8, '#e4ded0', 0.86); for (let i = 0; i < 4; i++) r.box('vc', 0.32, 0.06 + (i % 3) * 0.05, 0.36, ['#7a8fa8', '#c9b9a0', '#a35a52', '#e9e4d8'][i], -0.22 + (i % 2) * 0.44, 0.86, z - 0.4 + (i >> 1) * 0.75); } for (let i = 0; i < 3; i++) r.chair(-1.4 + i * 0.6, 4.4, Math.PI, '#2f4a6b');
    r.counter(1.6, -3.7, 3.2, 0.7, '#e8e4d8', S.bg); r.register(1, -3.7, 0); r.rack(2.2, -4.7, 0, 1.4); r.sign('Wash 3.50   Dry 2   Fold by the pound', 4.4, 0.45, 0, 2.55, -4.97, 0, { bg: S.bg }); r.person('civ', 1.3, -4.4, 0, 'idle', { staff: 1, look: { female: true, tintShirt: S.bg, tintPants: '#26272b' } }); r.person('student', -2.9, -0.4, -Math.PI / 2, 'phone'); r.person('civ', 1.0, 0.8, -Math.PI / 2, 'idle');
  }
  _grocery(r, S, shirt) {
    r.size(9, 9.5, 3.1, { wall: '#d8d6c4', rail: '#3f6b35', floor: 'check', tile: 2.4, lamp: 'panel', light: [1, 0.95, 0.85], windows: [[2.6, 2.6]], door: -1.4, glassDoor: true });
    r.counter(-1.2, -2.6, 5, 0.8, '#e6e1d3', '#3f6b35', 1.1); r.B.add('glassy', new THREE.BoxGeometry(3.2, 0.42, 0.7), '#dfeef2', { pos: [-0.6, 1.34, -2.6] }); for (let i = 0; i < 8; i++) r.box('vc', 0.26, 0.12, 0.42, ['#b5483c', '#e9cf8a', '#c26a4a', '#f0e2b8'][i % 4], -2.0 + i * 0.4, 1.12, -2.6); r.register(-3.2, -2.6, 0, 1.11);
    for (const x of [0.4, 2.4]) r.shelf(x, 0.9, Math.PI / 2, 3, { h: 1.5, d: 0.6, two: true }); r.fridge(3.4, -4.4, 0, 1.7); r.fridge(1.7, -4.4, 0, 1.5); r.shelf(-4.3, 0.6, Math.PI / 2, 3.2); r.box('wood', 1.5, 0.7, 0.9, '#8a6238', 3.6, 0, 3.8); for (let i = 0; i < 12; i++) r.ball('vc', 0.085, ['#c8402a', '#d99a2a', '#6a9a3a'][i % 3], 3.05 + (i % 4) * 0.36, 0.76, 3.5 + (i / 4 | 0) * 0.28); r.solid(3.6, 3.8, 1.5, 0.9, 0.8);
    r.sign('', 3.6, 0.9, -1.6, 2.2, -4.72, 0, { lines: ['Hoagies   Italian 11   Turkey 10', 'Scrapple, pork roll, coffee'], bg: S.bg, size: 46 }); r.person('civ', -2.4, -3.5, 0, 'idle', { staff: 1, look: { ...shirt, female: false } }); r.person('civ', 1.4, 0.4, Math.PI / 2, 'idle'); r.spot(0.1, -1.5, 1.4, [['Italian hoagie ($11)', () => r.food(11, 60, 'steak')]]);
  }
  _wash(r, S, shirt) {
    r.size(12, 11, 4.4, { wall: '#7f97ab', rail: '#e3e6e6', floor: 'concrete', tile: 4, lamp: 'panel', windows: [], bright: 1.25, door: -4, doorC: '#1f4a7a' });
    const X = 2, Z = -0.6, c = '#7a2230'; r.box('metal', 1.8, 0.62, 4.5, c, X, 0.3, Z); r.box('metal', 1.55, 0.5, 2.2, c, X, 0.9, Z - 0.2); r.box('glass', 1.58, 0.36, 2.0, '#1b2533', X, 0.96, Z - 0.2); r.solid(X, Z, 1.9, 4.6, 1.4); for (const a of [-1, 1]) for (const q of [-1.4, 1.4]) r.B.add('vc', Geo.cyl(0.34, 0.34, 0.22, 18), '#18191b', { pos: [X + a * 0.84, 0.34, Z + q], rot: [0, 0, Math.PI / 2] }); for (let i = 0; i < 16; i++) r.ball('vc', 0.09 + r.r() * 0.1, '#f2f6f8', X - 0.8 + r.r() * 1.6, 0.93 + (i % 3) * 0.02, Z + 1.2 + r.r() * 0.9);
    for (const q of [-2.9, 2]) { for (const s of [-1, 1]) { r.cyl('vc', 0.34, 0.34, 2.3, s > 0 ? '#2f6ab0' : '#c8402a', X + s * 1.65, 0.15, Z + q, 14); r.cyl('metal', 0.05, 0.05, 3, '#8d949a', X + s * 1.65, 0, Z + q, 8); r.solid(X + s * 1.65, Z + q, 0.7, 0.7, 2.6); } r.box('metal', 3.7, 0.2, 0.25, '#8d949a', X, 3, Z + q); }
    r.box('vc', 3.6, 0.01, 8, '#5b6166', X, 0.004, Z); r.counter(-4.2, -3, 2.6, 0.75, '#d6dadc', S.bg); r.register(-4.6, -3, 0); r.shelf(-5.75, 0.6, Math.PI / 2, 2.6, { c: '#4a4f55' }); for (let i = 0; i < 3; i++) r.cyl('vc', 0.16, 0.14, 0.32, ['#c8402a', '#2f6ab0', '#e9c434'][i], -1.4, 0, -4.6 + i * 0.5); r.table(-1.5, -1.6, 0.8, 1.2, '#8d949a', 0.85); for (let i = 0; i < 4; i++) r.box('vc', 0.4, 0.05, 0.3, i % 2 ? '#e9e4d8' : '#5a8ab0', -1.5, 0.86 + i * 0.05, -1.6);
    r.sign('', 3.2, 1.1, -3.8, 2.7, -5.47, 0, { lines: ['Exterior 12   Full service 28', 'Wax 15   No refunds on birds'], bg: S.bg, size: 46 }); r.person('civ', -4.4, -3.95, 0, 'idle', { staff: 1, look: { cast: 'worker', female: false, tintShirt: null, tintPants: null } }); r.person('civ', -4.9, 3, 2.2, 'phone');
  }
  _bar(r, S, shirt) {
    r.size(9, 12, 3.2, { wall: '#6a4a36', rail: '#3a2418', floor: 'darkwood', lamp: 'shade', light: [1, 0.76, 0.5], windows: [[2.8, 2]], door: -2.2, doorC: '#2a1a12', trim: '#4a3020', ceil: '#4a3a2e', bright: 0.95 });
    r.counter(-2.0, -1.6, 0.8, 6.4, '#5a3420', '#3a2418', 1.08); for (let i = 0; i < 6; i++) r.stool(-1.15, -4.1 + i * 1.0, '#7a2a22', 0.74); r.register(-2.05, 0.9, -Math.PI / 2, 1.09); for (let i = 0; i < 5; i++) { r.box('metal', 0.07, 0.3, 0.07, '#c9a55a', -2.05, 1.08, -3 + i * 0.22); r.box('wood', 0.05, 0.18, 0.06, ['#2e5a8a', '#c8402a', '#3f6b35', '#d99a2a', '#222'][i], -2.05, 1.38, -3 + i * 0.22); }
    for (const y of [1.1, 1.55, 2.0]) { r.box('wood', 0.3, 0.05, 5.4, '#3a2418', -4.3, y, -1.8); for (let i = 0; i < 26; i++) { const h = 0.2 + r.r() * 0.1; r.cyl('glass', 0.038, 0.042, h, ['#6b3a1a', '#2f5a35', '#c9c2a8', '#8a5a1e'][(i + y * 10 | 0) % 4], -4.28, y + 0.05, -4.3 + i * 0.2, 8); } } r.box('wood', 0.5, 0.95, 5.6, '#3a2418', -4.2, 0, -1.8); r.solid(-4.2, -1.8, 0.5, 5.6, 1);
    r.tv(0.8, -5.6, 0); for (const z of [-3.2, -0.6, 2.0]) { r.table(3.5, z, 1.0, 0.8, '#5a3420'); for (const s of [-1, 1]) { r.box('vc', 1.1, 0.46, 0.45, '#5a1f1c', 3.6, 0, z + s * 0.82); r.box('vc', 1.1, 1.1, 0.12, '#4a1816', 3.6, 0, z + s * 1.02); r.solid(3.6, z + s * 0.85, 1.1, 0.5, 1.1); } } r.sign("Dooley's Tap", 2.4, 0.5, 4.46, 2.4, -0.6, -Math.PI / 2, { bg: '#24160e', fg: '#e8cf95' });
    r.person('civ', -3.15, -0.3, Math.PI / 2, 'idle', { staff: 1, look: { female: true, tintShirt: '#26272b', tintPants: '#1d1e21' } }); r.person('civ', -0.75, -2.6, -Math.PI / 2, 'idle'); r.person('civ', -0.7, -1.5, -2.6, 'idle'); r.person('civ', 1.6, 0.9, -0.6, 'phone'); r.spot(-0.8, -3.6, 1.1, [['Lager and a shot ($8)', () => r.buy(8, () => { this.G.player.act('eat', 2.6); this.G.hud.subtitle('<b>Kath:</b> A citywide. Classic.', 2.5); })]]);
  }
  _crane(r, S, shirt) {
    r.size(13, 11, 3.6, { wall: '#c9a27a', rail: '#6e1a1a', floor: 'carpet', floorTint: '#b06a5a', lamp: 'panel', light: [1, 0.85, 0.62], windows: [[-3.9, 3], [3.9, 3]], trim: '#8c1f1f', wide: true, glassDoor: true, doorC: '#6e1a1a' });
    for (const [x, z] of [[-3.9, 1.7], [3.9, 1.7], [-3.9, -1.8], [3.9, -1.8]]) { r.cyl('wood', 0.85, 0.85, 0.05, '#6e1a1a', x, 0.72, z, 28); r.cyl('wood', 0.08, 0.3, 0.72, '#3a1a14', x, 0, z, 12); r.solid(x, z, 1.4, 1.4, 0.78); r.cyl('glass', 0.4, 0.4, 0.03, '#c9b48a', x, 0.79, z, 24); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; r.cyl('vc', 0.1, 0.07, 0.04, '#f4f0e6', x + Math.sin(a) * 0.6, 0.77, z + Math.cos(a) * 0.6, 14); } for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; r.chair(x + Math.sin(a) * 1.25, z + Math.cos(a) * 1.25, a + Math.PI, '#7a2018'); } r.ball('glow', 0.17, '#e0412c', x, 2.85, z); r.cyl('gold', 0.09, 0.09, 0.04, '#d9b56a', x, 3.0, z, 12); r.cyl('gold', 0.05, 0.02, 0.16, '#d9b56a', x, 2.52, z, 8); r.cyl('metal', 0.008, 0.008, 0.6, '#3a2418', x, 3.0, z, 5); }
    r.counter(0, -3.9, 4.6, 0.8, '#3a1a14', '#8c1f1f', 1.08); r.register(1.3, -3.9, 0, 1.09); r.box('gold', 0.26, 0.3, 0.2, '#d9b56a', -1.5, 1.08, -3.9); r.ball('gold', 0.13, '#d9b56a', -1.5, 1.46, -3.9); // a lucky cat, roughly
    r.box('vc', 1.8, 0.7, 0.55, '#3a1a14', -5.3, 0, -4.9); r.box('glow', 1.7, 0.75, 0.5, '#5aa6b8', -5.3, 0.72, -4.9); for (let i = 0; i < 5; i++) r.box('vc', 0.18, 0.08, 0.04, i % 2 ? '#e8702a' : '#f0e8d8', -5.9 + i * 0.3, 0.9 + (i % 3) * 0.16, -4.63); r.solid(-5.3, -4.9, 1.8, 0.6, 1.5); r.sign(S.name, 4.4, 0.7, 0, 2.5, -5.47, 0, { bg: '#6e1a1a', fg: '#e8cf95' }); for (const s of [-1, 1]) { r.picture(s * 6.46, 1.9, 0, -s * Math.PI / 2, 1.6, 1); r.plant(s * 6, 5, 1.1); } r.sign('Kitchen', 1.1, 0.26, 4.8, 2.35, -5.47, 0, { bg: '#24160e' }); r.box('metal', 1.1, 2.1, 0.06, '#9aa1a6', 4.8, 0, -5.46);
    r.person('civ', 0.2, -4.75, 0, 'idle', { staff: 1, look: { female: true, tintShirt: S.bg, tintPants: '#26272b' } }); r.person('cook', 3.6, -4.7, 0.3, 'idle'); r.person('civ', -2.2, -0.2, -0.6, 'phone'); r.person('tourist', 2.0, 0.6, 2.4, 'idle'); r.spot(-1.0, -2.9, 1.2, [['Roast duck over rice ($15)', () => r.food(15, 100, 'steak')]]);
  }
}
// where you count the takings, where the extra hand stands, and what an inspector would look at
const put = (id, till, hand, fix) => Object.assign(SHOPS[id], { till, hand, fix });
put('ice', [-1.6, -0.1], [1.4, -2.0, 0], [[1.0, -0.2, 'Wipe down the counter', 'wipe'], [2.5, 0.8, 'Clear the table', 'wipe'], [-2.4, -2.0, 'Straighten out the freezer', 'tinker']]);
put('laundry', [0.9, -2.9], [-1.6, 1.6, 1.2], [[-3.2, -2, 'Clean the lint traps', 'tinker'], [0, 2.1, 'Wipe down the folding table', 'wipe'], [3.2, 0, 'Wipe down the dryers', 'wipe']]);
put('grocery', [-3.0, -1.6], [-0.4, -3.5, 0], [[-0.6, -1.7, 'Wipe down the deli case', 'wipe'], [3.4, -3.5, 'Pull the old milk', 'tinker'], [-3.5, 0.6, 'Face the shelves', 'tinker']]);
put('wash', [-4.6, -2.1], [-0.4, 0.8, 1.5], [[-1.5, -0.6, 'Fold the towels', 'wipe'], [-5.0, 0.6, 'Put the chemicals away', 'tinker'], [-3.5, -2.1, 'Wipe down the counter', 'wipe']]);
put('bar', [-1.1, 1.6], [-3.15, -3.2, Math.PI / 2], [[-1.1, -4.9, 'Wipe down the bar', 'wipe'], [2.6, -0.6, 'Clear the booth', 'wipe'], [-3.2, 1.9, 'Clean the tap lines', 'tinker']]);
put('crane', [1.3, -2.9], [2.0, -3.2, 0.6], [[-2.6, 1.7, 'Clear the table', 'wipe'], [2.6, -1.8, 'Wipe down the table', 'wipe'], [-5.2, -3.9, 'Clean the fish tank', 'tinker']]);
const S_GEAR = { ice: [2.9, -2.8], laundry: [-1.6, -4.55], grocery: [-3.9, -4.3], wash: [-2.4, -5.0], bar: [-0.9, 5.5], crane: [-3.4, -5.05] };
