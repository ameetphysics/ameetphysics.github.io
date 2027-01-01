// Cheat codes. Backquote opens one line to type into (the game holds still meanwhile), or dial the same word on the phone's keypad.
import { Vehicle } from './vehicles.js';
import { Boat } from './boat.js';
import { WEAPONS } from './player.js';
import { openWater } from './river.js';
import { hyp } from './util.js';

// save: it helps you, so the save is marked as cheated. calm: not during a mission or an activity. toggle: on until you enter it again.
// run() returns what to say, or { no } when it can't be done right now.
const CODES = {
  wizwit: { what: 'Full health and armor', hint: 'How you order at Pops\'.', save: true, run: (c, P) => { P.health = P.armor = 100; const v = P.vehicle; if (v && !v.dead) { v.health = v.maxHealth ?? v.health; v.fireT = 0; } return 'Health and armor full.'; } },
  benjamin: { what: '$10,000 cash', hint: 'First name of the man on the hundred. He\'s buried at 5th and Arch.', save: true, run: (c) => { c.g.state.cash += 10000; c.g.audio?.cash?.(); return '$10,000 in your pocket.'; } },
  everyjawn: { what: 'Every weapon, full ammo', hint: 'All of it, in one Philly word. Every...', save: true, run: (c, P) => { for (const w in WEAPONS) { const W = WEAPONS[w], n = W.clip ? Math.max(60, W.clip * 10) : W.thrown ? 10 : 0; P.give(w, Math.max(0, n - (P.ammo[w] || 0))); } return 'Every weapon, loaded.'; } },
  brotherlylove: { what: 'Cops lose interest', hint: 'The city of...', save: true, run: (c) => { const p = c.g.police; if (!p.stars && !p.heatT) return { no: 'Nobody is looking for you.' }; p.clear(); p.heat = {}; p.heatT = 0; return 'The cops lost interest.'; } },
  bullies: { what: 'One more star', hint: 'Broad Street had a hockey team full of them.', run: (c) => { if (c.g.police.stars >= 6) return { no: 'Every cop in the city is already out.' }; c.g.police.addStar(1); return 'Somebody called it in.'; } },
  schuylkill: { what: 'Sports car', hint: 'The expressway nobody can spell.', save: true, run: (c) => c.car('sports') },
  nightowl: { what: 'City bus', hint: 'What runs after the El stops.', save: true, run: (c) => c.car('bus') },
  wheelie: { what: 'Motorcycle', hint: 'What the kids do up Broad Street on one wheel.', save: true, run: (c) => c.car('street') },
  downtheshore: { what: 'Speedboat, by the river', hint: 'Where everybody is in August.', save: true, run: (c, P) => c.boat(P) },
  noreaster: { what: 'Rain on or off', hint: 'The storm that sells out all the milk and bread.', run: (c) => { const e = c.g.env, wet = e.rainTarget > 0; e.rainTarget = wet ? 0 : 1; e.weatherTimer = 600; return wet ? 'It\'s clearing up.' : 'Here comes the rain.'; } },
  afterhours: { what: 'Night or morning', hint: 'The kind of club that opens when the bars close.', calm: true, run: (c) => { const e = c.g.env, day = e.hour >= 6 && e.hour < 20; e.setHour(day ? 23 : 8); return day ? 'It\'s 11 at night.' : 'It\'s 8 in the morning.'; } },
  boulevard: { what: 'Slow motion', hint: 'Roosevelt has one. Twelve lanes, nobody moving.', save: true, toggle: true },
  doubledutch: { what: 'Super jump', hint: 'Two ropes on the sidewalk.', save: true, toggle: true },
  broadstreetrun: { what: 'Fast sprint, no tiring', hint: 'Ten miles, first Sunday in May.', save: true, toggle: true },
  planetarium: { what: 'Moon gravity', hint: 'The dark room at the science museum on the Parkway.', toggle: true },
  citywide: { what: 'Drunk camera', hint: 'A shot and a beer, one price.', toggle: true },
  bluehorizon: { what: 'Explosive punches', hint: 'The old boxing hall on North Broad.', save: true, toggle: true },
  boosanta: { what: 'The crowd turns on you', hint: 'What the football crowd did in \'68, with snowballs.', calm: true, run: (c, P) => c.riot(P) },
};
const NAMES = Object.keys(CODES), KEYS = ['abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz'];
const dial = (w) => [...w].map((l) => KEYS.findIndex((k) => k.includes(l)) + 2).join(''), NUMBERS = Object.fromEntries(NAMES.map((n) => [dial(n), n]));
const MOON = 5, SOFT = -6.9; // gravity on the moon (the street has 15), and a landing speed that doesn't hurt

