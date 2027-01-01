// Story missions (chapters 1–2 slice), side activities, shops, food, collectibles and NPC dialogue.
import * as THREE from 'three';
import { POI, ATMS, blockRect, route } from './map.js';
import { Vehicle } from './vehicles.js';
import { R, fmtMoney, clamp, angDiff, hyp } from './util.js';

const near = (a, x, z, r) => hyp(a.x - x, a.z - z) < r;
const STEAK = { x: 326, z: 716 };

// ---------------- mission definitions ----------------
const MISSIONS = [
  {
    id: 'witwiz', title: "Wit' Wiz", giver: 'Pops', letter: 'P', color: '#ffe14d', x: STEAK.x, z: STEAK.z, chapter: 1,
    brief: 'Pops needs three cheesesteak orders delivered across town while they are still hot.',
    *run(c) {
      yield* c.say('Pops', "Dez! The delivery kid quit on me. Three orders, still hot. Don't make me regret this, jawn.", 4);
      const car = c.car('compact', 334, 705.5, Math.PI / 2, { color: '#c8201e', free: true, sign: "POPS' STEAKS" });
      c.obj('Get in Pops\' <b>delivery car</b>.'); c.mark(car.x, car.z);
      yield c.until(() => c.g.player.vehicle === car);
      c.timer(270, 'The steaks went cold.'); c.failIf(() => car.dead, 'You wrecked the delivery car.');
      const stops = [{ x: 150, z: 436, who: 'the hoopers at <b>Seger Park</b>', line: ['Hooper', 'Finally! We been ballin\' on empty stomachs.'] }, { x: 150, z: -703, who: "a student at <b>Richie's Cafe</b> by Temple", line: ['Student', 'Midterms tomorrow. This steak is my whole study plan.'] }, { x: -43, z: -24, who: 'a couple at <b>LOVE Park</b>', line: ['Tourist', 'Our first real Philly cheesesteak! Take our picture?'] }];
      let tips = 0;
      for (const [i, s] of stops.entries()) {
        c.obj(`Deliver order ${i + 1}/3 to ${s.who}.`); c.mark(s.x, s.z);
        yield c.until(() => near(c.g.player.pos, s.x, s.z, 9) && car.speed < 2);
        const tip = Math.round(40 * clamp(car.health / car.maxHealth, 0.2, 1)); tips += tip;
        c.g.audio.cash(); c.g.toast(`Delivered! Tip <b>${fmtMoney(tip)}</b>`); yield* c.say(...s.line, 3);
        c.g.feed('@phillyeats', `Pops' Steaks delivery guy just pulled up in record time. 10/10 wit' wiz.`);
      }
      c.timer(null);
      c.obj('Head back to <b>Pops\' Steaks</b>.'); c.mark(STEAK.x, STEAK.z);
      yield c.until(() => near(c.g.player.pos, STEAK.x, STEAK.z, 12));
      yield* c.say('Pops', "Not bad, kid. There's a girl at Independence Hall asking for a driver. Says her name's Gina.", 4.5);
      c.reward(250 + tips, { rel: 0 });
    },
  },
  {
    id: 'liberty', title: 'Liberty for Sale', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: 450, z: 130, after: ['witwiz'], chapter: 2,
    brief: 'Gina wants to see if you can handle yourself. A pickpocket is working the tourists at Independence Hall.',
    *run(c) {
      const gina = c.g.player.leads.gina.ped; gina.setPos(452, 132, Math.PI); gina.char.root.visible = true;
      yield* c.say('Gina', "So you're Pops' new driver. Watch the guy in the red cap. He's been lifting wallets all morning.", 4);
      const tourist = c.ped({ shirt: '#e9c434', hat: 'cap', capColor: '#2e8bff' }, 440, 120, { role: 'tourist' });
      const thief = c.ped({ female: false, body: 'Male_Adult_18', tintShirt: null }, 437, 118, { role: 'thief', health: 70 });
      thief.vital = tourist.vital = true; thief.state = 'script'; tourist.state = 'script'; tourist.scriptAnim = 'photo';
      yield c.wait(1.2);
      yield* c.say('Tourist', 'Hey! HEY! My wallet! Somebody stop him!', 2.5, false);
      tourist.scriptAnim = 'yell';
      c.obj('Chase down the <b>pickpocket</b> and knock him down.');
      const path = [{ x: 405, z: 108 }, { x: 405, z: 0 }, { x: 509, z: -10 }, { x: 509, z: -190 }, { x: 600, z: -191 }, { x: 610, z: -290 }, { x: 509, z: -291 }];
      let pi = 0;
      c.tick(() => {
        if (thief.dead || thief.down > 0 || thief.health < 45) return;
        const t = path[pi]; if (!t) return; const dx = t.x - thief.pos.x, dz = t.z - thief.pos.z; if (hyp(dx, dz) < 2) pi = Math.min(path.length - 1, pi + 1);
        const pd = hyp(c.g.player.pos.x - thief.pos.x, c.g.player.pos.z - thief.pos.z);
        thief.move(c.dt, dx, dz, pd < 25 ? 6.1 : 4.5); thief.scriptAnim = 'sprint'; thief.scriptSpeed = 6;
      });
      c.markFollow(thief);
      c.failIf(() => hyp(c.g.player.pos.x - thief.pos.x, c.g.player.pos.z - thief.pos.z) > 130, 'The pickpocket got away.');
      c.failIf(() => thief.dead, 'You were supposed to catch him, not kill him.');
      yield c.until(() => thief.health < 45 || thief.down > 0);
      c.clearFails(); thief.state = 'script'; thief.scriptAnim = 'handsup'; thief.scriptSpeed = 0; if (thief.down > 0) { thief.down = Math.min(thief.down, 1.2); thief.react = () => {}; } // he gets up, then gives up
      yield* c.say('Pickpocket', 'Aight, aight! Take it! It\'s just some tourist\'s wallet, man!', 3);
      c.obj('Choose what to do with the wallet.');
      const ch = yield* c.choose(['Return it to the tourist', 'Keep it']);
      if (ch === 0) {
        c.obj('Return the wallet to the <b>tourist</b>.'); c.mark(tourist.pos.x, tourist.pos.z);
        yield c.until(() => near(c.g.player.pos, tourist.pos.x, tourist.pos.z, 3));
        tourist.scriptAnim = 'cheer'; yield* c.say('Tourist', 'Oh thank you! Brotherly love is real! Here, take this.', 3);
        c.g.state.cash += 100; c.g.state.rep.oldcity = (c.g.state.rep.oldcity || 0) + 10; c.g.profile(-2);
        c.g.feed('@liberty_bell_fan', 'Some hero chased down a pickpocket at Independence Hall. Philly does have manners!');
      } else { c.g.state.cash += 400; c.g.profile(3); c.g.toast('Wallet kept: <b>+$400</b>'); }
      thief.state = 'walk'; thief.flee(c.g.player.pos);
      c.obj('Meet <b>Gina</b> back at the plaza.'); c.mark(gina.pos.x, gina.pos.z);
      yield c.until(() => near(c.g.player.pos, gina.pos.x, gina.pos.z, 4));
      yield* c.say('Gina', ch === 0 ? 'A soft heart. Cute. Still, you\'re quick. We could use quick.' : 'Ha! Now you\'re talking. You and me, we\'re gonna make money.', 4);
      yield* c.say('Gina', 'I\'m in. Swap to me whenever you need a different touch. Pops has more work for us.', 3.5);
      c.g.player.ginaUnlocked = true; c.g.toast('<b>Gina</b> unlocked. Press <b>Tab</b> to switch leads.', 7);
      c.reward(150, { rel: 10 });
    },
  },
  {
    id: 'collection', title: 'Collection Day', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: POI.safeGina.door.x, z: POI.safeGina.door.z, after: ['liberty'], chapter: 2,
    brief: 'Tommy Two-Times owes the loan shark. Collect, quietly or not.',
    *run(c) {
      yield* c.say('Gina', 'Tommy Two-Times owes Sal eight hundred. He hangs by the warehouses on Callowhill. Go get it.', 4);
      const tx = 630, tz = -390;
      c.obj('Find <b>Tommy</b> by the warehouses.'); c.mark(tx, tz);
      yield c.until(() => near(c.g.player.pos, tx, tz, 30));
      const tommy = c.ped({ female: false, body: 'Male_Adult_17', tintShirt: '#6e1f2b', build: 1.1, tough: true }, tx, tz, { role: 'thug', health: 120 });
      const goons = [c.ped({ female: false, body: 'Male_Adult_09', tintShirt: null, build: 1.1, tough: true }, tx + 2, tz + 1.5, { role: 'thug', health: 90 }), c.ped({ female: false, body: 'Male_Adult_18', tintShirt: '#3a3a3a', build: 1.1, tough: true }, tx - 2, tz + 1.5, { role: 'thug', health: 90 })];
      for (const p of [tommy, ...goons]) { p.state = 'script'; p.scriptAnim = 'idle'; }
      c.obj('Talk to <b>Tommy</b>.'); c.markFollow(tommy);
      yield c.until(() => near(c.g.player.pos, tommy.pos.x, tommy.pos.z, 3.5) && !c.g.player.vehicle);
      tommy.scriptAnim = 'yell';
      yield* c.say('Tommy', 'Ay, who sent youse? I told Sal I\'d have it next week. Next week, next week.', 3.5);
      const ch = yield* c.choose(['Threaten', 'Defuse', 'Joke']);
      let paid = 0, fight = false;
      if (ch === 0) { yield* c.say('You', 'Next week you\'re gonna be eating through a straw. Pay up.', 2.5); paid = 800; fight = true; c.g.crime('threat', 1, tommy.pos.x, tommy.pos.z); c.g.profile(2); }
      else if (ch === 1) { yield* c.say('You', 'Tommy. Nobody wants a scene. Give me half now and I\'ll square it with Sal.', 3); yield* c.say('Tommy', '...Fine. Five hundred. Tell Sal I said hi.', 2.5); paid = 500; c.g.skill('charisma', 6); }
      else { yield* c.say('You', 'Tommy Two-Times? More like Tommy Two-Weeks-Late.', 2.5); if (R() < 0.5 + c.g.state.skills.charisma / 200) { yield* c.say('Tommy', 'HA! Okay, okay, that\'s good. Here. Six-fifty.', 2.5); paid = 650; c.g.skill('charisma', 4); } else { yield* c.say('Tommy', 'You think you\'re funny? Boys!', 2); fight = true; paid = 800; } }
      if (fight) {
        c.obj('Deal with <b>Tommy\'s goons</b>.');
        for (const p of goons) { p.state = 'fight'; p.target = c.g.player.ped; }
        tommy.state = 'flee'; tommy.flee(c.g.player.pos);
        yield c.until(() => goons.every(p => p.dead || p.health < 30));
        for (const p of goons) if (!p.dead) p.flee(c.g.player.pos);
        c.g.toast('Tommy dropped the envelope while running.');
      }
      c.g.state.cash += paid; c.g.audio.cash();
      c.obj('Bring Sal\'s cut to <b>Pops\' Steaks</b>.'); c.mark(STEAK.x, STEAK.z);
      yield c.until(() => near(c.g.player.pos, STEAK.x, STEAK.z, 12));
      const cut = Math.round(paid * 0.6); c.g.state.cash -= cut;
      yield* c.say('Pops', `Sal gets ${fmtMoney(cut)}, you keep the rest. And I got a real job: a car on Walnut that somebody wants overseas.`, 4.5);
      c.reward(200, { rel: 5 });
    },
  },
  {
    id: 'hotwheels', title: 'Hot Wheels', giver: 'Pops', letter: 'P', color: '#ffe14d', x: POI.chopShop.door.x, z: POI.chopShop.door.z, after: ['collection'], chapter: 2,
    brief: "An export buyer wants a '74 Passyunk V8. One is parked near Rittenhouse Square.",
    *run(c) {
      yield* c.say('Pops', "Black '74 Passyunk V8, parked on Walnut by Rittenhouse. Alarm's on it. Bring it here without a scratch.", 4.5);
      const car = c.car('muscle', -262, 205.7, Math.PI / 2, { color: '#141414', alarm: true, locked: true });
      c.obj('Steal the <b>\'74 Passyunk V8</b> near Rittenhouse Square.'); c.mark(car.x, car.z);
      c.failIf(() => car.dead, 'The car got wrecked.');
      yield c.until(() => c.g.player.vehicle === car);
      c.g.police.report(Math.max(2, c.g.police.stars), car.x, car.z);
      c.obj('Lose the <b>cops</b>.'); c.mark(null);
      yield c.until(() => c.g.police.stars === 0);
      c.obj('Deliver the car to <b>Pops\' garage</b> by the Navy Yard road.'); c.mark(650, 726);
      yield c.until(() => c.g.player.vehicle === car && near(car, 650, 726, 9) && car.speed < 2 && c.g.police.stars === 0);
      const q = car.health / car.maxHealth; if (q < 0.5) { c.fail('The buyer won\'t take a busted car.'); return; }
      c.g.player.exit(true); car.missionCar = 'gone';
      yield* c.say('Pops', q > 0.9 ? 'Mint! Let me show you a trick: the old-school hotwire. Takes a second now.' : 'Some dings, but it\'ll ship. Here, learn the old-school hotwire.', 4);
      c.g.state.oldSchool = true; c.g.toast('Perk unlocked: <b>Old School</b>, instant hotwiring.', 6);
      c.reward(Math.round(1500 * (0.6 + q * 0.4)), { rel: 3 });
    },
  },
  {
    id: 'heist', title: 'Under the Clock', giver: 'Gina', letter: 'H', color: '#c8201e', x: POI.safeGina.door.x + 6, z: POI.safeGina.door.z, after: ['hotwheels'], chapter: 3,
    brief: 'The heist: Keystone Savings on Chestnut Street, under the City Hall clock.',
    *run(c) {
      yield* c.say('Gina', 'Keystone Savings, Chestnut and 16th. We go in looking like bank people, we come out rich. First, the clothes.', 4.5);
      c.obj('Get <b>work clothes</b> at Walnut St Threads.'); { const d = c.g.interiors.byId.clothes; c.mark(d.x, d.z); }
      yield c.until(() => c.g.inside?.kind === 'clothes' && !c.g._fade);
      c.g.changeOutfit(1, true); c.g.player.armor = Math.max(c.g.player.armor, 60); c.g.toast('Gina packed you a <b>vest</b>.'); yield* c.say('Gina', 'Look at you. Very "regional manager".', 2.5);
      const suv = c.car('suv', 562, -597.5, -Math.PI / 2, { color: '#141414', free: true });
      c.obj('Pick up the <b>getaway SUV</b> at Gina\'s loft.'); c.mark(suv.x, suv.z);
      yield c.until(() => c.g.player.vehicle === suv);
      c.failIf(() => suv.dead, 'The getaway car is wrecked.');
      c.obj('Park outside <b>Keystone Savings</b> on Chestnut St.'); c.mark(-150, 105.5);
      yield c.until(() => near(suv, -150, 105.5, 10) && suv.speed < 1);
      { const d = c.g.interiors.byId.bank; c.obj('Walk into the <b>bank</b>.'); c.mark(d.x, d.z); }
      const inBank = () => c.g.inside?.kind === 'bank' && !c.g._fade, atVault = () => inBank() && near(c.g.player.pos, c.g.interiors.room.vault.x, c.g.interiors.room.vault.z, 1.9), vm = () => { const v = c.g.interiors.room.vault; c.mark(v.x, v.z); };
      yield c.until(inBank); vm(); c.obj('Get to the <b>vault</b> in the back.');
      yield c.until(atVault); c.obj('Hold <b>E</b> to crack the vault.');
      let prog = 0, alarm = false;
      const guards = [];
      yield c.until(() => {
        if (!inBank()) { c.g.hud.meter(false); const d = c.g.interiors.byId.bank; c.mark(d.x, d.z); return false; } if (c.g.missions.marker?.z < 2000) vm(); if (atVault() && c.g.input.down('KeyE')) { prog += c.dt / 9; c.g.hud.meter(true, prog, [0, prog]); if (R() < c.dt * 3) c.g.fx.sparks(c.g.interiors.room.vault.x + (R() - 0.5), 1.4, c.g.interiors.room.vault.z - 0.9, 3); }
        if (prog > 0.3 && !alarm) {
          alarm = true; c.g.police.witness(3, -150, 112); c.g.toast('<b>Silent alarm tripped!</b> Keep drilling.');
          for (const p of c.g.interiors.room.peds) { p.state = 'handsup'; p.t = 40; } for (const [gx, gz] of c.g.interiors.room.guardAt) { const gd = c.ped({ cast: 'guard', female: false, tintShirt: null, tintPants: null }, gx, gz, { role: 'guard', health: 80 }); gd.weapon = 'pistol'; gd.char.hold(c.g.makePistol()); gd.state = 'fight'; gd.target = c.g.player.ped; guards.push(gd); }
        }
        return prog >= 1;
      });
      c.g.hud.meter(false); c.g.state.dirty += 25000; c.g.audio.cash(); c.g.big('$25,000', 'dirty money: launder it at Pops\' garage', 3);
      c.g.feed('@6abc_ish', 'BREAKING: Robbery at Keystone Savings on Chestnut St. Suspects fled in a dark SUV.');
      c.obj('Get to the <b>getaway SUV</b>.'); c.mark(suv.x, suv.z);
      yield c.until(() => c.g.player.vehicle === suv || (c.g.player.vehicle && c.g.police.stars === 0));
      c.obj('Lose the <b>cops</b>.'); c.mark(null);
      yield c.until(() => c.g.police.stars === 0);
      c.obj('Launder the money at <b>Pops\' garage</b>.'); c.mark(650, 726);
      yield c.until(() => near(c.g.player.pos, 650, 726, 10) && c.g.police.stars === 0);
      const clean = Math.round(c.g.state.dirty * 0.8); c.g.state.bank += clean; c.g.state.dirty = 0;
      yield* c.say('Pops', `Washed through the shop: ${fmtMoney(clean)} clean in your account. Twenty percent for the laundry, that's the rate.`, 4.5);
      yield* c.say('Gina', 'Under the clock and out the door. Philly\'s ours, Dez.', 3);
      c.reward(0, { rel: 15, big: 'Heist complete' });
      c.g.toast('Enjoy it while it\'s quiet. The city is all yours, and <b>Pops</b> says something came in the mail.', 9);
    },
  },
];

