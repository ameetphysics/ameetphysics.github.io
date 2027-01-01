// Haircuts and clothes for Dez and Gina: a barber shop with a chair to sit in, the rails at Walnut St Threads and a closet at
// home. What each of them owns and wears is kept in G.state.looks; wardrobe.js builds the person who wears it.
import * as THREE from 'three';
import { Builder, G as Geo } from './kit.js';
import { MAT } from './materials.js';
import { Character, POSES, needBody, bodyOf, forgetBody } from './character.js';
import { tailor, needs } from './wardrobe.js';
import { R, clamp, fmtMoney, hyp } from './util.js';

const OZ = 3000; // rooms are built here (interiors.js)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ---------- what there is ----------
// Outfits are numbered: the number is what the save, the police and the story missions (1 is the work suit) know them by.
// fit: whose clothes they are cut from (none: their own). skin: what is bare besides the hands. hood: no room for hair.
export const OUTFITS = {
  dez: [
    { n: 'Denim jacket and jeans', p: 0 }, { n: 'Navy work suit', p: 900, fit: 'Business_Male_02' }, { n: 'Field blazer', p: 420, fit: 'Male_Adult_07' }, { n: 'Red track jacket', p: 0, fit: 'Male_Adult_10' },
    { n: 'Leather jacket', p: 650, fit: 'Male_Adult_04' }, { n: 'Blue windbreaker', p: 180, fit: 'Male_Adult_17' }, { n: 'Hoodie, hood up', p: 90, fit: 'Male_Adult_18', hood: true }, { n: 'Cartoon tee', p: 45, fit: 'Male_Adult_09', skin: 'arms' },
    { n: 'Red henley', p: 60, fit: 'Male_Adult_06', skin: 'arms' }, { n: 'Oxford shirt, sleeves up', p: 110, fit: 'Male_Adult_08', skin: 'arms' }, { n: 'White shirt, black pants', p: 160, fit: 'Business_Male_06' }, { n: 'Khakis and a linen shirt', p: 150, fit: 'Male_Adult_14' },
    { n: 'Flannel and work boots', p: 140, fit: 'Delivery_Male_01' }, { n: 'Tweed sport coat', p: 520, fit: 'Male_Adult_03' },
  ],
  gina: [
    { n: 'Diamond print top', p: 0 }, { n: 'Black pantsuit', p: 900, fit: 'Business_Female_01', skin: 'legs' }, { n: 'Brown jacket and boots', p: 480, fit: 'Female_Adult_07' }, { n: 'Grey tee and ripped jeans', p: 0, fit: 'Female_Adult_08', skin: 'arms' },
    { n: 'Zip hoodie and shorts', p: 120, fit: 'Female_Adult_12', skin: 'legs' }, { n: 'White sweater, denim skirt', p: 210, fit: 'Female_Adult_02', skin: 'legs' }, { n: 'Pink blazer', p: 380, fit: 'Female_Adult_05' }, { n: 'Pink camp shirt', p: 95, fit: 'Female_Adult_01', skin: 'arms' },
  ],
};
const START = [0, 3]; // what hangs in the closet from day one
const HAT = { none: { n: 'No hat' }, black: { n: 'Black fitted cap', p: 45, hat: 'cap' }, red: { n: 'Red fitted cap', p: 45, hat: 'cap', c: '#8a1f24' }, green: { n: 'Kelly green cap', p: 45, hat: 'cap', c: '#1c4a35' }, navy: { n: 'Navy cap', p: 45, hat: 'cap', c: '#1f2b4a' }, knit: { n: 'Black knit hat', p: 30, hat: 'beanie' }, grey: { n: 'Grey knit hat', p: 30, hat: 'beanie', c: '#6a6d73' }, maroon: { n: 'Maroon knit hat', p: 30, hat: 'beanie', c: '#5e1f28' } };
const GLASS = { none: { n: 'No glasses' }, shades: { n: 'Black sunglasses', p: 80 }, aviators: { n: 'Gold aviators', p: 140 }, specs: { n: 'Round glasses', p: 95 } };
const CUTS = {
  dez: { own: { n: 'Low cut' }, buzz: { n: 'Buzz cut', p: 30, hair: 'Construction_Male_08' }, fade: { n: 'High fade', p: 45, hair: 'Male_Adult_08' }, short: { n: 'Taper with waves', p: 45, hair: 'Business_Male_06' }, fro: { n: 'Grown out', p: 55, hair: 'Male_Adult_04' } },
  gina: { own: { n: 'Curls' }, long: { n: 'Long and straight', p: 90, hair: 'Female_Adult_08' }, bob: { n: 'Bob', p: 75, hair: 'Female_Adult_05' }, crop: { n: 'Short, swept over', p: 75, hair: 'Business_Female_01' }, bun: { n: 'High bun', p: 60, hair: 'Medical_Female_01' }, pony: { n: 'Ponytail', p: 50, hair: 'Female_Adult_07' } },
};
const DYES = {
  dez: { none: { n: 'Natural' }, brown: { n: 'Dark brown', p: 60, c: '#4a2d1b' }, grey: { n: 'Salt and pepper', p: 60, c: '#6f6b66' }, bleach: { n: 'Bleached', p: 85, c: '#a07c46' } },
  gina: { none: { n: 'Natural' }, black: { n: 'Black', p: 70, c: '#1b1614' }, auburn: { n: 'Auburn', p: 85, c: '#6a2f1c' }, copper: { n: 'Copper', p: 95, c: '#8e4a24' }, honey: { n: 'Honey', p: 95, c: '#a47a40' }, wine: { n: 'Burgundy', p: 95, c: '#571a26' } },
};
const BEARDS = { none: { n: 'Clean shave' }, goatee: { n: 'Goatee', p: 25, beard: 'Male_Adult_17' }, short: { n: 'Short beard', p: 25, beard: 'Male_Adult_04' }, full: { n: 'Full beard', p: 35, beard: 'Delivery_Male_01' } };