export class Cheats {
  constructor(G) {
    this.g = G; this.on = {}; this.text = ''; this.t = 0; this.spawned = []; this.down = new Set();
    // first in line for the keyboard: while the line is open nothing else hears a key, and a key still held when it closes doesn't count
    addEventListener('keydown', (e) => {
      if (this.isOpen) this.key(e); else if (this.down.has(e.code) && e.repeat) { /* still held from typing */ } else if (e.code === 'Backquote' && !e.repeat && this.can()) this.open(); else return;
      e.preventDefault(); e.stopImmediatePropagation(); this.down.add(e.code);
    }, true);
    addEventListener('keyup', (e) => this.down.delete(e.code), true);
    addEventListener('mousedown', (e) => { if (this.isOpen) { e.preventDefault(); e.stopImmediatePropagation(); this.close(); } }, true);
    G.events.on('punched', (t) => { if (this.active('bluehorizon')) this.blast(t); });
    G.events.on('lifeEnd', () => this.reset());
    const rig = G.camRig, was = rig.update.bind(rig); rig.update = (dt, ...a) => { was(dt, ...a); if (this.active('citywide')) { const t = this.t += dt; rig.cam.rotateZ(Math.sin(t * 0.9) * 0.075 + Math.sin(t * 0.37) * 0.05); rig.cam.rotateX(Math.sin(t * 1.3) * 0.012); } };
  }
  can() { const G = this.g; return !G.paused && !G.photo && !G.lost && !G._fade && !G.player.dead && !G.ui.blocking && !document.getElementById('loader'); }
  active(k) { return !!this.on[k] && !this.g.interact.act; } // a timed activity or a card game is played straight
  get found() { return (this.g.state.cheats ??= { found: [] }).found; }

  // ---------- the line ----------
  open(text = '') {
    const G = this.g; if (G.phone.open) G.phone.toggle();
    if (!this.el) {
      // the mouse stays captured while you type, so Esc releases it before the page hears the key (added this late so the pause menu's own check goes first)
      document.addEventListener('pointerlockchange', () => { if (this.isOpen && !document.pointerLockElement) { this.close(); G.toast('Click to look around.'); } });
      this.el = document.createElement('div'); this.el.id = 'cheat-line'; document.body.appendChild(this.el);
      this.el.style.cssText = 'position:fixed;left:50%;bottom:168px;transform:translateX(-50%);z-index:20;min-width:330px;max-width:min(420px,80vw);padding:9px 16px 11px;border-radius:4px;background:var(--plate);color:#fff;font:400 18px/1.3 var(--f)';
      this.el.innerHTML = '<div style="font-size:24px;font-weight:600;min-height:31px;letter-spacing:.02em"></div><div style="opacity:.8"></div>';
    }
    // the same hold as the pause menu, without the menu
    this.isOpen = true; this.sure = null; this.text = text; G.paused = G.ui.blocking = G.input.menu = true; G.input.keys.clear(); G.input.pressed.clear(); G.input.mouse.l = G.input.mouse.r = false; G.audio.hush(true); this.el.hidden = false; this.say('Type a code or its phone number, then Enter.');
  }
  close() { const G = this.g; if (!this.isOpen) return; this.isOpen = false; this.el.hidden = true; G.paused = G.ui.blocking = G.input.menu = false; G.input.keys.clear(); G.audio.hush(false); if (!document.pointerLockElement) G.input.lock(); }
  say(msg) { this.msg = msg; this.el.children[0].textContent = this.text + '_'; this.el.children[1].textContent = msg; }
  key(e) {
    const c = e.code; if (e.ctrlKey || e.metaKey) return;
    if (c === 'Escape' || c === 'Backquote' && !e.repeat) return this.close();
    if ((c === 'Enter' || c === 'NumpadEnter') && !e.repeat) return this.text ? this.enter(this.text) : this.close();
    if (c === 'Backspace') this.text = this.text.slice(0, -1); else if (/^[a-z0-9]$/i.test(e.key) && this.text.length < 20) this.text += e.key.toLowerCase(); else return;
    this.sure = null; this.say('');
  }
  enter(text) {
    const k = CODES[text] ? text : NUMBERS[text], C = CODES[k]; if (!C) { this.text = ''; return this.say(/^\d+$/.test(text) ? 'That number is not in service.' : 'Never heard of it.'); }
    const no = this.refuse(k); if (no) return this.say(no);
    if (C.save && !this.g.state.cheated && this.sure !== k) { this.sure = k; return this.say(`${C.what}. This marks your save as cheated for good. Enter again to go ahead.`); }
    const r = this.use(k); if (r.no) this.say(r.no); else this.close();
  }
  refuse(k) { const G = this.g, C = CODES[k]; if (G.missions.active && (C.calm || C.toggle)) return 'Not in the middle of a job.'; if (G.interact.act && (C.calm || C.toggle)) return 'Finish what you\'re doing first.'; return null; }
  use(k) {
    const G = this.g, C = CODES[k]; let r;
    if (C.toggle) { const on = this.on[k] = !this.on[k]; if (!on) this.off(k); r = `${C.what} ${on ? 'on' : 'off'}.`; } else r = C.run(this, G.player);
    if (r.no) return r;
    if (C.save) G.state.cheated = true; if (!this.found.includes(k)) this.found.push(k); G.toast(r); return {};
  }
  off(k) { delete this.on[k]; const G = this.g; if (k === 'boulevard' && this.slow) { this.slow = false; if (G.slowT <= 0) G.timeScale = 1; } }
  reset() { for (const k in this.on) this.off(k); }