// ---------------- side activities ----------------
const ACTIVITIES = [
  { id: 'steps', title: 'Run the Steps', letter: 'R', x: POI.steps.x + 3, z: POI.steps.z + 3 },
  { id: 'race', title: 'Kelly Drive Sprint', letter: 'T', x: -633, z: 330 },
  { id: 'hoops', title: 'Seger Park Hoops', letter: 'B', x: 158, z: 450 },
];

export class Missions {
  constructor(game) { this.g = game; this.active = null; this.marker = null; this.list = MISSIONS; this.ents = []; this.pretzels = []; this.lastFail = null; }
  available() { if (this.active) return []; const d = this.g.state.done; return MISSIONS.filter(m => !d.includes(m.id) && (m.after || []).every(a => d.includes(a))); }
  activities() { return this.active ? [] : ACTIVITIES; }
  start(m) {
    const g = this.g; if (this.active) return;
    if (g.police.stars > 0) { g.toast('Lose the cops before starting a mission.'); return; }
    g.input.pressed.delete('KeyE'); // don't let the same key press also trigger a nearby shop
    const ctx = this.ctx(m); this.active = { m, gen: m.run(ctx), wait: null, ctx };
    g.big(m.title, m.chapter ? `Chapter ${m.chapter}` : m.sub || '', 2.5); g.audio.missionPassed(); if (m.side) this.lastFail = null; // Y retries the latest job, not an older one
    this.advance();
  }
  ctx(m) {
    const g = this.g, self = this;
    const c = {
      g, dt: 0, fails: [], ticks: [], m,
      obj: (t) => g.hud.objective(t),
      mark: (x, z) => { self.marker = x == null ? null : { x, z }; self.follow = null; g.gps.set(self.marker); },
      markFollow: (p) => { self.follow = p; },
      timer: (sec, msg) => { self.timerT = sec; self.timerMsg = msg; g.hud.timer(sec); },
      until: (fn) => ({ until: fn }),
      wait: (s) => { let t = s; return { until: () => (t -= c.dt) <= 0 }; },
      *say(who, text, sec = 3, block = true) { self.speak(who, sec); g.hud.subtitle(`<b>${who}:</b> ${text}`, sec + 0.3); if (block) yield c.wait(sec); },
      *choose(opts) { g.hud.dialog(opts); let pick = -1; yield { until: () => { for (let i = 0; i < opts.length; i++) if (g.input.hit('Digit' + (i + 1))) pick = i; return pick >= 0; } }; g.hud.dialog(null); return pick; },
      failIf: (fn, msg) => c.fails.push({ fn, msg }), clearFails: () => (c.fails.length = 0),
      tick: (fn) => c.ticks.push(fn),
      fail: (msg) => self.fail(msg),
      car: (type, x, z, h, o = {}) => { const v = new Vehicle(type, o.color); v.place(x, z, h); v.mode = 'parked'; v.locked = !!o.locked; v.alarm = !!o.alarm; v.keep = true; if (o.free) v.missionCar = 'free'; v.fuel = v.fuelMax; g.addVehicle(v); self.ents.push(v); return v; },
      ped: (look, x, z, o = {}) => { const L = { ...g.peds.makeLook('civ'), ...look }; const p = g.peds.spawn(L, x, z, o); p.keep = true; self.ents.push(p); return p; },
      reward: (cash, o = {}) => self.pass(cash, o),
    };
    return c;
  }
  // whoever is speaking moves their mouth and hands
  speak(who, sec) {
    const g = this.g, P = g.player; if (who === 'You') { P.ped.char.say(sec); if (!P.vehicle && !P.gesture && !(P.ped.speed > 0.5)) P.act('talk', sec); return; }
    const o = P.leads[P.other()].ped, c = [...g.peds.list, ...(o.char.root.visible ? [o] : [])].filter((p) => !p.dead && (p.state === 'script' || p.staff || p.lead) && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 9);
    const p = (/Gina|Dez/.test(who) && c.find((q) => q.lead)) || c.filter((q) => !q.lead).sort((a, b) => hyp(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - hyp(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; if (p) { p.char.say(sec); p.sayT = sec; }
  }
  advance(val) {
    const a = this.active; if (!a) return;
    let r; try { r = a.gen.next(val); } catch (e) { console.error(e); return this.fail('Something went wrong with this job.'); }
    if (r.done) { if (this.active === a) this.pass(0, {}); return; }
    a.wait = r.value;
  }
  update(dt) {
    const g = this.g;
    if (this.active) {
      const a = this.active; a.ctx.dt = dt;
      try { for (const f of a.ctx.ticks) f(dt); } catch (e) { console.error(e); return this.fail('Something went wrong with this job.'); }
      for (const f of a.ctx.fails) if (f.fn()) return this.fail(f.msg);
      if (this.timerT != null) { this.timerT -= dt; g.hud.timer(this.timerT); if (this.timerT <= 0) return this.fail(this.timerMsg || 'Out of time.'); }
      if (this.follow) { this.marker = { x: this.follow.pos.x, z: this.follow.pos.z }; }
      if (a.wait && a.wait.until()) { a.wait = null; this.advance(); }
    } else {
      // mission start markers
      for (const m of g.interact.act ? [] : this.available()) if (near(g.player.pos, m.x, m.z, 3.2) && !g.player.vehicle) { g.hud.prompt(`<kbd>E</kbd>Start <b>${m.title}</b> for ${m.giver}`); if (g.input.hit('KeyE')) { this.start(m); return; } }
      if (this.lastFail && g.input.hit('KeyY')) { const m = this.lastFail; this.lastFail = null; g.teleport(m.x + 2, m.z + 2); this.start(m); }
    }
  }
  cleanup() {
    const g = this.g;
    for (const e of this.ents) {
      if (e instanceof Vehicle) { if (g.player.vehicle === e) { e.keep = false; e.missionCar = null; g.traffic.adopt(e); continue; } if (!e.owned) { e.keep = false; g.traffic.adopt(e); } }
      else { e.keep = false; if (e.state === 'script') e.state = 'walk', e.flee?.(e.pos); }
    }
    this.ents = []; this.marker = null; this.follow = null; this.timerT = null; g.hud.timer(null); g.hud.objective(''); g.hud.dialog(null); g.hud.meter(false); g.gps.set(g.state.waypoint);
  }
  pass(cash, o) {
    const g = this.g, a = this.active; if (!a) return;
    if (a.m.side) return this.endSide(a, true, cash, o);
    g.state.done.push(a.m.id); g.state.cash += cash; if (o.rel) g.state.relationship = clamp(g.state.relationship + o.rel, 0, 100);
    this.active = null; this.cleanup();
    g.big(o.big || 'Mission passed', cash ? `+${fmtMoney(cash)}` : '', 4); g.audio.missionPassed();
    g.feed('@' + (a.m.giver || 'pops').toLowerCase() + '_215', R.pick(['Good day for business in Philly.', 'Youse ain\'t ready for what\'s next.', 'Another one. Wooder ice on me.']));
    g.events.emit('missionPassed', a.m.id); g.save(true);
  }
  fail(msg) {
    const g = this.g, a = this.active; if (!a) return;
    if (a.m.side) return this.endSide(a, false, 0, {}, msg);
    this.active = null; this.cleanup(); this.lastFail = a.m;
    g.big('Mission failed', msg + ' Press Y to retry.', 4.5); g.audio.missionFailed();
  }
  // a side job (side: true) uses the same engine but stays out of the story: not in state.done, no chapter. over(ok, cash) tidies up its people first
  endSide(a, ok, cash, o, msg) {
    const g = this.g; this.active = null; try { a.m.over?.(ok, cash, o); } catch (e) { console.error(e); } this.cleanup();
    if (!ok) { this.lastFail = a.m; g.big('Job failed', msg + ' Press Y to retry.', 4.5); g.audio.missionFailed(); return; }
    g.state.cash += cash; g.big(o.big || 'Job done', cash ? `+${fmtMoney(cash)}` : '', 3.5); g.audio.missionPassed(); g.events.emit('jobDone', a.m.id); g.save(true);
  }
}

// something to hold while eating
export function makeFood(kind) {
  const m = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), o = new THREE.Group();
  if (kind === 'steak') { const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 12), m('#c98d4b')); roll.rotation.x = Math.PI / 2; roll.scale.set(1, 1, 0.8); const fill = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.16, 4, 10), m('#5a3420')); fill.rotation.x = Math.PI / 2; fill.position.y = 0.022; const wiz = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.13, 4, 8), m('#f0a524', 0.35)); wiz.rotation.x = Math.PI / 2; wiz.position.y = 0.042; const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.037, 0.11, 14, 1, true), m('#ece8dd')); wrap.material.side = THREE.DoubleSide; wrap.rotation.x = Math.PI / 2; wrap.position.z = -0.055; o.add(roll, fill, wiz, wrap); }
  else { const a = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 8, 20), m('#8a4d1e', 0.5)), b = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.013, 8, 16), a.material); b.position.y = 0.03; o.add(a, b); }
  return o;
}