// ---------- how it is done ----------
const both = (o) => { const r = { ...o }; for (const k in o) if (k.startsWith('Left')) r['Right' + k.slice(4)] ??= [-o[k][0], o[k][1], o[k][2]]; return r; };
{
  const legs = { LeftUpLeg: [0.14, -0.12, 1], LeftLeg: [0.03, -0.96, 0.28], LeftFoot: [0, -0.12, 1] }, rest = { ...both({ ...legs, LeftArm: [0.3, -0.88, 0.3], LeftForeArm: [-0.06, -0.06, 0.99], LeftHand: [-0.05, -0.12, 0.98] }), Hips: [0, 1, -0.06], Spine: [0, 0.99, -0.12], Neck: [0, 1, 0.02] };
  POSES.barberchair = { dur: 1, frames: [0, 1].map((t) => ({ t, hy: -0.44, d: rest })) };
  // comb in the left hand, scissors in the right, eyes on the work
  const cut = (a, b) => ({ RightArm: [-0.34, -0.12 + a, 0.93], RightForeArm: [0.24 + b, 0.3 + a, 0.92], RightHand: [0.3, 0.05, 0.95], LeftArm: [0.42, -0.08, 0.9], LeftForeArm: [-0.34, 0.26 - a, 0.9], LeftHand: [-0.3, -0.05, 0.95], Spine: [0, 0.98, 0.16], Neck: [0, 0.94, 0.34] });
  POSES.barbercut = { dur: 1.6, frames: [[0, 0, 0], [0.3, 0.05, 0.06], [0.55, 0, -0.02], [0.9, 0.09, 0.04], [1.25, 0.03, 0.1], [1.6, 0, 0]].map(([t, a, b]) => ({ t, d: cut(a, b) })) };
  // both hands to the chest, a tug to settle the shoulders, then a look down the front
  const tug = (y, n) => ({ ...both({ LeftArm: [0.42, -0.72, 0.5], LeftForeArm: [-0.62, y, 0.62], LeftHand: [-0.5, 0.45, 0.6] }), Neck: [0, 0.94, n] });
  POSES.settle = { dur: 1.5, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.32, d: tug(0.42, 0.3) }, { t: 0.55, d: tug(0.24, 0.36) }, { t: 0.8, d: tug(0.44, 0.2) }, { t: 1.05, d: tug(0.3, 0.05) }, { t: 1.5, d: {} }] };
}
const near = (p, x, z, r) => hyp(p.x - x, p.z - z) < r;
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 });
let snips = null; const scissors = () => { if (!snips) { const b = new Builder(); for (const s of [-1, 1]) { b.add('v', Geo.box(0.006, 0.09, 0.003), '#c9ccd1', { pos: [s * 0.003, 0.06, 0], rot: [0, 0, s * 0.07] }); b.add('v', Geo.box(0.006, 0.05, 0.004), '#1c1e21', { pos: [s * 0.008, -0.005, 0], rot: [0, 0, s * 0.3] }); b.add('v', Geo.torus(0.012, 0.003, 6, 14), '#1c1e21', { pos: [s * 0.017, -0.038, 0] }); } snips = b.merge(b.parts.v); } return new THREE.Mesh(snips, VC); };
const el = (cls, html = '') => { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; return d; };

export class Looks {
  constructor(G) {
    this.g = G; this.on = {}; this.slipped = false; this.act = null;
    this.door = G.interiors.claim('barber', 'Two Bits Barber Shop', 160, 611, (r) => this.shop(r), { sign: { bg: '#f1ece0', fg: '#8c1f22' } });
    // the story, the closets and a loaded save all come through here
    G.changeOutfit = (n, free = false) => {
      const P = G.player, L = P.lead, k = P.active, list = OUTFITS[k]; n = Math.abs(n | 0) % list.length; L.outfit = n; const me = this.me(k); if (!me.fits.includes(n)) me.fits.push(n);
      L.look.tintShirt = L.look.tintPants = null; this.sync(k); this.unknown('outfit'); if (!free) G.audio.cash();
    };
    addEventListener('keydown', (e) => { if (!this.act || !this.act.box || G.paused || G.photo || e.code !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); if (G.phone.open) G.phone.toggle(); else this.back(); }, true);
    G.events.on('lifeEnd', () => { this.slipped = false; });
  }
  me(k = this.g.player.active) { const s = (this.g.state.looks ??= {}), m = (s[k] ??= {}); m.fits ??= [...START]; m.hats ??= []; m.glass ??= []; m.cut ??= 'own'; m.dye ??= 'none'; m.beard ??= 'none'; m.hat ??= 'none'; m.eyes ??= 'none'; return m; }