  // ---------- what they do ----------
  car(type) {
    const G = this.g, P = G.player; if (G.inside) return { no: 'Step outside first.' }; if (this.full()) return { no: 'That\'s enough for one block. Move on first.' };
    const v = new Vehicle(type), at = G.carSpot(v, P.pos); if (!at) { v.T.bike || v.body.geometry.dispose(); return { no: 'No room here. Try a street.' }; }
    v.place(at.x, at.z, at.h); v.mode = 'parked'; v.locked = false; v.alarm = false; v.fuel = v.fuelMax; G.addVehicle(v); G.traffic.adopt(v); this.spawned.push(v); return `${v.T.name}, parked next to you.`;
  }
  boat(P) {
    const G = this.g, W = G.features.water, p = P.pos; if (G.inside) return { no: 'Step outside first.' }; if (this.full()) return { no: 'That\'s enough for one dock. Move on first.' };
    // north and south along the bank, with water under the whole hull and nothing else afloat there
    const clear = (x, z) => { for (let a = -5.5; a <= 5.5; a += 2.2) for (const b of [-2.6, 0, 2.6]) if (!openWater(x + b, z + a) || G.colliders.query(x + b, z + a, 0.5).some((o) => (o.y0 ?? -1) < 1 && o.kind !== 'water')) return false; return !W.boats.some((o) => hyp(o.x - x, o.z - z) < o.T.L / 2 + 6) && hyp(x - p.x, z - p.z) > 4; };
    for (let r = 4; r <= 30; r += 2) for (let k = 0; k < 16; k++) { const a = k / 8 * Math.PI, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!clear(x, z)) continue; const b = new Boat('speedboat'); b.place(x, z, 0); b.moor = { x, z, h: 0 }; W.add(b); this.spawned.push(b); return `${b.T.name}, on the water next to you.`; }
    return { no: 'Get closer to open water.' };
  }
  full() { const G = this.g; this.spawned = this.spawned.filter((v) => !v.dead && G.vehicles.includes(v) && hyp(v.x - G.player.pos.x, v.z - G.player.pos.z) < 80); return this.spawned.length > 3; }
  riot(P) {
    if (this.g.inside) return { no: 'Step outside first.' }; const p = P.pos, d = (o) => hyp(o.pos.x - p.x, o.pos.z - p.z);
    const L = this.g.peds.list.filter((o) => !o.dead && !o.keep && !o.bench && !o.lying && !o.inVehicle && !o.afloat && (o.role === 'civ' || o.role === 'tourist') && (o.state === 'walk' || o.state === 'crowd') && d(o) < 45).sort((a, b) => d(a) - d(b)).slice(0, 12);
    if (!L.length) return { no: 'Nobody around to get mad.' }; for (const o of L) { o.state = 'fight'; o.target = P.ped; } this.g.bark(L[0], 'angry'); return 'Now you did it.';
  }
  blast(t) {
    const G = this.g, me = G.player.ped, { x, y, z } = t.pos; G.fx.explosion(x, y, z); G.audio?.explosion?.(x, z);
    for (const p of [...G.peds.list, ...G.police.cops]) { const d = hyp(p.pos.x - x, p.pos.z - z); if (d < 5 && !p.dead && !p.inVehicle) p.hurt(p === t ? 200 : 120 - d * 20, me, 'boom'); }
    for (const v of G.vehicles) { const d = hyp(v.x - x, v.z - z); if (d < 5 && v !== G.player.vehicle) { v.damage((5 - d) * 50, me); if (v.mode === 'traffic') G.traffic.disrupt(v); } }
    G.peds.alarm(x, z, 60, 1);
  }
  // called by the player's walk while sprinting: V is the velocity for this step
  run(V, dt) {
    if (!this.active('broadstreetrun')) return; const s = hyp(V.x, V.z); this.g.player.stamina = 100; if (s < 5) { this.pace = s; return; }
    this.pace = Math.min(12.5, Math.max(this.pace || 0, s) + 8 * dt); V.x *= this.pace / s; V.z *= this.pace / s;
  }
  update(dt) {
    const G = this.g, P = G.player; let any = false; for (const k in this.on) { any = true; break; } if (!any) return;
    if (G.missions.active) { this.reset(); G.toast('Cheats are off for this job.'); return; }
    if (this.active('boulevard')) { if (G.slowT <= 0) { G.timeScale = 0.45; this.slow = true; } } else if (this.slow) { this.slow = false; if (G.slowT <= 0) G.timeScale = 1; }
    if (this.active('citywide') && !P.aiming) G.camRig.yaw += Math.sin(this.t * 0.7) * 0.14 * dt; // you drift off your line
    const moon = this.active('planetarium'), hop = this.active('doubledutch');
    if (moon) for (const p of G.peds.list) if (p.lying && p.kvy > -4 && p.kvy !== 0) p.kvy += (15 - MOON) * dt; // whoever gets hit floats too
    const up = !P.vehicle && !P.onGround && !P.control && !P.dead && !(P.downT > 0); if (!up || !(moon || hop)) { this.air = up; return; }
    if (hop && !this.air && P.vy > 3) P.vy = moon ? 8.5 : 11.4; this.air = true;
    if (moon) P.vy += (15 - MOON) * dt; P.vy = Math.max(P.vy, SOFT);
    // roofs don't hold you, so a building stays solid however high you are
    const p = P.ped.pos; for (const b of G.colliders.query(p.x, p.z, 1)) {
      if (b.kind === 'water' || (b.y0 ?? 0) > 2 || !(b.h > 1.2) || Math.min(b.x1 - b.x0, b.z1 - b.z0) < 2) continue; const l = p.x - b.x0 + 0.32, r = b.x1 + 0.32 - p.x, n = p.z - b.z0 + 0.32, s = b.z1 + 0.32 - p.z, m = Math.min(l, r, n, s); if (m <= 0) continue;
      if (m === l) p.x -= l; else if (m === r) p.x += r; else if (m === n) p.z -= n; else p.z += s;
    }
  }

  // ---------- the phone keypad lists what you found, and a clue for the rest ----------
  apps() {
    return [{ n: 'Keypad', c: '#4a5560', i: [6, 12, 18].map((y) => [6, 12, 18].map((x) => `<circle cx="${x}" cy="${y}" r="1.6"/>`).join('')).join(''),
      items: () => {
        queueMicrotask(() => document.querySelector('#phone .ph-item.sel')?.scrollIntoView({ block: 'nearest' })); const F = this.found;
        return [['Dial a number', 'Or press ` and type it'], ...F.map((k) => [k, `${CODES[k].what}${this.on[k] ? ' (on)' : ''}<br>${dial(k)}`]), ...NAMES.filter((k) => !F.includes(k)).map((k) => [`${k.length} letters`, CODES[k].hint])];
      },
      use: (i) => { const k = this.found[i - 1]; if (!i || k) this.open(k || ''); if (k) this.enter(k); } }];
  }
  stats() { return this.found.length ? [['Cheat codes found', `${this.found.length} of ${NAMES.length}${this.g.state.cheated ? ' (used on this save)' : ''}`]] : []; }
  controls() { return [['`', 'Enter a cheat code']]; }
}