// ---------------- interactions (shops, food, ATMs, activities, NPC dialogue) ----------------
export class Interactions {
  constructor(game) { this.g = game; this.act = null; this.dialogPed = null; this.collectibles(); }
  collectibles() {
    const g = this.g; const spots = [[-36, -48], [452, 150], [-520, -540], [150, 470], [326, 730], [-660, -700], [745, 0], [250, -735], [-250, 250], [600, -200], [-890, -10], [80, 790]];
    const geo = new THREE.TorusGeometry(0.4, 0.14, 8, 18); const mat = new THREE.MeshStandardMaterial({ color: 0xd9a63a, emissive: 0x7a4a10, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
    this.pretzels = spots.map(([x, z], i) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, 1.1, z); g.scene.add(m); return { x, z, m, i, got: g.state.pretzels.includes(i) }; });
    for (const p of this.pretzels) p.m.visible = !p.got;
  }
  update(dt, time) {
    const g = this.g, P = g.player, s = g.state, pos = P.pos;
    for (const p of this.pretzels) {
      if (p.got) continue; p.m.rotation.y = time * 2; p.m.position.y = 1.1 + Math.sin(time * 3 + p.i) * 0.15;
      if (near(pos, p.x, p.z, 1.6)) { p.got = true; p.m.visible = false; s.pretzels.push(p.i); s.cash += 250; g.audio.cash(); g.toast(`Golden pretzel <b>${s.pretzels.length}/12</b> found! +$250`); if (s.pretzels.length === 12) { s.cash += 5000; g.big('All 12 pretzels', '+$5,000', 4); } }
    }
    this.numbers = false;
    if (this.act) return this.updateActivity(dt, time);
    const extra = P.vehicle || this.dialogPed || P.gesture?.lock ? [] : g.features.collect('onFoot'), first = extra.filter((o) => o[2]?.first && (o[2].always || !g.missions.active && !g.inside));
    if (first.length) return this.offer(first);
    if (g.inside) { if (!g.interiors.update()) { const o = extra.filter((q) => q[2]?.always); if (o.length) this.offer(o); else this.talk(dt); } return; }
    if (!this.dialogPed && g.interiors.offer()) return;
    if (g.missions.active && !g.missions.active.m.allowShops) { const o = extra.filter((q) => q[2]?.always); if (o.length) this.offer(o); else if (!P.vehicle) this.talk(dt); return; }
    // in-vehicle services
    if (P.vehicle) {
      const v = P.vehicle;
      for (const k of ['gas1', 'gas2', 'gas3']) if (near(v, POI[k].pump.x, POI[k].pump.z, 12) && v.speed < 1 && v.fuel < v.fuelMax - 1) {
        const liters = v.fuelMax - v.fuel, cost = Math.ceil(liters * 1.1);
        g.hud.prompt(`<kbd>E</kbd>Fill up (${fmtMoney(cost)})`); if (g.input.hit('KeyE')) { if (s.cash >= cost) { s.cash -= cost; v.fuel = v.fuelMax; g.audio.cash(); g.toast('Tank full.'); } else g.toast('Not enough cash.'); }
      }
      if (!g.features.carshop && near(v, POI.paint.x, POI.paint.z + 20, 22) && v.speed < 1) {
        g.hud.prompt('<kbd>E</kbd>Repair &amp; respray ($500)');
        if (g.input.hit('KeyE')) { if (s.cash >= 500) { s.cash -= 500; v.health = v.maxHealth; v.dead = false; v.fireT = 0; const cols = ['#c8201e', '#1f2b4a', '#efeae0', '#2f4a2c', '#e9c434', '#5b3a8c', '#141414']; v.setPaint(R.pick(cols)); v.body.geometry.dispose(); v.body.geometry = v.geo.body.clone(); delete g.police.heat.vehicle; v.stolen = false; v.owned = true; g.audio.cash(); g.toast('Fresh paint. <b>Vehicle heat</b> cleared and the car is yours now.'); if (g.police.stars && g.police.stars < 3 && g.police.state !== 'pursuit') g.police.loseThem(); } else g.toast('Not enough cash.'); }
      }
      if (v.T.taxi && g.input.hit('KeyJ')) this.startTaxi();
      const jobs = g.features.collect('inCar', v); if (jobs.length) { this.offer(jobs); return; }
      if (near(v, -633, 330, 8) && !g.missions.active) { g.hud.prompt('<kbd>E</kbd>Kelly Drive Sprint (time trial)'); if (g.input.hit('KeyE')) this.startRace(); }
      return;
    }
    // on-foot services
    const opts = [];
    for (const a of ATMS) if (near(pos, a.x, a.z, 2.2)) opts.push(['Deposit cash at ATM', () => { if (s.cash <= 0) return g.toast('No cash on you.'); P.act('give', 0.8); s.bank += s.cash; g.toast(`Deposited <b>${fmtMoney(s.cash)}</b>.`); s.cash = 0; g.audio.cash(); }]);
    if (near(pos, 326, 714, 6) || near(pos, 388, 714, 6)) opts.push(['Buy a cheesesteak wit\' wiz ($12)', () => { if (s.cash < 12) return g.toast('Not enough cash.'); s.cash -= 12; P.health = 100; s.ate++; P.act('eat', 4.4, { prop: makeFood('steak') }); g.hud.subtitle('<b>Cook:</b> One wit\' wiz! Next!', 2); g.feed('@' + P.lead.name.toLowerCase() + '_215', 'Wit\' wiz. Every time.'); }]);
    for (const c of [[-26, -58], [440, 105], [-200, -222], [30, 40], [-492, -515], [716, -10]]) if (near(pos, c[0], c[1], 3)) opts.push(['Buy a soft pretzel ($3)', () => { if (s.cash < 3) return g.toast('Not enough cash.'); s.cash -= 3; P.health = Math.min(100, P.health + 25); P.act('eat', 3.3, { prop: makeFood('pretzel') }); g.hud.subtitle('<b>Vendor:</b> Mustard\'s on the side, hon.', 2); }]);
    if (near(pos, ACTIVITIES[0].x, ACTIVITIES[0].z, 3.5)) opts.push(['Run the Art Museum steps (timed)', () => this.startSteps()]);
    for (const h of g.city.hoops) if (near(pos, h.shootFrom.x, h.shootFrom.z, 2.5)) opts.push(['Shoot hoops (10 shots)', () => this.startHoops(h)]);
    opts.push(...extra); if (opts.length) return this.offer(opts);
    this.talk(dt);
  }
  // a list of choices: E takes the first, number keys the others
  offer(opts) {
    const g = this.g; this.numbers = opts.length > 1; // 2, 3… choose from the list instead of drawing a gun
    g.hud.prompt(opts.map((o, k) => `<kbd>${k ? k + 1 : 'E'}</kbd>${o[0]}`).join('  '));
    if (g.input.hit('KeyE')) { g.input.pressed.delete('KeyE'); opts[0][1](); } else for (let k = 1; k < opts.length; k++) if (g.input.hit('Digit' + (k + 1))) { opts[k][1](); break; }
  }
  // a feature takes over the player's attention until it calls endAct(). Returns false when something else is running.
  begin(act) { const g = this.g; if (this.act || g.missions.active) { g.toast('Finish what you\'re doing first.'); return false; } this.act = act; return true; }
  gunShop(opts) {
    if (this.g.features.arsenal) return this.g.features.arsenal.shop(opts);
    const g = this.g, s = g.state, P = g.player;
    if (!P.owned.has('pistol')) opts.push(['Buy pistol + 36 rounds ($600)', () => { if (s.cash < 600) return g.toast('Not enough cash.'); s.cash -= 600; P.give('pistol', 36, true); g.toast('Pistol bought. Right mouse to aim, left to shoot.'); }]);
    else opts.push(['Pistol ammo x36 ($120)', () => { if (s.cash < 120) return g.toast('Not enough cash.'); s.cash -= 120; P.give('pistol', 36); }]);
    if (!P.owned.has('smg')) opts.push(['Buy SMG + 90 rounds ($2,500)', () => { if (s.cash < 2500) return g.toast('Not enough cash.'); s.cash -= 2500; P.give('smg', 90, true); }]);
    else opts.push(['SMG ammo x90 ($300)', () => { if (s.cash < 300) return g.toast('Not enough cash.'); s.cash -= 300; P.give('smg', 90); }]);
    opts.push(['Body armor ($400)', () => { if (s.cash < 400) return g.toast('Not enough cash.'); s.cash -= 400; P.armor = 100; }]);
  }
  // ---- talk to people: Greet / Joke / Taunt / Defuse / Rob ----
  talk(dt) {
    const g = this.g, P = g.player;
    if (this.dialogPed) {
      const p = this.dialogPed;
      if (p.dead || hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 4) { this.dialogPed = null; g.hud.dialog(null); return; }
      P.faceTo = p; const opts = ['Greet', 'High five', 'Joke', 'Taunt', 'Defuse']; if (P.weapon !== 'fists' && P.weapon !== 'grenade' && P.weapon !== 'molotov') opts.push('Rob'); const more = p.moreTalk ||= g.features.collect('talk', p); opts.push(...more.map((o) => o[0]));
      g.hud.dialog(opts);
      for (let i = 0; i < opts.length; i++) if (g.input.hit('Digit' + (i + 1))) { const own = more[i - (opts.length - more.length)]; this.dialogPed = null; g.hud.dialog(null); p.moreTalk = null; if (own) own[1](); else this.respond(p, opts[i]); break; }
      if (g.input.hit('KeyE')) { this.dialogPed = null; g.hud.dialog(null); }
      return;
    }
    const p = g.peds.nearest(P.pos.x, P.pos.z, 2.4, q => !q.dead && (q.state === 'walk' || q.state === 'crowd') && q.role !== 'band');
    if (p) { g.hud.prompt('<kbd>E</kbd>Talk'); if (g.input.hit('KeyE')) { this.dialogPed = p; p.moreTalk = null; p.prevState = p.state; p.state = 'talk'; p.talkAnim = 'listen'; p.nextTalk = null; p.t = 8; } }
    const o = P.leads[P.other()].ped; if (!p && !P.gesture && !o.social && o.char.root.visible && hyp(o.pos.x - P.pos.x, o.pos.z - P.pos.z) < 2.2) { const n = P.leads[P.other()].name; g.hud.prompt(`<kbd>E</kbd>High five ${n}`); if (g.input.hit('KeyE')) { this.highFive(o, (a, t) => { o.social = { anim: a, t }; o.char.anim = ''; }); g.state.relationship = Math.min(100, g.state.relationship + 0.5); } }
  }
  // both wind up together and the palms meet on the same frame
  highFive(p, set) { const g = this.g, P = g.player; P.setWeapon('fists'); P.act('highfive', 1.3, { lock: true, hit: 0.46, onHit: () => { g.audio?.slap?.(); P.ped.char.jolt(P.ped.pos.x - p.pos.x, P.ped.pos.z - p.pos.z, 1); p.char.jolt(p.pos.x - P.ped.pos.x, p.pos.z - P.ped.pos.z, 1); } }); P.meet(p); set('highfive', 1.3); p.char.setExpression(2); P.ped.char.setExpression(2); P.painT = 2; }
  respond(p, what) {
    if (what === 'Rob') this.g.features.robberies?.mug(p);
    const g = this.g, P0 = g.player, ch = g.state.skills.charisma;
    const say = (line, d = 0.9) => { const show = () => { if (p.dead) return; g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${line}`, 2.5); p.char.say(1.7); }; return { d, show }; };
    if (what === 'Rob') { p.state = 'handsup'; p.t = 2.6; p.panic = null; p.gaveUp = 1.1; p.held = true; p.char.setExpression(1); P0.act('aim', 2, { lock: true, hit: 1.5, onHit: () => { if (p.dead || p.state !== 'handsup') return; if (p.looted || p.robbed) return g.toast('Their pockets are already empty.'); p.robbed = true; const amt = R.int(20, 120); g.state.cash += amt; g.audio?.cash?.(); g.toast(`Robbed <b>${fmtMoney(amt)}</b>.`); } }); g.crime('mugging', 1, p.pos.x, p.pos.z); g.profile(1); g.peds.alarm(p.pos.x, p.pos.z, 20, 1, { sight: true }); return; }
    // you do your part, they take it in, then they answer with their own body
    const answer = (anim, mood, line, d, t, then) => { p.talkAnim = 'listen'; p.t = d + t; const L = say(line, d); p.nextTalk = { t: d, anim, mood, go: () => { L.show(); then?.(); } }; };
    if (what === 'High five') {
      const cold = R() < 0.18 - ch / 600;
      if (cold) { P0.setWeapon('fists'); P0.act('leftHanging', 1.7, { lock: true }); answer('shrug', 0, R.pick(['Uh... I don\'t know you.', 'Nah, I\'m good.', 'You good, man?']), 0.6, 1.8); }
      else { p.t = 3.2; this.highFive(p, (a) => { p.talkAnim = a; p.char.anim = ''; }); const L = say(R.pick(['Yeah! Go Birds!', 'Ayyy!', 'That\'s what I\'m talkin\' about!', 'My guy!'])); p.nextTalk = { t: 1.3, anim: R.pick(['laugh', 'agree', 'cheer']), mood: 2, go: L.show }; g.skill('charisma', 0.8); }
    } else if (what === 'Greet') { P0.act('wave', 1.7); answer(R.pick(['wave', 'wave', 'agree']), 2, R.pick(['Ay, how you doin\'?', 'Yo! Nice day for a wooder ice.', 'Hey hon.', 'Go Birds!']), 0.7, 2); g.skill('charisma', 0.5); }
    else if (what === 'Joke') { P0.act('talk', 2); const good = R() < 0.7 + ch / 400; answer(good ? 'laugh' : 'shrug', good ? 2 : 0, good ? R.pick(['Haha! Youse are crazy.', 'That\'s a good one, jawn.']) : '...I don\'t get it.', 1.8, good ? 3 : 1.8); g.skill('charisma', 0.5); }
    else if (what === 'Taunt') { P0.act('point', 1.6); P0.ped.char.setExpression(3); P0.painT = 2.5; const fight = R() < 0.45 - ch / 400; answer(fight ? 'point' : R.pick(['argue', 'point', 'shrug']), 3, fight ? 'Oh you wanna go?' : R.pick(['You talkin\' to me?', 'Keep walkin\', buddy.']), 1.1, fight ? 9 : 2.4, fight ? () => { p.nextTalk = { t: 0.9, anim: 'guard', go: () => { p.state = 'fight'; p.target = P0.ped; p.attackT = 0.4; } }; } : null); }
    else { P0.act('calm', 1.6); answer('agree', 0, R.pick(['Aight, my bad.', 'We\'re good, we\'re good.']), 1, 2); }
  }
  // ---- activities ----
  startSteps() {
    if (this.g.missions.active) return this.g.toast('Finish this job first.');
    const g = this.g; this.act = { kind: 'steps', t: 0 };
    g.hud.objective('Run to the <b>top of the steps</b>! Hold Shift to sprint.'); g.missions.marker = { x: -549, z: -564 }; g.big('Run the steps', 'Beat 9 seconds', 1.5);
  }
  startHoops(h) {
    if (this.g.missions.active) return this.g.toast('Finish this job first.');
    const g = this.g, P = g.player; P.setWeapon('fists'); P.endGesture(); P.control = true; this.act = { kind: 'hoops', note: '' };
    const a = this.act; a.s = g.court.play(h, (s, made, how) => {
      const e = s.rel - 0.78; a.note = made ? (how === 'swish' ? 'Swish' : how === 'lucky' ? 'Lucky bounce' : 'Good') : e < 0 ? 'Released early' : 'Released late';
      if (made && s.streak >= 3) a.note += `, ${s.streak} in a row`; g.skill('stamina', 0.3);
    }, (s) => {
      const n = s.made, pay = n >= 8 ? 200 : n >= 5 ? 50 : 0; g.state.cash += pay; if (pay) g.audio.cash();
      g.big(`${n} for 10`, n >= 8 ? `Seger Park legend  +${fmtMoney(pay)}` : n >= 5 ? `Not bad  +${fmtMoney(pay)}` : 'Back to practice', 3); this.endAct(); P.act(n >= 5 ? 'cheer' : 'headShake', 2.2);
    });
  }
  startRace() {
    const g = this.g; const cps = [[-633, 0], [-633, -400], [-633, -760], [-560, -800], [-300, -800], [-300, -320], [-140, -140], [0, -100]];
    this.act = { kind: 'race', cps, i: 0, t: 0, hold: 3.99 }; g.player.hold = true; g.missions.marker = { x: cps[0][0], z: cps[0][1] }; g.gps.set(g.missions.marker); g.big('Kelly Drive Sprint', 'Gold 1:15, silver 1:30, bronze 1:50', 2.5);
  }
  startTaxi() { const g = this.g; if (this.act || g.missions.active) return; this.act = { kind: 'taxi', stage: 'find', fares: 0, earned: 0 }; g.toast('Taxi shift started. Press <b>J</b> again to end it.'); }
  updateActivity(dt, time) {
    const g = this.g, a = this.act, P = g.player; if (a.update) return a.update(dt, time);
    if (a.kind === 'steps') {
      if (!a.go) { a.x ??= P.ped.pos.x; a.z ??= P.ped.pos.z; if (hyp(P.ped.pos.x - a.x, P.ped.pos.z - a.z) < 0.4) return; a.go = true; } // the clock starts with your first step
      a.t += dt; g.hud.timer(a.t);
      if (P.ped.pos.y > 9.6) { const ok = a.t < 9; g.big(ok ? 'Top of the steps!' : 'Made it', `${a.t.toFixed(2)} s`, 3); P.act('cheer', 3.2, { lock: 1 }); for (const q of g.peds.list) if (!q.dead && q.state === 'crowd' && near(q.pos, P.pos.x, P.pos.z, 30)) { const old = q.idleAnim; q.idleAnim = R() < 0.6 ? 'clap' : 'cheer'; setTimeout(() => { q.idleAnim = old; }, 2500 + R() * 1200); } g.audio.crowd('cheer', P.pos.x, P.pos.z, 5); if (ok) { g.state.cash += 100; g.skill('stamina', 5); g.feed('@artmuseumsteps', `Somebody just ran the steps in ${a.t.toFixed(1)}s and threw their arms up. Classic.`); } this.endAct(); }
      if (a.t > 30) { g.toast('Too slow. Try the steps again.'); this.endAct(); }
    } else if (a.kind === 'hoops') {
      const c = a.s, shooting = c.phase === 'wind'; g.hud.meter(shooting || c.phase === 'shot', shooting ? c.m : c.rel, c.zone);
      g.hud.objective(`Shot <b>${Math.min(10, c.shots + (c.shotOff ? 0 : 1))}</b> of 10, <b>${c.made}</b> made${a.note ? `<small>${a.note}</small>` : ''}`);
      if (c.phase === 'ready') g.hud.prompt('<kbd>E</kbd>Hold to shoot, let go in the green <kbd>X</kbd>Leave');
      // keep the hoop in frame unless the player is looking around
      const cam = g.camRig, rim = c.hoop.rim, want = Math.atan2(P.pos.x - rim.x, P.pos.z - rim.z); if (cam.idle > 0.8) { cam.yaw += angDiff(cam.yaw, want + 0.16) * Math.min(1, dt * 2.5); cam.pitch += (-0.02 - cam.pitch) * Math.min(1, dt * 2.5); }
      if (g.input.hit('KeyX', 'KeyF') || g.police.stars > 0) this.endAct();
    } else if (a.kind === 'race') {
      if (a.hold > 0) { const n = Math.floor(a.hold); a.hold -= dt; if (n !== a.last) { a.last = n; if (n > 0) { g.big(String(n), '', 0.7); g.audio.beep(520, 0.12, 0.12, 'sine'); } } if (a.hold <= 1) { a.hold = 0; P.hold = false; g.big('GO', '', 0.8); g.audio.beep(1040, 0.35, 0.14, 'sine'); } if (!P.vehicle) { g.toast('Race abandoned.'); return this.endAct(); } return; }
      a.t += dt; g.hud.timer(a.t);
      const cp = a.cps[a.i]; g.hud.objective(`Checkpoint ${a.i + 1}/${a.cps.length}`);
      if (!P.vehicle) { g.toast('Race abandoned.'); return this.endAct(); }
      if (near(P.pos, cp[0], cp[1], 14)) { g.audio.beep(990, 0.08, 0.1, 'sine'); a.i++; if (a.i >= a.cps.length) { const medal = a.t < 75 ? 'GOLD' : a.t < 90 ? 'SILVER' : a.t < 110 ? 'BRONZE' : 'FINISHED'; const pay = { GOLD: 1000, SILVER: 500, BRONZE: 250, FINISHED: 0 }[medal]; g.state.cash += pay; g.big(medal[0] + medal.slice(1).toLowerCase(), `${a.t.toFixed(1)} s, +${fmtMoney(pay)}`, 4); g.skill('driving', medal === 'GOLD' ? 6 : 3); return this.endAct(); } const n = a.cps[a.i]; g.missions.marker = { x: n[0], z: n[1] }; g.gps.set(g.missions.marker); }
    } else if (a.kind === 'taxi') {
      const v = P.vehicle; if (!v || !v.T.taxi || g.input.hit('KeyJ')) { g.toast(`Taxi shift over: <b>${a.fares}</b> fares, <b>${fmtMoney(a.earned)}</b>.`); return this.endAct(); }
      if (a.stage === 'find') {
        const n = g.graph.list.filter(n => { const d = hyp(n.x - v.x, n.z - v.z); return d > 120 && d < 350; });
        const pick = R.pick(n.length ? n : g.graph.list); a.pick = { x: pick.x + 9.5, z: pick.z + 9.5 }; a.stage = 'goto';
        a.fare = g.peds.spawn(g.peds.makeLook(R() < 0.5 ? 'tourist' : 'civ'), a.pick.x, a.pick.z, { role: 'civ', state: 'script' }); a.fare.keep = true; a.fare.scriptAnim = 'hail'; a.fare.h = Math.atan2(v.x - a.pick.x, v.z - a.pick.z);
        g.missions.marker = a.pick; g.gps.set(a.pick); g.hud.objective('Pick up the <b>fare</b>.');
      } else if (a.stage === 'goto') {
        if (a.fare.dead || a.fare.removed) { g.toast('That fare is gone. Finding another.'); a.fare = null; a.stage = 'find'; return; }
        a.fare.h += angDiff(a.fare.h, Math.atan2(v.x - a.fare.pos.x, v.z - a.fare.pos.z)) * Math.min(1, dt * 4);
        if (near(v, a.pick.x, a.pick.z, 10) && v.speed < 2) { a.stage = 'board'; a.w = 0; a.fare.scriptAnim = 'walk'; g.hud.objective('Wait for your <b>fare</b> to get in.'); }
      } else if (a.stage === 'board') {
        // they walk to the nearest back door
        a.w += dt; const f = a.fare, fx = Math.sin(v.h), fz = Math.cos(v.h), sd = (f.pos.x - v.x) * fz - (f.pos.z - v.z) * fx > 0 ? 1 : -1, tx = v.x + fz * sd * (v.T.W / 2 + 0.45) - fx * 0.7, tz = v.z - fx * sd * (v.T.W / 2 + 0.45) - fz * 0.7, d = hyp(tx - f.pos.x, tz - f.pos.z);
        if (f.dead) { a.fare = null; a.stage = 'find'; return; } if (v.speed > 4) { a.stage = 'goto'; f.scriptAnim = 'hail'; return; }
        if (d > 0.35 && a.w < 7) { f.move(dt, tx - f.pos.x, tz - f.pos.z, 1.9); f.scriptAnim = 'walk'; f.scriptSpeed = 1.9; }
        else {
          f.char.root.visible = false; f.inVehicle = v; a.stage = 'drive'; g.audio.board(0.6, v.x, v.z);
          const dests = [[POI.cityHall.x + 40, 40, 'City Hall'], [-512, -505, 'the Art Museum'], [450, 110, 'Independence Hall'], [300, 508, 'South Street'], [150, -45, 'Reading Terminal'], [-890, 9, '30th Street Station'], [326, 706, "Pops' Steaks"], [716, -50, "Penn's Landing"]];
          const d = R.pick(dests.filter(q => hyp(q[0] - v.x, q[1] - v.z) > 300)); a.dest = { x: d[0], z: d[1] }; a.t = 0; a.dist = hyp(d[0] - v.x, d[1] - v.z);
          g.hud.subtitle(`<b>Fare:</b> ${d[2]}, please. And step on it, I'm late!`, 3); g.missions.marker = a.dest; g.gps.set(a.dest); g.hud.objective(`Drive to <b>${d[2]}</b>.`);
        }
      } else if (a.stage === 'drive') {
        a.t += dt;
        if (near(v, a.dest.x, a.dest.z, 12) && v.speed < 2) {
          const pay = Math.round(15 + a.dist * 0.05 + Math.max(0, 60 - a.t) * 0.6); g.state.cash += pay; a.earned += pay; a.fares++; g.audio.cash(); g.toast(`Fare paid <b>${fmtMoney(pay)}</b>`);
          const f = a.fare, sd = -1; f.inVehicle = null; f.setPos(v.x + Math.cos(v.h) * sd * (v.T.W / 2 + 0.6), v.z - Math.sin(v.h) * sd * (v.T.W / 2 + 0.6), v.h); f.char.root.visible = true; f.state = 'talk'; f.prevState = 'walk'; f.talkAnim = 'give'; f.t = 1.2; f.loop = g.peds.sidewalkLoop(g.peds.blocks.reduce((b, q) => hyp(q.cx - v.x, q.cz - v.z) < hyp(b.cx - v.x, b.cz - v.z) ? q : b)); f.li = 0; f.dir = 1; f.walkSpeed = 1.4; f.keep = false; g.audio.board(0.6, v.x, v.z); a.fare = null; a.stage = 'find';
          g.hud.subtitle(`<b>Fare:</b> ${R.pick(['Keep the change.', 'Smooth ride. Appreciate it.', 'You drive like my cousin. Not a compliment.'])}`, 2.5);
        }
      }
    }
  }
  endAct() { const g = this.g; this.act?.end?.(); if (this.act?.s) g.court.stop(this.act.s); g.player.control = null; g.player.hold = false; if (this.act?.fare && !this.act.fare.removed) { this.act.fare.keep = false; if (!this.act.fare.dead) this.act.fare.state = 'walk'; } if (this.act?.fare) { this.act.fare.char.root.visible = true; this.act.fare.inVehicle = null; } this.act = null; g.hud.timer(null); g.hud.objective(''); g.hud.meter(false); g.missions.marker = null; g.gps.set(g.state.waypoint); }
}
void blockRect; void route;