  // ---------- wearing it ----------
  // what wardrobe.js has to build for one of them right now
  spec(k) {
    const g = this.g, L = g.player.leads[k], me = this.me(k), t = this.trying?.k === k ? this.trying : {}, w = g.state.streetJobs?.wear?.[k], suit = w && w.n === L.outfit && !t.fit, F = OUTFITS[k][t.fit ?? L.outfit] || OUTFITS[k][0], pick = (list, v) => list[v] || list.none || list.own;
    const cut = pick(CUTS[k], t.cut ?? me.cut), dye = pick(DYES[k], t.dye ?? me.dye), hat = pick(HAT, t.hat ?? me.hat), eyes = t.eyes ?? me.eyes, beard = pick(BEARDS, t.beard ?? me.beard), masked = g.state.rob?.worn === k, s = {};
    if (F.fit && !suit) { s.fit = F.fit; s.skin = F.skin || ''; } if (masked) return s; // under a ski mask there is only the face
    if (F.hood && !suit) { /* the hood is up */ } else if (hat.hat) { s.hat = hat.hat; if (k === 'gina') s.hair = CUTS.gina.pony.hair; /* tied back under it */ if (hat.c) s.hatC = hat.c; } else if (cut.hair) s.hair = cut.hair;
    if (dye.c) s.color = dye.c; if (k === 'dez' && beard.beard) s.beard = beard.beard; if (GLASS[eyes] && eyes !== 'none') s.glasses = eyes; return s;
  }
  // Bring one of them up to date. Parts that are still on their way arrive later: update() asks again.
  sync(k) {
    const g = this.g, L = g.player.leads[k], s = this.spec(k), key = JSON.stringify(s), o = (this.on[k] ||= { key: '{}', bad: null }); if (o.key === key && o.char === (o.char && L.ped.char)) return true;
    const miss = needs(s).filter((id) => !bodyOf(id)); if (miss.length) { if (o.bad !== key) for (const id of miss) needBody(id).then((b) => { if (!b) o.bad = key; }); return false; }
    const old = o.made; let made = null; if (key !== '{}') { try { made = tailor(L.look.body, s); } catch (e) { console.error('looks', e); o.key = key; return false; } } // rather yesterday's shirt than no shirt
    if (made) L.look.made = made; else delete L.look.made; o.key = key; o.made = made; this.recast(L, k); o.char = made ? L.ped.char : null; if (old) { forgetBody(old.id); for (const q of old.junk) q.dispose(); } return true;
  }
  // a new body for the same person, in the same place and doing the same thing
  recast(L, k) {
    const g = this.g, P = g.player, p = L.ped, old = p.char, c = new Character(L.look), a = old.root, b = c.root; b.position.copy(a.position); b.rotation.copy(a.rotation); b.visible = a.visible; (a.parent || g.scene).add(b); a.removeFromParent();
    old.hold(null); old.dispose(); p.char = c; p.pos = b.position; if (k === P.active) P.setWeapon(P.weapon);
    const s = this.seat; if (s && k === P.active) c.pose(0.6, s.anim, 0, {}); else c.pose(0.3, 'idle', 0, {}); b.updateMatrixWorld(true);
  }
  // a new face or new clothes: the description on the radio no longer fits
  unknown(what) { const h = this.g.police.heat; if (!h.outfit && !h.appearance) return; delete h.outfit; delete h.appearance; this.g.toast(what === 'outfit' ? 'New look: <b>outfit</b> heat cleared.' : 'New haircut. <b>You don\'t match the description</b> any more.'); }

  // ---------- the rooms ----------
  room(r) {
    const id = r.door.id, g = this.g, drop = (word) => { const i = r.spots.findIndex((s) => { try { return s.opts()[0]?.[0].startsWith(word); } catch { return false; } }); return i < 0 ? null : r.spots.splice(i, 1)[0]; };
    if (id === 'clothes') { drop('Try on'); const open = () => g.missions.active ? [] : [['Look through the racks', () => this.open('shop')]]; for (const [x, z, q] of [[0, -2.6, 1.9], [-1.7, 0.5, 1.2], [1.7, 0.5, 1.2]]) r.spot(x, z, q, open); return; }
    let s = drop('Change into'); if (s) s = [s.x, s.z - OZ, s.r]; else if (id === 'safeDez' || id === 'safeGina') { const [x, z] = id === 'safeGina' ? [0.1, -4.2] : [-0.1, -4.45]; this.closet(r, x, z); s = [x, z + 0.95, 1.1]; }
    if (s) r.spot(s[0], s[1], s[2], () => g.missions.active ? [] : [['Open the closet', () => this.open('home')]]);
  }
  closet(r, x, z) { r.box('vc', 1.3, 2.05, 0.55, '#5a3d28', x, 0, z); for (const s of [-1, 1]) { r.box('vc', 0.6, 1.9, 0.03, '#75523a', x + s * 0.31, 0.08, z + 0.28); r.box('vc', 0.46, 1.6, 0.02, '#694832', x + s * 0.31, 0.23, z + 0.295); r.ball('gold', 0.022, '#e2c070', x + s * 0.06, 1.02, z + 0.31); } r.solid(x, z, 1.3, 0.55, 2.05); }
  shop(r) {
    r.size(8.4, 8, 3.1, { wall: '#d9d5c8', rail: '#23463f', floor: 'check', tile: 2.2, lamp: 'panel', light: [1, 0.95, 0.86], windows: [[2.5, 2.2]], door: -1.4, glassDoor: true, trim: '#efe9dc', doorC: '#7a1c1f', bright: 1.1 });
    const w = 4.2, d = 4, X = w - 1.75; this.chairs = [-2.3, 0.1].map((z) => ({ x: X, z })); // the chairs look at the mirrors on the right-hand wall
    r.box('wood', 0.42, 0.05, 5.6, '#3a2a1e', w - 0.22, 0.86, -1.1); r.box('wood', 0.38, 0.62, 5.5, '#23463f', w - 0.2, 0.24, -1.1); r.solid(w - 0.22, -1.1, 0.44, 5.6, 0.9);
    for (const c of this.chairs) {
      r.box('wood', 0.05, 1.32, 1.42, '#3a2a1e', w - 0.03, 1.1, c.z); r.box('metal', 0.055, 1.2, 1.3, '#cfd9dc', w - 0.032, 1.16, c.z); for (const s of [-1, 1]) r.box('glow', 0.05, 1.1, 0.06, '#fff3da', w - 0.05, 1.2, c.z + s * 0.8);
      for (const [q, h, col] of [[-0.5, 0.2, '#3f8a8f'], [-0.4, 0.16, '#e9e4d6'], [0.36, 0.22, '#b5472f'], [0.47, 0.17, '#d9b56a']]) r.cyl('glassy', 0.032, 0.036, h, col, w - 0.22, 0.91, c.z + q, 10); r.cyl('vc', 0.04, 0.04, 0.16, '#5fa8a6', w - 0.24, 0.91, c.z - 0.2, 12); r.box('vc', 0.2, 0.05, 0.3, '#efeae0', w - 0.22, 0.91, c.z + 0.1);
      r.lights.push({ x: w - 0.75, y: 1.85, z: OZ + c.z, c: [1, 0.93, 0.82], k: 5 }); this.chair(r, c.x, c.z);
    }
    for (let i = 0; i < 4; i++) { const z = 2.1; r.chair(-w + 0.35, z - i * 0.62, Math.PI / 2, '#7a1c1f'); } r.table(-w + 0.4, 2.85, 0.5, 0.5, '#3a2a1e', 0.45); r.box('vc', 0.24, 0.02, 0.3, '#b03a2a', -w + 0.4, 0.45, 2.85, 0.3); r.box('vc', 0.24, 0.02, 0.3, '#3a5d8f', -w + 0.42, 0.47, 2.83, -0.2);
    r.counter(-w + 0.75, -d + 1.1, 0.7, 1.5, '#3a2a1e', '#23463f'); r.register(-w + 0.75, -d + 0.95, Math.PI / 2); r.plant(-w + 0.45, d - 0.45, 0.9); for (const [z, a] of [[0.9, 0.9], [-0.4, 0.7]]) r.picture(-w + 0.04, 1.8, z, Math.PI / 2, a, 0.6);
    r.sign('', 2.3, 1.1, -0.6, 1.95, -d + 0.03, 0, { bg: '#1d2f2b', fg: '#f1ece0', lines: ['Haircuts 30 and up', 'Beards 25', 'Color 60 and up', 'No Dallas talk'], size: 52 });
    // the pole, inside the window
    r.cyl('metal', 0.09, 0.09, 0.1, '#c9ccd1', -w + 1.8, 1.0, d - 0.25); for (let i = 0; i < 12; i++) r.cyl('vc', 0.07, 0.07, 0.06, ['#b3221c', '#f4f1e8', '#22448c', '#f4f1e8'][i % 4], -w + 1.8, 1.1 + i * 0.06, d - 0.25, 12); r.cyl('metal', 0.09, 0.09, 0.1, '#c9ccd1', -w + 1.8, 1.82, d - 0.25); r.cyl('metal', 0.03, 0.03, 1.0, '#8d9196', -w + 1.8, 0, d - 0.25);
    const at = this.stand(0), man = this.man = r.person('civ', at.x, at.z, at.h, 'idle', { staff: 1, look: { cast: null, body: 'Male_Adult_07', female: false, tintShirt: '#e8e4d8', tintPants: null } }); man.name = 'Vince'; man.reactTo = null;
    if (R() < 0.6) r.person('civ', -w + 0.42, 2.1 - 0.62, Math.PI / 2, 'sit', { look: { female: false } });
    for (const [i, c] of this.chairs.entries()) if (!i) r.spot(c.x - 0.9, c.z, 1.25, () => this.g.missions.active || man.dead || man.down > 0 || man.state === 'flee' ? [] : [['Take a seat', () => this.open('barber')]]);
  }
  stand(i, work) { const c = this.chairs[i]; return work ? { x: c.x - 0.5, z: c.z + 0.44, h: Math.PI / 2 + 0.72 } : { x: c.x - 0.35, z: c.z + 1.05, h: Math.PI / 2 + 1.7 }; }
  // a proper barber chair: steel pedestal, footrest, leather back and arms, facing +x
  chair(r, x, z) {
    r.cyl('metal', 0.3, 0.33, 0.05, '#b9bcc2', x, 0, z, 24); r.cyl('metal', 0.07, 0.09, 0.38, '#c9ccd1', x, 0.05, z, 14);
    r.at(x, z, Math.PI / 2, (b) => { const L = '#5c1a1c'; b('metal', 0.5, 0.05, 0.5, '#9a9ea4', 0, 0.42, 0); b('vc', 0.52, 0.11, 0.52, L, 0, 0.47, 0.02); b('vc', 0.5, 0.52, 0.1, L, 0, 0.58, -0.29); b('metal', 0.54, 0.05, 0.03, '#c9ccd1', 0, 1.1, -0.3); for (const s of [-1, 1]) { b('metal', 0.05, 0.24, 0.05, '#c9ccd1', s * 0.31, 0.47, -0.16); b('metal', 0.05, 0.24, 0.05, '#c9ccd1', s * 0.31, 0.47, 0.16); b('vc', 0.08, 0.06, 0.46, L, s * 0.31, 0.71, 0); b('metal', 0.03, 0.03, 0.42, '#b9bcc2', s * 0.16, 0.3, 0.4); } b('metal', 0.42, 0.03, 0.16, '#b9bcc2', 0, 0.19, 0.62); });
    r.solid(x + 0.12, z, 0.95, 0.62, 1.1);
  }

  // ---------- the menu ----------
  open(kind) {
    const g = this.g, P = g.player, a = { kind: 'looks', where: kind, t: 0, turn: 0, update: (dt) => this.run(dt), end: () => this.end() }; if (g._fade || P.vehicle || !g.interact.begin(a)) return; this.act = a; this.trying = { k: P.active }; P.setWeapon('fists'); P.endGesture(); P.control = 'looks'; a.back = { x: P.pos.x, z: P.pos.z, h: P.ped.h };
    for (const id of new Set((kind === 'barber' ? [...Object.values(CUTS[P.active]), ...(P.active === 'dez' ? Object.values(BEARDS) : [])] : []).flatMap((o) => [o.hair, o.beard]).filter(Boolean))) needBody(id);
    g.fade(() => { if (this.act !== a) return; this.sit(a); });
  }
  sit(a) {
    const g = this.g, P = g.player, p = P.ped; g.input.wantLock = false; g.input.unlock(); g.hud.prompt('');
    if (a.where === 'barber') { const c = this.chairs[0]; this.seat = { anim: 'barberchair', x: c.x + 0.02, y: 0.13, z: OZ + c.z, h: Math.PI / 2 }; const m = this.man; m.state = 'script'; m.scriptAnim = 'idle'; m.scriptSpeed = 0; m.char.hold(scissors()); this.place(m, this.stand(0)); a.line = 0; g.hud.subtitle(`<b>Vince:</b> ${R.pick(P.active === 'gina' ? ['Sit, sit. What are we doin\' today?', 'Hey, hon. Same as always or you feelin\' brave?'] : ['Sit down, let me look at this. Alright. I seen worse.', 'What are we doin\'? And don\'t say "surprise me".'])}`, 3); }
    else { const r = g.interiors.room, w = a.where === 'shop' ? { x: 0, z: 1.55, h: 0 } : this.space(r); this.seat = { anim: 'idle', x: w.x, y: 0, z: OZ + w.z, h: w.h }; }
    P.pos.set(this.seat.x, this.seat.y, this.seat.z); p.h = p.char.root.rotation.y = this.seat.h; if (P.vel) P.vel.x = P.vel.z = 0; p.char.pose(0.6, this.seat.anim, 0, {}); a.look = null; a.path = [this.root(a)]; a.at = [0];
    a.box = el(); a.box.id = 'looks'; const hud = document.getElementById('hud'); hud.append(a.box); hud.classList.add('dressing'); g.camRig.update = (dt) => this.camera(a, dt); this.draw();
  }
  // somewhere in front of the closet with room for the camera
  space(r) { const s = r.spots.find((q) => { const o = q.opts(); return o[0]?.[0] === 'Open the closet'; }) || { x: 0, z: OZ }; return { x: s.x, z: s.z - OZ + 0.15, h: 0 }; }
  place(m, q) { m.setPos(q.x, OZ + q.z, q.h); m.pos.y = 0; m.home = { x: q.x, z: OZ + q.z }; }
  end() {
    const g = this.g, P = g.player, a = this.act; if (!a) return; this.act = null; this.trying = null; a.box?.remove(); document.getElementById('hud').classList.remove('dressing'); delete g.camRig.update; const sat = this.seat; this.seat = null; g.input.wantLock = true;
    if (g.inside && sat) { P.pos.set(a.back.x, 0, a.back.z); P.ped.h = P.ped.char.root.rotation.y = a.back.h; g.camRig.yaw = a.back.h + Math.PI; g.camRig.pitch = 0.2; g.camRig.dist = 2.4; g.camRig.eye = undefined; }
    const m = this.man; if (a.where === 'barber' && m && !m.dead && !m.removed) { m.char.hold(null); if (sat && m.state === 'script') { m.state = 'crowd'; this.place(m, this.stand(0)); m.roomH = this.stand(0).h; } }
    this.sync(P.active);
  }
  leave() { const g = this.g, a = this.act; if (!a || g._fade) return; a.done = true; a.box?.remove(); g.fade(() => { if (this.act === a) { g.interact.endAct(); if (a.bought) { g.player.act('settle', 1.5); g.save(true); } } }); }
  back() { const a = this.act; if (!a || a.busy || a.done) return; if (a.path.length > 1) { a.path.pop(); a.at.pop(); this.trying = { k: this.g.player.active }; this.draw(); this.want = 0.05; } else this.leave(); }
  // pages: { n, rows: [{ n, r: right-hand text, go, try: what to show while it is selected, close: look at the face }] }
  root(a) {
    const k = this.g.player.active, page = (n, make, close) => ({ n, r: '', go: () => { const rows = make(), at = Math.max(0, rows.findIndex((q) => q.on)); a.path.push({ n, make, rows, close }); a.at.push(at); this.pick(); } });
    if (a.where === 'barber') return { n: 'Two Bits Barber Shop', close: true, rows: [page('Haircut', () => this.list('cut', CUTS[k]), true), page('Color', () => this.list('dye', DYES[k]), true), ...(k === 'dez' ? [page('Beard', () => this.list('beard', BEARDS), true)] : []), { n: 'Done', r: '', go: () => this.leave() }] };
    return { n: a.where === 'shop' ? 'Walnut St Threads' : 'Closet', rows: [page('Outfits', () => this.list('fit', OUTFITS[k])), page('Hats', () => this.list('hat', HAT), true), page('Glasses', () => this.list('eyes', GLASS), true), { n: 'Done', r: '', go: () => this.leave() }] };
  }
  list(what, items) {
    const g = this.g, P = g.player, me = this.me(), shop = this.act.where === 'shop', kept = { fit: me.fits, hat: me.hats, eyes: me.glass }[what], out = [];
    for (const id in items) {
      const o = items[id], key = what === 'fit' ? +id : id, on = (what === 'fit' ? P.lead.outfit : me[what]) === key, have = !o.p || kept?.includes(key); if (kept && !have && !shop) continue;
      out.push({ n: o.n, on, r: on ? (this.act.where === 'barber' ? 'Now' : 'Wearing') : have ? (key === 'none' ? '' : kept && shop ? 'Owned' : what === 'dye' || what === 'cut' || what === 'beard' ? 'Free' : '') : fmtMoney(o.p), try: { [what]: key }, go: () => this.take(what, key, o, have) });
    }
    return out;
  }
  take(what, key, o, have) {
    const g = this.g, P = g.player, a = this.act, me = this.me(), s = g.state; if ((what === 'fit' ? P.lead.outfit : me[what]) === key) return this.say('Already wearing it.');
    const pay = have ? 0 : o.p; if (s.cash < pay) return this.say(`You need ${fmtMoney(pay)} in cash.`); const miss = needs(this.spec(P.active)).some((id) => !bodyOf(id)); if (miss) return this.say('One second.'); if (pay) { s.cash -= pay; g.audio.cash(); } a.bought = true;
    const set = () => { this.trying = { k: P.active }; if (what === 'fit') { if (!me.fits.includes(key)) me.fits.push(key); g.changeOutfit(key, true); } else { me[what] = key; if (what === 'hat' && key !== 'none' && !me.hats.includes(key)) me.hats.push(key); if (what === 'eyes' && key !== 'none' && !me.glass.includes(key)) me.glass.push(key); this.sync(P.active); this.unknown(a.where === 'barber' ? 'hair' : 'outfit'); } };
    if (a.where !== 'barber') { set(); if (what === 'fit') a.play = ['settle', 1.5]; this.refresh(); g.save(true); return; }
    // back to how you came in, and then he goes to work on it
    this.trying = { k: P.active }; this.sync(P.active); a.busy = { t: 0, set, snip: 0.4 }; if (me.hat !== 'none') { me.hat = 'none'; this.sync(P.active); } a.box.classList.add('off'); g.hud.subtitle(`<b>Vince:</b> ${R.pick(['Head down. Don\'t move, I ain\'t a surgeon.', 'Hold still. So the Birds, huh?', 'Chin up. No, the other up.'])}`, 2.6);
  }
  say(t) { const a = this.act; a.note = t; a.noteT = 2; this.draw(); this.g.audio.ui?.(); }
  refresh() { const a = this.act, p = a.path.at(-1); if (p.make) p.rows = p.make(); this.draw(); }
  pick() { const a = this.act, p = a.path.at(-1), row = p.rows[a.at.at(-1)]; this.trying = { k: this.g.player.active, ...row?.try, ...(row?.try && a.where === 'barber' ? { hat: 'none' } : {}) }; this.want = 0.16; this.draw(); }
  move(d) { const a = this.act, n = a.path.at(-1).rows.length; a.at[a.at.length - 1] = (a.at.at(-1) + d + n) % n; a.note = ''; this.pick(); }
  draw() {
    const a = this.act, g = this.g; if (!a?.box) return; const p = a.path.at(-1), i = a.at.at(-1); a.box.replaceChildren(); a.box.append(el('head', `${p.n}<span>${fmtMoney(g.state.cash)} cash</span>`)); const rows = el('rows');
    p.rows.forEach((r, j) => { const q = el('row' + (j === i ? ' sel' : ''), `<span>${r.n}</span><em>${r.r}</em>`); q.onclick = () => { if (a.busy) return; if (a.at.at(-1) === j) r.go(); else { a.at[a.at.length - 1] = j; this.pick(); } }; rows.append(q); }); a.box.append(rows); if (a.note) a.box.append(el('note', a.note)); a.box.append(el('keys', '<kbd>W</kbd><kbd>S</kbd>Choose <kbd>E</kbd>Select <kbd>A</kbd><kbd>D</kbd>Turn <kbd>F</kbd>Back')); rows.children[i]?.scrollIntoView({ block: 'nearest' });
  }

  run(dt) {
    const g = this.g, P = g.player, a = this.act, inp = g.input, s = this.seat; if (!a) return; if (!s) { P.ped.char.pose(dt, 'idle', 0, {}); return; } if (!g.inside || P.vehicle) return g.interact.endAct();
    a.t += dt; if (a.play && (a.play[1] -= dt) <= 0) a.play = null; if (a.noteT > 0 && (a.noteT -= dt) <= 0) { a.note = ''; this.draw(); }
    P.pos.set(s.x, s.y, s.z); const turn = a.where === 'barber' ? 0 : a.turn; P.ped.h = P.ped.char.root.rotation.y = s.h + turn; P.ped.char.pose(dt, a.play ? a.play[0] : s.anim, 0, {}); if (a.where === 'barber') this.work(a, dt);
    if (this.want > 0 && (this.want -= dt) <= 0) { if (!this.sync(P.active)) this.want = 0.15; }
    if (a.busy || a.done || g._fade || g.phone.open) return; const q = (inp.keys.has('KeyD') || inp.keys.has('ArrowRight') ? 1 : 0) - (inp.keys.has('KeyA') || inp.keys.has('ArrowLeft') ? 1 : 0), m = inp.mouse; a.turn += q * dt * 2.2 + (m.l ? m.dx * 0.007 : 0); if (a.where === 'barber') a.turn = clamp(a.turn, -1.9, 1.9);
    if (inp.hit('ArrowDown', 'KeyS')) this.move(1); else if (inp.hit('ArrowUp', 'KeyW')) this.move(-1); else if (inp.hit('KeyE', 'Enter', 'NumpadEnter', 'Space')) { inp.pressed.delete('KeyE'); inp.pressed.delete('Space'); a.path.at(-1).rows[a.at.at(-1)]?.go(); } else if (inp.hit('KeyF', 'Backspace')) { inp.pressed.delete('KeyF'); this.back(); }
  }
  // the barber steps up to the chair, cuts, and steps back
  work(a, dt) {
    const g = this.g, m = this.man, b = a.busy, to = this.stand(0, !!b && b.t < 3), d = hyp(to.x - m.pos.x, OZ + to.z - m.pos.z), k = Math.min(d, dt * 1.1); if (m.dead || m.state !== 'script') { if (b) { b.set(); a.busy = null; } return g.interact.endAct(); }
    if (d > 0.03) { m.pos.x += (to.x - m.pos.x) / d * k; m.pos.z += (OZ + to.z - m.pos.z) / d * k; m.scriptAnim = 'walk'; m.scriptSpeed = 1; } else { m.scriptAnim = b ? 'barbercut' : 'idle'; m.scriptSpeed = 0; }
    m.h += Math.atan2(Math.sin(to.h - m.h), Math.cos(to.h - m.h)) * Math.min(1, dt * 8); m.char.root.rotation.y = m.h; if (!b) return;
    b.t += dt; if (b.t > 0.7 && b.t < 3 && (b.snip -= dt) <= 0) { b.snip = 0.16 + R() * 0.2; g.audio.burst?.({ dur: 0.025, freq: 5200, type: 'highpass', gain: 0.1 }); g.audio.burst?.({ dur: 0.02, freq: 3600, type: 'bandpass', q: 3, gain: 0.08 }); }
    if (b.set && b.t > 2.1) { b.set(); b.set = null; } if (b.t < 3.4) return; a.busy = null; a.box.classList.remove('off'); this.refresh(); g.save(true); g.hud.subtitle(`<b>Vince:</b> ${R.pick(['There. Now you look like you pay rent.', 'That\'s clean. Tell \'em Vince did it.', 'Beautiful. Don\'t sleep on it.', 'See? Nobody got hurt.'])}`, 2.6);
  }
  camera(a, dt) {
    const g = this.g, c = g.camera, P = g.player, s = this.seat, rig = g.camRig; if (!s) return; dt = Math.min(dt, 0.1); P.ped.char.root.visible = true; const face = a.path.at(-1).close, barber = a.where === 'barber', hd = P.ped.char.b.head.getWorldPosition(V), cutting = a.busy;
    const D = cutting ? 1.75 : face ? 1.05 : 3.1, up = cutting ? 0.1 : face ? 0.05 : 0.08, y = face ? hd.y + 0.08 : 0.92, w = s.h + (barber ? (cutting ? 1.05 : 0.32 + a.turn) : 0.25), first = !a.look; a.look ||= new THREE.Vector3(hd.x, y, hd.z); const k = first ? 99 : 5;
    a.look.set(damp(a.look.x, face || cutting ? hd.x : s.x, k, dt), damp(a.look.y, y, k, dt), damp(a.look.z, face || cutting ? hd.z : s.z, k, dt)); a.D = damp(a.D ?? D, D, k, dt); a.w = damp(a.w ?? w, w, k, dt); a.up = damp(a.up ?? up, up, k, dt);
    const fov = face || cutting ? 32 : 40; a.fov = damp(a.fov ?? fov, fov, k, dt); const half = Math.tan(a.fov * Math.PI / 360) * a.D * c.aspect, off = cutting ? 0 : half * Math.min(0.36, 330 / Math.max(500, innerWidth)), rx = Math.cos(a.w) * off, rz = -Math.sin(a.w) * off, r = g.interiors.room; // the person stands beside the menu
    c.position.set(clamp(a.look.x + Math.sin(a.w) * a.D - rx, -r.W / 2 + 0.12, r.W / 2 - 0.12), a.look.y + a.up * a.D, clamp(a.look.z + Math.cos(a.w) * a.D - rz, OZ - r.D / 2 + 0.12, OZ + r.D / 2 - 0.12)); c.lookAt(a.look.x - rx, a.look.y, a.look.z - rz); const real = hyp(c.position.x - a.look.x + rx, c.position.z - a.look.z + rz), wide = clamp(2 * Math.atan(Math.tan(a.fov * Math.PI / 360) * a.D / Math.max(0.6, real)) * 180 / Math.PI, a.fov, 62); if (Math.abs(c.fov - wide) > 0.01 || c.near !== 0.1) { c.fov = wide; // a small room: step back as far as the wall allows and open the lens
      c.near = 0.1; c.updateProjectionMatrix(); }
    rig.pos.copy(c.position); rig.look.copy(a.look); rig.fov = a.fov; rig.yaw = a.w;
  }

  // ---------- out on the street ----------
  update() {
    const g = this.g, P = g.player; if (g.police.state === 'none') this.slipped = false; if (P.dead || g._fade && !this.act) return;
    if (!this.trying) for (const k in P.leads) if (this.on[k]?.bad !== this.on[k]?.key || !this.on[k]) this.sync(k);
  }
  home(d) { const p = this.g.features.property; return d.id === 'safeDez' || d.id === 'safeGina' && this.g.player.ginaUnlocked || !!p?.owned?.(d.id?.replace(/^own_/, '')) && /^own_(rowhouse|loft|twin|apartment)/.test(d.id); }
  // Wanted, and nobody has seen you for a moment: change behind a door you know. It works once each time they come after you.
  onFoot() {
    const g = this.g, P = g.player, pol = g.police; if (!pol.stars || pol.stars > 3 || this.slipped || g.inside || g._fade || P.gesture?.lock || g.missions.active) return null; const d = g.interiors.near(P.pos.x, P.pos.z, 1.5); if (!d?.id) return null;
    const shop = d.id === 'clothes'; if (!shop && !this.home(d)) return null; if (pol.state === 'pursuit' || pol.unseenT < 3) return [['Not while they\'re watching', () => g.toast('Get out of sight first, then change.'), { first: true }]];
    const me = this.me(), list = OUTFITS[P.active], worn = P.lead.outfit, mine = me.fits.filter((n) => n !== worn && list[n]), fresh = list.map((o, n) => n).filter((n) => !me.fits.includes(n)).sort((a, b) => list[a].p - list[b].p)[0];
    const buy = shop && fresh !== undefined, n = buy ? fresh : mine[Math.floor(g.time) % Math.max(1, mine.length)]; if (n === undefined) return null; const cost = buy ? list[n].p : 0;
    return [[buy ? `Slip in and change (${fmtMoney(cost)})` : 'Slip in and change', () => {
      if (g.state.cash < cost) return g.toast('Not enough cash.'); g.fade(() => { g.state.cash -= cost; if (cost) g.audio.cash(); this.slipped = true; g.changeOutfit(n, true); pol.loseThem(); delete pol.heat.outfit; delete pol.heat.appearance; P.act('settle', 1.5); P.ped.h = Math.atan2(d.nx, d.nz); g.toast(`Different clothes, different person. <b>${list[n].n}</b>.`); });
    }, { first: true }]];
  }
  icons() { const d = this.door; return d ? (this.pin ||= [{ x: d.x, z: d.z, c: '#7fb0b8', t: 'B', small: true, label: 'Two Bits Barber Shop' }]) : null; }
  brief() { const me = this.me(), k = this.g.player.active; return [['Clothes and hair', `${me.fits.length} of ${OUTFITS[k].length} outfits. Barber at Two Bits, clothes at Walnut St Threads, closet at home`]]; }
}
const V = new THREE.Vector3();
