// Chapter 4, after the heist: somebody has the tape. Six missions, three endings, and what each ending leaves behind.
// The missions run through the normal engine (missions.js). This file adds what they share: staged scenes with a camera
// of their own, actors who take direction, and the people who are still around once it is over.
import * as THREE from 'three';
import { Boat } from './boat.js';
import { DOCKS, WALK } from './river.js';
import { sweepSphere } from './camera.js';
import { heightAt } from './city.js';
import { makePistol } from './peds.js';
import { go } from './jobs.js';
import { Racer } from './races.js';
import { ridden } from './bikebody.js';
import { makeFood } from './missions.js';
import { Builder } from './kit.js';
import { drawWithin } from './still.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';

const near = (a, b, r) => hyp(a.x - b.x, a.z - b.z) < r, noop = () => {}, smooth = (k) => k * k * (3 - 2 * k);
const turn = (p, q, dt, k = 6) => { const x = q.x - p.pos.x, z = q.z - p.pos.z; if (hyp(x, z) > 0.2) p.h += angDiff(p.h, Math.atan2(x, z)) * Math.min(1, dt * k); };
const stand = (p, anim = 'idle') => { if (p.scriptAnim !== anim) p.char.anim = ''; p.scriptSpeed = 0; p.scriptAnim = anim; };
const STAND = { x: 326, z: 716 }, LOT = { x: 640, z: 722 }, ROOM = 3000, DEBT = 15000;

// ---------------- who's who ----------------
const LOOK = {
  Pops: { cast: 'staff', female: false, hat: 'paper', tintShirt: null, tintPants: null, seed: 66 },
  Sal: { cast: 'suit', female: false, tintShirt: null, tintPants: null, build: 1.12, seed: 19 },
  Tommy: { female: false, body: 'Male_Adult_17', tintShirt: '#6e1f2b', build: 1.1, tough: true },
  Walt: { female: false, body: 'Male_Adult_14', tintShirt: '#8a7a55', seed: 8 },
  Lenny: { female: false, body: 'Male_Adult_18', tintShirt: '#2b3f5c', seed: 4 },
  Dolores: { female: true, body: 'Female_Adult_08', tintShirt: '#efe6d2', seed: 12 },
  Mother: { female: true, body: 'Female_Adult_15', tintShirt: '#1d1c20', tintPants: '#1d1c20', seed: 3 },
  goon1: { female: false, body: 'Male_Adult_09', tintShirt: '#2c2c30', build: 1.12, tough: true },
  goon2: { female: false, body: 'Male_Adult_18', tintShirt: '#40302a', build: 1.08, tough: true },
  goon3: { female: false, body: 'Male_Adult_10', tintShirt: '#23303a', build: 1.1, tough: true },
  cop: { female: false, badge: true, cast: 'cop', tintShirt: null, tintPants: null },
};

// ---------------- things to hold ----------------
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), geos = {};
const MAKE = {
  bag: (B) => { B.box('v', 0.24, 0.32, 0.15, '#b98f5c', 0, -0.18, 0); B.box('v', 0.245, 0.05, 0.155, '#a37a49', 0, -0.03, 0); B.box('v', 0.1, 0.12, 0.152, '#8d6a3f', 0.05, -0.26, 0); },
  tape: (B) => { B.box('v', 0.19, 0.105, 0.026, '#17181b', 0, 0, 0); B.box('v', 0.13, 0.05, 0.028, '#e8e2d0', 0, 0.015, 0); },
  book: (B) => { B.box('v', 0.17, 0.23, 0.03, '#8c1f1c', 0, 0, 0); B.box('v', 0.155, 0.216, 0.022, '#efe8d4', 0.012, 0, 0); },
  photo: (B) => { B.box('v', 0.15, 0.1, 0.003, '#f3efe2', 0, 0, 0); B.box('v', 0.135, 0.085, 0.004, '#4b4f55', 0, 0, 0); },
  // Worn on the head bone: x to the side, y up, z out of the face
  shades: (B) => { for (const s of [-1, 1]) { B.box('v', 0.046, 0.03, 0.006, '#3a2413', s * 0.031, 0.1, 0.112, s * 0.16); B.box('v', 0.05, 0.005, 0.007, '#8a6c30', s * 0.031, 0.116, 0.112, s * 0.16); B.box('v', 0.004, 0.005, 0.1, '#8a6c30', s * 0.072, 0.108, 0.058); } B.box('v', 0.014, 0.004, 0.006, '#8a6c30', 0, 0.108, 0.115); },
};
const WEARS = { Sal: 'shades' };
const dress = (p, n) => { if (!WEARS[n]) return; const h = new THREE.Group(); h.quaternion.copy(p.char.rig.headQ); h.add(new THREE.Mesh(geoOf(WEARS[n]), VC)); p.char.bones.Head.add(h); };
const geoOf = (kind) => (geos[kind] ||= (() => { const B = new Builder(); MAKE[kind](B); return B.merge(B.parts.v); })());
const thing = (kind) => { const o = new THREE.Group(), m = new THREE.Mesh(geoOf(kind), VC); m.castShadow = true; if (kind === 'bag') m.rotation.x = Math.PI / 2; o.add(m); return o; };

// ---------------- the missions ----------------
const MISSIONS = [
  {
    id: 'exactchange', title: 'Exact Change', giver: 'Pops', letter: 'P', color: '#ffe14d', x: STAND.x, z: STAND.z, after: ['heist'], chapter: 4,
    brief: 'Somebody slid an envelope under Pops\' door. It has your picture in it.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player, tr = g.features.trains; S.begin(c); let pops;
      yield* S.cut(() => { S.lead('dez'); S.stage(331, 712); S.put('dez', 329.4, 711.8, Math.PI / 2); pops = S.actor('Pops', 331.4, 712, -Math.PI / 2); S.scene(['Dez', pops]); S.shot([324.5, 1.9, 706.6], [330.4, 1.25, 712], [326, 1.75, 708.3], 7); });
      yield* S.say('Pops', 'Somebody slid this under my door. No stamp. I hate that.', 'give'); S.hold('photo');
      yield* S.say('Dez', 'That\'s me. In the vault.');
      yield* S.say('Pops', 'It\'s a nice one of you. You look rested.', 'shrug');
      yield* S.say('Dez', '"Ten grand. Orange line, northbound out of Washington Ave. Leave the bag and walk away."');
      yield* S.say('Pops', 'I packed a bag already. Twenty singles on top, the rest is menus.', 'give'); S.hold('bag');
      yield* S.say('Dez', 'You\'re ripping off a blackmailer.');
      yield* S.say('Pops', 'I\'m advertising. See who picks it up, and see who he takes it to.', 'point');
      S.action(); S.carry('bag'); S.leave(pops);
      const st = tr.stop(0, 6); c.obj('Take the bag down to <b>Ellsworth-Federal station</b> on Broad.'); c.mark(st.x, st.z);
      const under = () => tr.on && tr.line === 0, T = () => tr.tr[1]; let walt = null, bag = null, state = 'wait', off = 0;
      yield c.until(() => under() && tr.at >= 5 && !g._fade); c.mark(null); c.obj('Get on the next <b>northbound</b> train.<small>Tap in at the gate, then the platform marked Northbound</small>');
      // Walt is already on the train when it comes in: he rides in with the other passengers, then waits by a door
      c.tick(() => {
        if (state === 'street') return; if (!under()) { if (!g._fade && state !== 'wait') c.fail('You left the bag behind.'); return; }
        const t = T(); if (walt?.removed) walt = null; if (walt && walt.pos.z < ROOM + 7 && walt.pos.x > -20) walt.pos.y = 0; // the car floor, whatever is under it
        if (state === 'wait') {
          if (!walt && t.mode === 'in' && t.x < -40) { const q = tr.spotIn(t, 9, 0); walt = S.actor('Walt', q.x, ROOM + q.z, Math.PI / 2); walt.pos.y = 0; walt.ride = 1; walt.trip = null; tr.folk.push(walt); }
          const i = tr.folk.indexOf(walt); if (walt && t.mode === 'dwell' && i >= 0) tr.folk.splice(i, 1); if (walt && t.mode === 'out' && i < 0) tr.folk.push(walt);
          if (tr.ride?.k === 1 && walt) state = 'ride'; else if (tr.ride?.k === 0) c.fail('That was the southbound. The whole plan was north.');
        } else if (state === 'gone' && walt?.pos.x < -36.6) g.peds.remove(walt); else if (tr.at < 4 || tr.ride?.to < 4) c.fail(state === 'gone' ? 'You rode right past your stop.' : 'You rode right past the drop.');
      });
      yield c.until(() => state === 'ride'); c.obj('Leave the bag <b>on the train floor</b> and step away from it.');
      let hit = false; yield c.until(() => { if (hit) return true; S.ask('Leave the bag', () => { hit = true; }); return false; });
      P.act('pickup', 1.1); yield c.wait(0.6); { const h = P.ped.h, x = P.ped.pos.x + Math.sin(h) * 0.35; bag = S.lay('bag', x, 0.34, ROOM + tr.spotIn(T(), 0, 0).z); S.carry(null); }
      let w = 0; yield c.until(() => (w += c.dt) > 1.4 && (w > 9 || !near(P.ped.pos, bag.position, 2.6))); c.obj('Somebody wants that bag. <b>Watch who</b>.');
      const bx = bag.position.x - 0.5 * Math.sign(bag.position.x - walt.pos.x || 1), bz = bag.position.z; yield c.until(() => S.glide(walt, bx, bz, 1.7, c.dt)); stand(walt, 'pickup'); yield c.wait(0.8); S.lift(bag); walt.char.hold(thing('bag')); stand(walt, 'lookout'); S.sub('Dez', 'Him? That guy looks like a substitute teacher.');
      c.obj('Get off where <b>he</b> gets off.'); c.markFollow(null);
      yield c.until(() => { const t = T(); if (tr.at === 4 && !tr.ride && t.mode === 'dwell' && t.open > 0.9) { t.t = Math.min(t.t, 6); return true; } return false; });
      { const x = tr.door(T(), walt.pos.x), w0 = walt; yield c.until(() => S.glide(w0, x, ROOM + 6.15, 1.7, c.dt)); yield c.until(() => S.glide(w0, x, ROOM + 3.4, 1.7, c.dt)); w0.ride = -1; tr.folk.push(w0); tr.toStreet(w0, 1.8); }
      state = 'gone'; c.obj('<b>Follow him</b> up to the street.<small>Give him some room</small>');
      yield c.until(() => { if (tr.at === 4 && tr.ride) return false; if (tr.on) return false; return !g.inside; }); state = 'street';
      if (walt && !walt.removed) g.peds.remove(walt); walt = S.actor('Walt', -31, 190, -Math.PI / 2); walt.char.hold(thing('bag')); const tommy = S.actor('Tommy', -88, 190.2, Math.PI / 2); stand(tommy, 'lookout');
      // the tail: he checks over his shoulder every so often
      let look = 7, back = 0, wary = 0, lost = 0; c.obj('Tail him along <b>Walnut Street</b>. Don\'t get close, don\'t get lost.'); c.markFollow(walt);
      yield c.until(() => {
        const d = hyp(P.pos.x - walt.pos.x, P.pos.z - walt.pos.z), seen = g.features.stealth.sees(walt, back > 0 ? 21 : 9);
        if (back > 0) { back -= c.dt; walt.h += angDiff(walt.h, Math.PI / 2) * Math.min(1, c.dt * 7); if (back <= 0) { look = 7 + R() * 3; stand(walt); c.obj('Tail him along <b>Walnut Street</b>. Don\'t get close, don\'t get lost.'); } }
        else { go(walt, -86.4, 190, 1.75, c.dt); if ((look -= c.dt) <= 0) { back = 2.4; stand(walt, 'lookout'); c.obj('He\'s <b>looking back</b>. Hang back or get behind something.'); } }
        wary = clamp(wary + (d < 4.5 ? 1.2 : seen ? 0.75 : -0.12) * c.dt, 0, 1); g.hud.meter(wary > 0.06, wary, [0, wary]); if (wary >= 1) { c.fail('Walt from the subway saw you.'); return false; }
        lost = d > 60 ? lost + c.dt : 0; if (lost > 5) { c.fail('He got away with a bag of menus.'); return false; } return walt.pos.x < -86;
      });
      g.hud.meter(false); c.mark(null); yield* S.cut(() => { S.stage(-87, 190, 7); walt.setPos(-85.6, 190, -Math.PI / 2); tommy.setPos(-87.3, 190.1, Math.PI / 2); S.put('dez', -79.6, 191, -Math.PI / 2); S.scene([walt, tommy]); S.shot([-80.2, 1.7, 192.4], [-86.6, 1.3, 190], [-82, 1.65, 191.9], 6); });
      yield* S.say('Tommy', 'You got it? You got it?'); yield* S.say('Walt', 'It\'s heavy. It\'s a good heavy.', 'give');
      walt.char.hold(null); tommy.char.hold(thing('bag')); yield* S.say('Tommy', 'Menus. It\'s menus.', 'yell'); yield* S.say('Walt', 'There\'s a coupon.', 'shrug');
      yield* S.say('Tommy', 'Sal\'s gonna kill me. Sal\'s gonna kill me.', 'nervous'); yield* S.say('Walt', 'You said that.'); yield* S.say('Tommy', 'It was worth sayin\' twice.');
      S.scene([walt, tommy, 'Dez']); yield* S.say('Dez', 'Tommy. Tommy.', 'point'); tommy.char.hold(null); S.free(tommy); tommy.flee(P.ped.pos); stand(walt, 'handsup'); S.action();
      c.obj('Have a word with <b>the other one</b>.'); c.mark(walt.pos.x, walt.pos.z); yield* S.press(c, 'Talk to him', () => near(P.ped.pos, walt.pos, 2.6));
      yield* S.cut(() => { S.stage(-85.6, 190, 5); S.put('dez', -84, 190.2, -Math.PI / 2); walt.setPos(-85.8, 190, Math.PI / 2); S.scene(['Dez', walt]); S.shot([-83.4, 1.6, 194], [-85, 1.3, 190], [-84.2, 1.6, 193.4], 6); });
      yield* S.say('Walt', 'I\'m Walt! I do the tapes at the bank! Nobody ever remembers the guy who does the tapes!', 'handsup'); yield* S.say('Dez', 'Who\'s got the tape, Walt?');
      yield* S.say('Walt', 'Sal. The loan guy. He gave me three hundred bucks and a space heater.', 'shrug'); yield* S.say('Dez', 'You sold me for a space heater.');
      yield* S.say('Walt', 'It\'s ceramic.'); yield* S.say('Dez', 'Where does he keep it?', 'point'); yield* S.say('Walt', 'His club, on Christian Street. There\'s a machine in the back office. Please don\'t tell my wife about the heater.', 'nervous');
      S.action(); S.leave(walt); g.feed('@subwaysandwich', 'Guy on the orange line just stole a bag of menus. This city, man.'); c.reward(300, { rel: 2 });
    },
  },
  {
    id: 'membersonly', title: 'Members Only', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: 262, z: 606.4, after: ['exactchange'], chapter: 4,
    brief: 'The tape is in the back office of Sal\'s social club on Christian Street. Go in quiet.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player, E = g.features.stealth, D = S.club; S.begin(c); const mx = c.m.x, mz = c.m.z;
      yield* S.cut(() => { S.lead('dez'); S.stage(mx, mz); S.put('dez', mx - 0.8, mz + 0.2, Math.PI / 2); S.put('gina', mx + 0.9, mz, -Math.PI / 2); S.scene(['Dez', 'Gina']); S.shot([mx - 5, 2, mz - 6.5], [mx, 1.3, mz], [mx - 3.4, 1.8, mz - 4.6], 6); });
      yield* S.say('Gina', 'Sons of Abruzzi Social Club. Not one of them\'s from Abruzzi. Sal\'s from Delaware.'); yield* S.say('Dez', 'You\'re the quiet one. Why am I going in?', 'shrug');
      yield* S.say('Gina', 'I collected for Sal for two years. They know my walk.'); yield* S.say('Dez', 'What\'s wrong with my walk?'); yield* S.say('Gina', 'Nothing. Do less of it.'); yield* S.say('Dez', 'And if they see me?');
      yield* S.say('Gina', 'Then you\'re joining.', 'point'); S.action(); c.obj('Go into <b>the club</b>.'); c.mark(D.x, D.z);
      const inClub = () => g.inside?.id === 'sonsclub' && !g._fade; yield c.until(inClub);
      c.g.toast('<b>Z</b> to crouch. Stay behind them, or take them down from behind with <b>E</b>.', 7);
      const G = [ // each one walks his own little round: [x, z, seconds to wait, way to face]
        { name: 'goon1', at: [[-3.2, 1.7, 4, Math.PI], [-4.8, 1.8, 5, -Math.PI / 2], [0.9, 1.7, 2.5, Math.PI]] },
        { name: 'goon3', at: [[0.1, -0.3, 6, 0], [4.2, -0.3, 2, Math.PI * 0.75]] },
        { name: 'goon2', at: [[0.7, -6.9, 5, Math.PI], [-1.5, -6.9, 8, Math.PI]] },
      ].map((o) => { const p = S.actor(o.name, o.at[0][0], ROOM + o.at[0][1], o.at[0][3], { foe: true, role: 'thug', health: 90 }); p.vital = false; p.pos.y = 0; return { p, at: o.at, i: 0, w: 1 + R() * 2, wary: 0, told: 0 }; });
      const doze = S.actor('goon3', -5.6, ROOM + 5.6, Math.PI / 2, { foe: true }); doze.pos.y = 0; stand(doze, 'sit'); doze.vital = true; let snore = 3, calm = 2.5; // a moment to find your feet by the bar
      // the two inside walls are thinner than the steps the sight test takes, so look for them here: [z, where the gap starts, where it ends]
      const wall = (a, b) => [[0.9, 3.4, 6.1], [-4, -6.3, -2.4]].some(([z, g0, g1]) => { z += ROOM; if ((a.z > z) === (b.z > z)) return false; const x = a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z); return x < g0 || x > g1; });
      c.tick(() => {
        if (S.done || g._fade) return; if (!inClub()) { g.hud.meter(false); return; } let top = 0; const me = P.ped.pos; calm -= c.dt;
        for (const o of G) {
          const p = o.p; if (p.dead || p.down > 0 || p.taken || p.removed) { o.wary = 0; continue; } if (p.state !== 'script') { p.state = 'script'; o.wary = 0.5; }
          const d = hyp(me.x - p.pos.x, me.z - p.pos.z), eye = calm < 0 && E.sees(p, 11) && !wall(p.pos, me), ear = calm < 0 && E.loud > 0 && d < 6, body = G.some((q) => q !== o && q.p.down > 0 && E.notices(p, q.p.pos.x, q.p.pos.z, 8) && !wall(p.pos, q.p.pos));
          o.wary = clamp(o.wary + (eye ? (d < 3.5 ? 1.7 : d < 7 ? 0.8 : 0.4) : ear ? 0.6 : body ? 0.7 : -0.32) * c.dt, 0, 1); top = Math.max(top, o.wary);
          if (o.wary > 0.32) { stand(p, 'lookout'); if (eye || ear) turn(p, me, c.dt, 4); if (g.time > o.told) { o.told = g.time + 9; g.hud.subtitle(`<b>Sal's guy:</b> ${body ? 'Yo. Yo, get up. Who did this?' : R.pick(['Richie? That you?', 'Somebody there?', 'We\'re closed. Hello?'])}`, 2.4); p.char.say(1.6); } if (o.wary >= 1) { c.fail('Sal\'s guys made you.'); return; } continue; }
          const a = o.at[o.i]; if (go(p, a[0], ROOM + a[1], 1.25, c.dt) < 0.4) { p.h += angDiff(p.h, a[3]) * Math.min(1, c.dt * 5); if ((o.w -= c.dt) <= 0) { o.i = (o.i + 1) % o.at.length; o.w = o.at[o.i][2]; } }
        }
        if (E.loud > 0 && near(me, doze.pos, 4) && !(doze.sayT > 0)) { stand(doze, 'startle'); c.fail('You woke up Uncle Carmine.'); return; }
        if ((snore -= c.dt) <= 0 && near(me, doze.pos, 8)) { snore = 6; g.audio.burst({ dur: 0.9, freq: 190, type: 'lowpass', gain: 0.12, tone: 0.05, toneF: 70, x: doze.pos.x, z: doze.pos.z }); }
        g.hud.meter(top > 0.05, top, [0, top]);
      });
      const V = { x: S.vcr.x, z: ROOM + S.vcr.z }; c.obj('Sneak to the <b>back office</b> and get the tape.<small>Somebody\'s asleep by the TV. Keep it that way</small>');
      yield* S.work(c, V, 1.5, 'Hold <kbd>E</kbd> to work the tape loose', 3.5, inClub, () => c.mark(D.x, D.z));
      g.audio.cash(); S.hold('tape'); g.toast('You also took <b>$500</b> out of the card money.'); c.obj('Get <b>out</b> the way you came.'); c.mark(g.interiors.room.exit.x, g.interiors.room.exit.z);
      yield c.until(() => !g.inside && !g._fade); S.done = true; g.hud.meter(false); c.mark(null);
      yield* S.cut(() => { S.stage(mx, mz); S.put('dez', mx - 0.8, mz + 0.2, Math.PI / 2); S.put('gina', mx + 0.9, mz, -Math.PI / 2); g.env.setHour(g.env.hour + 1); S.scene(['Dez', 'Gina']); S.shot([mx + 4.5, 1.8, mz - 5.5], [mx, 1.3, mz], [mx + 3, 1.7, mz - 4], 7); g.hud.big('An hour later', '', 2); });
      yield* S.say('Gina', 'I watched the whole thing at my cousin\'s. Eleven minutes of it standing up.'); yield* S.say('Dez', 'And? How do I look?');
      yield* S.say('Gina', 'It\'s a wedding, Dez. Sal\'s niece. There\'s a conga line.', 'shrug'); yield* S.say('Dez', 'Is the bank on there anywhere?'); yield* S.say('Gina', 'A man cries during the Electric Slide. That\'s as close as it gets.');
      yield* S.say('Dez', 'So where\'s ours?'); yield* S.say('Gina', 'There was a note in the box. "Lenny, make copies." He drew a smiley face.'); S.action(); S.carry(null); c.reward(500, { rel: 3 });
    },
  },
  {
    id: 'berewind', title: 'Be Kind, Rewind', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: 709.6, z: 584, after: ['membersonly'], chapter: 4,
    brief: 'Sal\'s nephew Lenny is riding around town trying to get a tape copied. Catch him.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player, C = g.features.races.course('crosstown'); S.begin(c); const { x: mx, z: mz } = c.m; let mine, his, lenny;
      yield* S.cut(() => {
        S.lead('dez'); S.stage(mx, mz); S.clear(702, 562, 34); S.put('dez', mx + 0.3, mz + 0.9, Math.PI); S.put('gina', mx + 0.2, mz - 0.9, 0);
        mine = c.car('street', 705.6, mz - 3, Math.PI, { color: '#d9641b', free: true }); mine.owned = true; his = c.car('cruiser', 702.6, 552, Math.PI, { color: '#16171a' }); his.look = { ...LOOK.Lenny }; his.held = true; his.locked = true;
        S.scene(['Dez', 'Gina']); S.shot([mx + 1.5, 1.7, mz + 5.5], [703.5, 1.1, 566], [mx + 1, 1.6, mz + 4.6], 5);
      });
      yield* S.say('Gina', 'Lenny. Sal\'s nephew. He\'s been to four copy shops. Nobody does VHS.'); yield* S.say('Dez', 'So where\'s he going now?');
      yield* S.say('Gina', 'There\'s a guy at Broad and Passyunk with two VCRs.', 'point'); yield* S.say('Dez', 'Whose bike is this?'); yield* S.say('Gina', 'Yours, if you don\'t scratch it. If you do, it\'s my cousin\'s.'); S.action();
      c.obj('Get on <b>the bike</b>.'); c.mark(mine.x, mine.z); c.failIf(() => mine.dead, 'You killed the bike.'); yield c.until(() => P.vehicle);
      const run = new Racer({ g, course: C, phase: 'go' }, his, { skill: 0.72, nerve: 0.5 }); run.react = 0.6; for (let i = 0; i < run.speeds.length; i++) run.speeds[i] = Math.min(run.speeds[i], 23); his.mode = 'cop'; let nerve = 0, far = 0, fell = false; // 'cop': driven by somebody else
      S.sub('Lenny', 'Aw, come on. I got a coupon that expires today!'); c.obj('Stay on <b>Lenny\'s tail</b> until he cracks.<small>Broad and Passyunk is where he wins</small>'); c.markFollow({ pos: his });
      yield c.until(() => {
        if (fell) return true; const d = hyp(P.pos.x - his.x, P.pos.z - his.z); g.gps.t = 1; g.gps.path = [{ x: his.x, z: his.z }];
        if (!ridden(his) && !lenny) { lenny = g.peds.list.filter((p) => p.look === his.look || p.look.body === LOOK.Lenny.body && near(p.pos, his, 14)).sort((a, b) => hyp(a.pos.x - his.x, a.pos.z - his.z) - hyp(b.pos.x - his.x, b.pos.z - his.z))[0]; if (lenny) { fell = true; return true; } }
        run.band = d > 90 ? 0.55 : d > 55 ? 0.78 : d > 30 ? 0.92 : 1; run.drive(c.dt); if (run.out || his.dead) { c.fail('The tape went up with the bike.'); return false; }
        nerve = clamp(nerve + (d < 14 ? 1 / 17 : d < 26 ? 1 / 26 : d < 45 ? 1 / 60 : -1 / 40) * c.dt, 0, 1); g.hud.meter(true, nerve, [0, nerve]); far = d > 170 ? far + c.dt : 0;
        if (nerve > 0.5 && !run.told) { run.told = true; S.sub('Lenny', 'Quit followin\' me! I\'m a nervous rider!'); } if (far > 4) { c.fail('Lenny lost you.'); return false; } if (run.i > C.N - 14) { c.fail('Lenny got to the guy with two VCRs.'); return false; }
        if (nerve >= 1 && his.speed > 4) { S.sub('Lenny', 'Okay! Okay! I\'m stoppin\'! I\'m not stoppin\'!'); lenny = g.features.bikes.throwRider(his, his.vx, his.vz, null, 6); return true; } return false;
      });
      g.hud.meter(false); his.mode = 'parked'; his.locked = false; S.hire('Lenny', lenny); lenny.health = Math.max(lenny.health, 60); if (lenny.down > 0) lenny.down = Math.min(lenny.down, 2.5); lenny.scriptAnim = 'groan';
      c.obj('Get the <b>tape</b> off Lenny.'); c.markFollow(lenny); yield* S.press(c, 'Take the tape', () => near(P.pos, lenny.pos, 3.2) && !P.vehicle && !(lenny.down > 0)); const lx = lenny.pos.x, lz = lenny.pos.z;
      yield* S.cut(() => { S.clear(lx, lz, 5, lenny); const a = Math.atan2(P.ped.pos.x - lx, P.ped.pos.z - lz); S.put('dez', lx + Math.sin(a) * 1.5, lz + Math.cos(a) * 1.5, a + Math.PI); lenny.h = a; S.scene(['Dez', lenny]); S.side(P.ped, lenny, 3.6); });
      yield* S.say('Lenny', 'My uncle\'s gonna kill me. I just got this jacket.', 'nervous'); yield* S.say('Dez', 'The tape, Lenny.', 'give'); S.hold('tape');
      yield* S.say('Lenny', 'That\'s the only one, I swear. Sal don\'t know how to make a copy. Sal don\'t know how to make toast.', 'shrug'); yield* S.say('Dez', 'How\'d he even know to go buy it?');
      yield* S.say('Lenny', 'He knew about the bank before it was the bank. Some guy called him up.'); yield* S.say('Dez', 'What guy?'); yield* S.say('Lenny', 'Old guy. You could smell the onions over the phone.', 'shrug');
      S.close(P.ped, 1.1); yield* S.say('Dez', '...Say that again.', 'idle', 2.6); S.action(); S.carry(null); S.leave(lenny); g.toast('The bike is <b>yours</b>. It has one scratch.'); c.reward(600, { rel: 4 });
    },
  },
  {
    id: 'keeptalking', title: 'Keep Him Talking', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: 716, z: -84, after: ['berewind'], chapter: 4,
    brief: 'Sal wants a sit-down at Penn\'s Landing. Dez talks. Gina goes through his trunk.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player; S.begin(c); const at = { x: 768, z: -62 }, K = { x: 705.4, z: -52 }; let car, sal, goon;
      yield* S.cut(() => { S.lead('dez'); S.stage(716, -84); S.put('dez', 715.2, -83.8, Math.PI / 2); S.put('gina', 716.8, -84, -Math.PI / 2); S.scene(['Dez', 'Gina']); S.shot([719, 1.9, -91], [716, 1.3, -84], [718, 1.8, -89], 7); });
      yield* S.say('Gina', 'Sal called. He wants a sit-down.'); yield* S.say('Dez', 'We burned his tape. What\'s he got?'); yield* S.say('Gina', 'He doesn\'t know that yet. He keeps everybody he owns in a red book, in the trunk of his car.');
      yield* S.say('Dez', 'So you do the car. What do I do?', 'shrug'); yield* S.say('Gina', 'Keep him talking. Ask him about himself. He\'s been waiting his whole life.', 'point');
      yield* S.cut(() => {
        S.stage(at.x, at.z, 9); S.clear(K.x, K.z, 9); car = c.car('sedan', K.x, K.z, Math.PI, { color: '#101113', locked: true }); sal = S.actor('Sal', at.x + 1, at.z, -Math.PI / 2); goon = S.actor('goon1', at.x + 1.6, at.z + 2.4, -Math.PI / 2); stand(goon, 'nervous'); stand(goon);
        S.put('dez', at.x - 0.9, at.z, Math.PI / 2); S.put('gina', 719, -26, Math.PI); S.scene(['Dez', sal]); S.shot([at.x - 7, 2.2, at.z - 5], [at.x, 1.3, at.z], [at.x - 5, 1.9, at.z - 3.6], 6);
      });
      yield* S.say('Sal', 'So you\'re the kid from the bank. I pictured taller.'); yield* S.say('Dez', 'I pictured a guy with a chair.'); yield* S.say('Sal', 'I stand. It keeps the meetings short.');
      const Q = [ // what you can bring up, how he takes it (1 good, 0 so-so, -1 bad)
        [['How\'d you get started?', 'Seventeen, I lent my priest forty bucks. I still own the priest.', 1], ['Nice weather.', 'It\'s weather.', 0], ['Is that a rental suit?', 'My tailor\'s dead and he dresses better than you.', -1]],
        [['Delaware, huh?', 'Who told you Delaware?', -1], ['What\'s with the bird on your car?', 'It\'s an eagle. It\'s a pigeon. The guy quoted me for an eagle.', 1], ['You come here a lot?', 'It\'s the river. It comes to me.', 0]],
        [['Who do you like Sunday?', 'I like whoever owes me less.', 0], ['Lenny doing okay?', 'We don\'t say that name today.', -1], ['Tell me about the wedding.', 'Four hundred people. I cried once, in the Electric Slide. I got a condition.', 1]],
        [['Ever lose money on anybody?', 'One guy. He died owing. I sent his wife a bill and a ham.', 1], ['How much longer is this?', 'Why, you double-parked?', -1], ['You ever eat at Pops\'?', '...Why would you ask me that?', 0]],
        [['Any advice for me?', 'Never lend to family. Never borrow from friends. Never eat at a place with a view.', 1], ['You ever been arrested?', 'I been invited.', 0], ['I should get going.', 'You should get comfortable.', -1]],
      ];
      let q = 0, mind = 1, ask = 0.4, got = false, over = false, note = ''; const gina = P.leads.gina.ped, trunk = { x: K.x + 1.5, z: K.z + 2.6 }, bad = () => { c.fail('Sal got bored and looked at his car.'); };
      const task = () => (P.active === 'dez' ? c.obj(`Keep <b>Sal</b> talking.<small>${note || 'When he\'s going, press Tab to be Gina'}</small>`) : c.obj(`${got ? 'Get Gina <b>out of sight</b>' : 'Get the <b>red book</b> out of Sal\'s trunk'}.<small>Tab goes back to Dez when Sal runs out of things to say</small>`));
      const seat = () => { P.control = 'story'; S.on = true; S.quiet = true; S.over(P.ped, sal); g.gps.set(null); }, open = () => { g.hud.dialog(null); S.on = S.quiet = false; P.control = null; S.behind(); if (got) c.mark(719, -12); else c.mark(trunk.x, trunk.z); };
      S.hudOn(); S.swap = () => { if (P.active === 'dez') seat(); else open(); task(); }; seat(); task(); g.toast('Press <b>Tab</b> to switch between Dez and Gina.', 7);
      let hold = 0; yield c.until(() => {
        const dez = P.active === 'dez'; ask -= c.dt; mind = clamp(mind - c.dt / (dez ? 34 : 17), 0, 1); g.hud.meter(!(P.active === 'gina' && hold > 0), mind, [0, mind]); if (mind <= 0) { bad(); return false; }
        if (sal.sayT > 0) turn(sal, P.leads.dez.ped.pos, c.dt); else { turn(sal, mind < 0.3 ? car : P.leads.dez.ped.pos, c.dt, 3); if (mind < 0.3 && !sal.bored) { sal.bored = true; S.sub('Sal', 'Hang on. Did somebody just touch my car?'); } } if (mind > 0.4) sal.bored = false; turn(goon, mind < 0.3 ? car : sal.pos, c.dt, 3);
        if (dez) {
          if (ask <= 0) { const L = Q[q % Q.length]; if (!g.hud.choosing) g.hud.dialog(L.map((o) => o[0])); L.forEach((o, i) => { if (ask <= 0 && g.input.hit('Digit' + (i + 1))) { ask = 5.6; q++; g.hud.dialog(null); S.sub('Dez', o[0], 1.3); P.ped.char.say(1.2); S.next = { t: 1.4, fn: () => { S.sub('Sal', o[1], 4); sal.char.say(3.4); sal.sayT = 3.8; sal.sayAnim = o[2] < 0 ? 'point' : 'talk'; mind = clamp(mind + [-0.22, 0.25, 0.85][o[2] + 1], 0.05, 1); note = o[2] > 0 ? 'He\'s off. Press Tab to be Gina' : o[2] < 0 ? 'He didn\'t love that' : 'He\'s listening, sort of'; if (P.active === 'dez') task(); } }; } }); }
        } else {
          const me = gina.pos; if (near(me, sal.pos, 18)) { c.fail('Sal knows that walk.'); return false; }
          if (!got && near(me, trunk, 1.7) && !P.vehicle) { g.hud.prompt('Hold <kbd>E</kbd> to get into the trunk'); if (g.input.down('KeyE')) { if (!P.gesture) P.act('tinker', 1); hold += c.dt / 4.5; g.hud.meter(true, hold, [0, hold]); if (hold >= 1) { got = true; hold = 0; P.act('pickup', 1); S.hold('book'); g.audio.board?.(0.5, car.x, car.z); S.sub('Gina', 'Got it. He keeps it under the jumper cables.'); c.mark(719, -12); task(); } } else hold = Math.max(0, hold - c.dt * 0.3); } else hold = 0;
          if (got && me.z > -18) over = true;
        }
        return over;
      });
      S.swap = null; g.hud.meter(false); g.hud.dialog(null); c.mark(null); S.carry(null);
      yield* S.cut(() => { S.lead('dez'); S.put('dez', at.x - 0.9, at.z, Math.PI / 2); S.put('gina', 719, -12, 0); S.quiet = false; S.scene(['Dez', sal]); S.over(P.ped, sal); });
      yield* S.say('Sal', 'I like you. So here\'s how it goes. Half of what you make. Every week, forever.', 'point'); yield* S.say('Dez', 'And if I say no?'); yield* S.say('Sal', 'Then a detective gets a home movie in the mail.', 'shrug'); yield* S.say('Dez', 'I\'ll think about it.'); yield* S.say('Sal', 'Think with your wallet.', 'point');
      yield* S.cut(() => { S.wipe(sal, goon); S.vanish(car); S.stage(719, -12); S.put('dez', 718.2, -12, Math.PI / 2); S.put('gina', 720, -12, -Math.PI / 2); S.prop('gina', 'book'); S.scene(['Dez', 'Gina']); S.side(P.ped, gina, 4); });
      yield* S.say('Gina', 'Tommy, two hundred. Tommy, two hundred. He wrote Tommy down twice.'); yield* S.say('Dez', 'Anybody else we know?'); yield* S.say('Gina', 'Dez. Page nine.', 'idle', 2.2);
      yield* S.say('Dez', 'That says Pops.', 'idle', 2.2); yield* S.say('Gina', 'Forty thousand. Since 1998. He paid down five, the same day we hit the bank.'); yield* S.say('Dez', 'Five. Twenty percent for the laundry.'); yield* S.say('Gina', 'There\'s no laundry, Dez.', 'shrug', 3);
      S.action(); S.prop('gina', null); g.toast('Gina also took <b>$220</b> in parking change.'); c.reward(220, { rel: 5 });
    },
  },
  {
    id: 'wooder', title: 'Wooder', giver: 'Gina', letter: 'G', color: '#ff4fa3', x: STAND.x, z: STAND.z, after: ['keeptalking'], chapter: 4,
    brief: 'Time to ask Pops about page nine. Except the grill is on and nobody is standing at it.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player, W = g.features.water, dock = DOCKS.find((d) => d.id === 'southwark'); S.begin(c); let tommy, car;
      yield* S.cut(() => { S.lead('dez'); S.stage(331, 712); S.put('dez', 329.6, 711.8, Math.PI / 2); S.put('gina', 331.4, 712, -Math.PI / 2); tommy = S.actor('Tommy', 338, 710.6, -Math.PI / 2); car = c.car('muscle', 340, 705.4, Math.PI / 2, { color: '#5b3a8c', free: true }); S.scene(['Dez', 'Gina']); S.shot([325, 1.9, 706.4], [331, 1.3, 712], [326.6, 1.7, 708], 6); });
      yield* S.say('Gina', 'Grill\'s on. Nobody\'s on it.'); yield* S.say('Dez', 'He wouldn\'t run. He can\'t run. You\'ve seen his knees.', 'shrug');
      S.shot([333.4, 1.6, 708.2], [337, 1.4, 710.8], [333.8, 1.6, 708.8], 4); yield* S.walk(tommy, 333.4, 711.4, 3.4); S.scene(['Dez', 'Gina', tommy]);
      yield* S.say('Tommy', 'They got Pops. They got Pops! On a boat, on a boat!', 'yell'); yield* S.say('Dez', 'Whose boat?'); yield* S.say('Tommy', 'Sal\'s. Washington Avenue dock. They\'re takin\' him down the shore. Not the whole way.', 'nervous');
      yield* S.say('Gina', 'Why are you telling us?'); yield* S.say('Tommy', 'He never charged me for peppers. He never charged me for peppers.'); S.action(); S.leave(tommy); P.following = true;
      c.obj('Drive to the <b>Washington Avenue dock</b>.'); c.mark(dock.edge - 6, dock.z); yield c.until(() => near(P.pos, { x: dock.x, z: dock.z }, 42));
      // their boat is already leaving; yours is the one tied up
      let ours = W.boats.find((b) => b.T.motor && !b.dead && !b.skipper && near(b, dock, 16)); if (!ours) { ours = new Boat('speedboat'); ours.place(dock.x + dock.n * (WALK / 2 + ours.T.W / 2 + 0.16), dock.z - 1, Math.PI); ours.moor = { x: ours.x, z: ours.z, h: ours.h }; ours.dock = dock; W.add(ours); } ours.mine = true; ours.fuel = ours.T.fuel; ours.health = ours.maxHealth;
      const his = new Boat('speedboat', '#20242a'); his.place(838, 652, Math.PI); his.mode = 'sail'; W.add(his); S.boat = his; const pops = S.actor('Pops', 838, 652, Math.PI), helm = S.actor('goon1', 838, 652, Math.PI, { foe: true }), gun = S.actor('goon2', 838, 652, Math.PI, { foe: true }); helm.scrub = 0.5; stand(helm, 'steer'); stand(pops, 'sit'); gun.vital = true; gun.char.hold(makePistol()); his.driverPed = helm;
      const seats = [[helm, his.T.seat], [pops, { ...his.T.seat, x: -his.T.seat.x }], [gun, { x: 0, y: his.T.deck, z: -2.7 }]], way = [[866, 560], [874, 320], [955, 130], [930, -60], [874, -200], [874, -420], [940, -620], [1000, -480], [985, -150], [1000, 200], [900, 420], [874, 640], [940, 760], [1000, 560]]; let wi = 0, go2 = false, side = 0, far = 0, shot = 3; const q = {};
      const ride = () => { for (const [p, s] of seats) { if (p.removed) continue; his.at(s, q); p.pos.set(q.x, q.y, q.z); p.afloat = his; if (p !== gun || !go2) p.h = his.h; } };
      c.tick(() => {
        if (S.done) return; ride(); const d = hyp(P.pos.x - his.x, P.pos.z - his.z), I = his.input; if (his.dead) return c.fail('Pops was on that boat.'); if (his.speed < 0.1) his.vz = -0.12; if (!go2) { I.throttle = his.z > 612 ? 0.05 : 0; I.steer = I.brake = 0; return; } // a boat at a standstill is asleep to the physics: keep it nudged
        const w = way[wi]; if (hyp(w[0] - his.x, w[1] - his.z) < 30) wi = (wi + 1) % way.length; const want = d > 120 ? 0.4 : d > 60 ? 0.62 : side > 0.15 ? 0.6 : 0.78; I.throttle += clamp(want - I.throttle, -c.dt, c.dt * 0.7); I.brake = 0; I.steer = clamp(-angDiff(his.h, Math.atan2(w[0] - his.x, w[1] - his.z)) * 1.8, -1, 1);
        turn(gun, P.pos, c.dt); stand(gun, d < 70 ? 'aim' : 'idle'); if (d < 55 && d > 9 && (shot -= c.dt) <= 0) { shot = 1.6 + R() * 1.6; g.combat.npcShoot(gun, P.ped); }
      });
      S.sub('Gina', 'There! Black boat. That\'s him, that\'s the hat.'); c.obj('Take the <b>speedboat</b>.<small>Press F next to it</small>'); c.mark(ours.x - 1.5, ours.z); yield c.until(() => P.vehicle?.boat && P.vehicle.T.motor); const me = P.vehicle; go2 = true;
      c.obj('Catch <b>Sal\'s boat</b> and pull up alongside.'); c.markFollow({ pos: his }); c.failIf(() => me.dead, 'You sank. Pops didn\'t get to see it.'); S.sub('Pops', 'Dez! Mind the propeller!');
      yield c.until(() => { const d = hyp(P.pos.x - his.x, P.pos.z - his.z); side = clamp(side + (d < 13 && P.vehicle === me ? 1 / 9 : d < 20 && P.vehicle === me ? 1 / 22 : -1 / 30) * c.dt, 0, 1); g.hud.meter(side > 0 || d < 30, side, [0, side]); far = d > 260 ? far + c.dt : 0; if (far > 6) { c.fail('They got down the river with Pops.'); return false; } return side >= 1; });
      g.hud.meter(false); c.mark(null); c.clearFails();
      yield* S.cut(() => {
        S.done = true; const x = clamp(his.x, 850, 1030), z = clamp(his.z, -600, 740); his.mode = 'parked'; his.vx = his.vz = his.r = 0; his.place(x, z, Math.PI); me.place(x - 4.1, z, Math.PI); P.hold = true; S.mode(me, 0); for (const k of [helm, gun]) { k.afloat = null; his.lane = null; his.skipper = k; W.overboard(his); his.mode = 'parked'; }
        his.skipper = null; his.at({ x: 0.2, y: his.T.deck, z: -1.7 }, q); pops.pos.set(q.x, q.y, q.z); pops.h = -Math.PI / 2; pops.afloat = his; stand(pops); S.scene([pops]); S.shot([x - 9.5, 1.6, z + 7], [x - 1, -0.6, z + 1], [x - 8, 1.1, z + 5.4], 8);
      });
      yield* S.say('Pops', 'I hit \'em with the fire extinguisher. Forty years I been carrying propane.', 'fistpump'); S.close(pops, 2.5, -0.5); yield* S.say('Gina', 'Page nine, Pops.'); yield* S.say('Pops', '...You seen the book.', 'idle', 2.4);
      yield* S.say('Dez', 'You told Sal about the bank.'); yield* S.say('Pops', 'I told him I\'d have money coming. I never told him your name. He bought the tape to get that.', 'nervous'); yield* S.say('Dez', 'Forty thousand dollars, Pops.');
      yield* S.say('Pops', 'It was six. Then it was Sal.', 'shrug'); yield* S.say('Gina', 'And the twenty percent for the laundry?'); yield* S.say('Pops', 'It\'s a washing machine, hon. It\'s for the aprons.', 'shrug'); yield* S.say('Dez', 'Get in the boat.');
      yield* S.cut(() => {
        W.remove(his); S.boat = null; P.hold = false; W.leave(true); W.drop(); P.reset(); me.place(dock.x + dock.n * (WALK / 2 + me.T.W / 2 + 0.16), dock.z - 1, Math.PI); me.moor = { x: me.x, z: me.z, h: me.h }; P.following = false;
        const x = dock.edge - 9, z = dock.z; S.stage(x, z); S.put('dez', x - 0.9, z + 0.4, Math.PI / 2); S.put('gina', x + 0.2, z - 1.4, 0); pops.afloat = null; pops.setPos(x + 1, z + 0.5, -Math.PI / 2); stand(pops); S.scene(['Dez', 'Gina', pops]); S.shot([x - 5, 1.8, z + 5.4], [x, 1.3, z], [x - 3.6, 1.7, z + 4], 6);
      });
      yield* S.say('Pops', 'He wants to meet. My garage, tonight. He\'s bringing everybody.'); yield* S.say('Dez', 'How many is everybody?'); yield* S.say('Pops', 'With Sal? Four. But they stand like eight.', 'shrug'); S.action(); S.leave(pops); c.reward(0, { rel: 6 });
    },
  },
  {
    id: 'whatyouowe', title: 'What You Owe', giver: 'Pops', letter: 'P', color: '#c8201e', x: LOT.x, z: LOT.z, after: ['wooder'], chapter: 4,
    brief: 'Sal is coming to Pops\' garage with everybody he\'s got. One way or another, this ends tonight.',
    *run(c) {
      const S = c.g.features.story, g = c.g, P = g.player, s = g.state; S.begin(c); const { x, z } = LOT, sx = x + 9; let pops, sal, men, car1, car2;
      yield* S.cut(() => {
        S.lead('dez'); S.stage(x + 4, z, 26); S.put('dez', x, z, Math.PI / 2); S.put('gina', x - 0.7, z + 1.8, Math.PI / 2); pops = S.actor('Pops', x - 0.9, z - 1.7, Math.PI / 2);
        car1 = c.car('sedan', sx + 6.5, z - 4, -Math.PI / 2 - 0.35, { color: '#101113', locked: true }); car2 = c.car('suv', sx + 6.8, z + 4, -Math.PI / 2 + 0.3, { color: '#1a1b1e', locked: true }); car1.lightsOn = car2.lightsOn = 1;
        sal = S.actor('Sal', sx, z, -Math.PI / 2, { foe: true, health: 130 }); men = [['goon1', 1.6, -2.4], ['goon2', 1.5, 2.3], ['goon3', 3, 0.6]].map(([n, a, b]) => S.actor(n, sx + a, z + b, -Math.PI / 2, { foe: true, role: 'thug', health: 90 })); for (const m of men) stand(m);
        S.scene(['Dez', sal]); S.crew = [pops, 'Gina', ...men]; S.shot([x + 4, 3.4, z + 13], [x + 5, 1, z], [x + 4.4, 2.2, z + 9], 7);
      });
      yield* S.say('Sal', 'Look at this. The kid, the girl and the sandwich.'); yield* S.say('Pops', 'Leave \'em out of it, Sal. It\'s my tab.', 'calm'); yield* S.say('Sal', `It's everybody's tab now. ${fmtMoney(DEBT)}, tonight, and we're square. Or the tape goes in the mail.`, 'point');
      S.close(P.leads.gina.ped, 1.7); yield* S.say('Gina', '(quietly) He still thinks there\'s a tape.', 'idle', 2.6); S.close(P.ped, 1.7); yield* S.say('Dez', '(quietly) And I still got his book.', 'idle', 2.6);
      S.over(P.ped, sal); const have = s.cash + s.bank, due = Math.min(DEBT, have); S.hudOn(); c.obj('How does this <b>end</b>?');
      const pick = yield* c.choose([have >= DEBT ? `Pay him the ${fmtMoney(DEBT)}` : `Pay him everything you've got (${fmtMoney(due)})`, 'Give his book to the cops', 'Settle it right here']); S.hudOff();
      const story = (s.story ??= {});
      if (pick === 0) {
        yield* S.say('Dez', have >= DEBT ? 'Fifteen thousand. Then his page comes out of the book.' : `${fmtMoney(due)}. It's all of it. You can count the lint.`, 'point'); yield* S.say('Sal', 'That\'s it? No speech?', 'shrug'); S.action();
        S.carry('bag'); c.obj('Hand <b>Sal</b> the money.'); c.mark(sal.pos.x, sal.pos.z); c.failIf(() => near(P.ped.pos, sal.pos, 60) === false, 'You walked out on the deal.'); yield* S.press(c, 'Hand it over', () => near(P.ped.pos, sal.pos, 2.4) && !P.vehicle); c.clearFails();
        P.act('give', 0.9); g.audio.slap(); yield c.wait(0.7); S.carry(null); sal.char.hold(thing('bag')); const cash = Math.min(s.cash, due); s.cash -= cash; s.bank -= due - cash; g.audio.cash();
        yield* S.cut(() => { S.put('dez', sx - 1.7, z, Math.PI / 2); pops.setPos(sx - 1.9, z - 1.6, Math.PI / 2); S.scene(['Dez', sal]); S.crew = [pops, 'Gina', ...men]; S.side(P.ped, sal, 4.2); });
        yield* S.say('Dez', 'You want to count it?'); yield* S.say('Sal', 'Nobody ever just paid me before. I don\'t know what to do with my face.', 'shrug'); yield* S.say('Dez', 'Here\'s your book. Page nine fell out.', 'give'); yield* S.say('Sal', 'Things fall out.', 'agree');
        yield* S.say('Sal', 'I\'m starving. You people serve food?'); S.close(pops, 1.9); yield* S.say('Pops', '...You want wit\' or witout?', 'idle', 2.8); yield* S.say('Sal', 'I been waiting since 1998 for you to ask me.', 'talk'); story.end = 'paid';
        S.action(); for (const p of [sal, pops, ...men]) S.leave(p); g.feed('@italianmarketmike', 'Sal from Christian St just TIPPED. Everybody check on your families.'); c.reward(0, { rel: 5, big: 'Paid in full' });
      } else if (pick === 1) {
        yield* S.say('Dez', 'I put something in the mail too, Sal. Red. About this big.', 'point'); yield* S.say('Sal', 'You did what?'); yield* S.say('Gina', 'The Roundhouse says thank you. They\'re reading it out loud to each other.', 'shrug'); let cops = [], cruisers = [];
        yield* S.cut(() => {
          cruisers = [[x + 5, z - 11, 2.4], [x + 13, z - 11.5, 3.6]].map(([a, b, h]) => { const v = c.car('police', a, b, h, { locked: true }); v.police = true; v.siren = true; return v; }); cops = [[x + 6, z - 7.4], [x + 11, z - 7.2]].map(([a, b]) => { const p = S.actor('cop', a, b, 0); p.char.hold(makePistol()); stand(p, 'aim'); return p; });
          stand(sal, 'handsup'); for (const m of men) stand(m, 'handsup'); S.scene([sal]); S.crew = []; for (const p of cops) S.face.set(p, sal); S.shot([x + 2, 2.6, z + 8], [x + 9, 1.2, z - 3], [x + 3, 2.1, z + 6], 6); g.audio.sirens?.(0.7);
        });
        yield* S.say('Sal', 'You called the cops? On me? What are you, from the suburbs?', 'handsup'); yield* S.say('Pops', 'That was my move to make, Dez. I should\'ve made it in 1998.', 'idle'); yield* S.say('Gina', 'Beautiful. Can we not be here?'); S.action();
        S.cast.set('Gina', P.leads.gina.ped); P.following = true; for (const p of [sal, ...men]) p.scriptAnim = 'kneel'; const out = { x: x - 60, z: z + 0 }; c.timer(45, 'They ran your plates, your prints and your haircut.'); c.obj('Get off the lot before somebody asks <b>your</b> name.'); c.mark(out.x, 706);
        for (const p of cops) S.face.set(p, sal); yield c.until(() => P.pos.x < x - 48 || !near(P.pos, LOT, 62)); c.timer(null); c.mark(null); P.following = false;
        yield* S.cut(() => { S.wipe(sal, ...men, ...cops); for (const v of [car1, car2, ...cruisers]) S.vanish(v); if (P.vehicle) P.exit(true); g.env.setHour(g.env.hour + 14); S.stage(331, 712); S.put('dez', 329.6, 711.8, Math.PI / 2); S.put('gina', 330, 713.6, Math.PI / 2); pops.setPos(331.6, 712, -Math.PI / 2); stand(pops); S.scene(['Dez', pops]); S.crew = ['Gina']; S.shot([325, 1.9, 706.4], [331, 1.3, 712], [326.6, 1.7, 708], 7); g.hud.big('The next day', '', 2); });
        yield* S.say('Pops', 'I gotta testify. They\'re putting me someplace safe.'); yield* S.say('Dez', 'Where?'); yield* S.say('Pops', 'Delaware.', 'idle', 2.2); yield* S.say('Dez', 'Pops, I\'m so sorry.'); yield* S.say('Pops', 'My sister Dolores has the grill now. Don\'t let her near the peppers.', 'point'); yield* S.say('Gina', 'The people in that book took up a collection. It\'s for you. It\'s mostly fives.', 'give'); story.end = 'book';
        S.action(); S.leave(pops); s.rep.city = (s.rep.city || 0) + 15; g.feed('@6abc_ish', 'Christian St loan shark arrested. Police credit "a very organized red notebook."'); c.reward(4000, { rel: 8, big: 'Closed book' });
      } else {
        yield* S.say('Dez', 'Here\'s the thing about the tape, Sal.'); yield* S.say('Sal', 'What thing?', 'shrug'); yield* S.say('Dez', 'There\'s no tape.', 'idle', 2); S.action(); if (!P.owned.has('pistol')) { P.give('pistol', 48, true); g.toast('Gina hands you a <b>pistol</b>.'); } else { P.give('pistol', 36); if (P.weapon === 'fists') P.setWeapon('pistol'); }
        P.armor = Math.max(P.armor, 70); S.duck([pops]); const all = [sal, ...men]; for (const m of all) { delete m.reactTo; m.vital = false; m.looted = m === sal; m.role = 'thug'; m.weapon = 'pistol'; m.char.hold(makePistol()); m.state = 'fight'; m.target = P.ped; m.attackT = 0.9 + R(); }
        c.obj('Finish it. Get behind something.<small>Z to crouch, B to take cover</small>'); c.failIf(() => !near(P.pos, LOT, 110), 'You left Pops and Gina there.');
        yield c.until(() => { const up = all.filter((m) => !m.dead); if (up[0] && S.follows !== up[0]) c.markFollow(S.follows = up[0]); for (const m of up) if (m.state === 'walk' || m.state === 'flee') { m.state = 'fight'; m.target = P.ped; } return !up.length; });
        c.clearFails(); c.obj('Take what <b>Sal</b> brought with him.'); c.mark(sal.pos.x, sal.pos.z); yield* S.press(c, 'Go through his coat', () => near(P.ped.pos, sal.pos, 2.2) && !P.vehicle); P.act('search', 1.6, { lock: true }); yield c.wait(1.5); s.dirty += 30000; g.audio.cash(); g.big('$30,000', 'dirty money: launder it at Pops\' garage', 3); story.end = undefined;
        if (!g.police.stars) g.police.report(2, sal.pos.x, sal.pos.z); c.obj('Lose the <b>cops</b>.'); c.mark(null); yield c.until(() => g.police.stars === 0 && !g.inside);
        yield* S.cut(() => { if (P.vehicle) P.exit(true); for (const p of [...all]) S.wipe(p); for (const v of [car1, car2]) S.vanish(v); S.stage(331, 712); S.put('dez', 329.6, 711.8, Math.PI / 2); S.put('gina', 330, 713.6, Math.PI / 2); pops.setPos(331.6, 712, -Math.PI / 2); stand(pops); S.scene(['Dez', pops]); S.crew = ['Gina']; S.shot([325, 1.9, 706.4], [331, 1.3, 712], [326.6, 1.7, 708], 7); });
        yield* S.say('Pops', 'So that\'s it. I\'m paid up.'); yield* S.say('Dez', 'You\'re paid up.'); yield* S.say('Pops', 'I thought it\'d feel like more. You want a steak?', 'shrug'); yield* S.say('Gina', 'We said no bodies, Dez. We had one rule.', 'point'); yield* S.say('Dez', 'He\'d have come back every week.', 'shrug');
        yield* S.say('Gina', 'His mother lives over that club. You know that? She\'s going to be out there with a candle.'); story.end = 'gun'; S.action(); S.leave(pops); g.feed('@fishtown_frank', 'Heard Sal from Christian St "retired" at the Navy Yard. Closed casket kind of retired.'); c.reward(0, { rel: -15, big: 'Last word' });
      }
    },
  },
];

// ---------------- what's left when it's over ----------------
const TALK = {
  paid: {
    Pops: ['He tips now. It\'s unsettling.', 'He sits there every day. Twenty years I was scared of that man. He puts ketchup on it.', 'You didn\'t have to do that, kid. Eat something.'],
    Sal: ['You paid. You know how rare that is? I tell people about you. They think I made you up.', 'I ordered witout. He gave me wit\'. We\'re working through it.', 'I\'m thinking of getting out of loans. Maybe a food truck. Don\'t tell him.'],
    street: ['Sal says you\'re good people. That\'s a terrible thing to have said about you.', 'You\'re the one who paid Sal? On purpose?', 'My uncle still owes that guy a boat. You got out for fifteen? Good for you.'],
  },
  book: {
    Dolores: ['My brother called. He says they don\'t have wooder ice there. He says it like somebody died.', 'Peppers are extra now. Pops ran a charity.', 'Wit\' or witout, hon? And don\'t tell me how he did it.'],
    Tommy: ['I\'m free. I\'m free!', 'I don\'t owe nobody. I don\'t owe nobody. It\'s very quiet.', 'They read my name in court twice. Twice!'],
    street: ['You\'re the one with the red book! My mother lit a candle for you. The good kind.', 'Sal got nine years. My brother-in-law cried. Happy crying.', 'I heard who mailed that book. I didn\'t hear it from me.'],
  },
  gun: {
    Pops: ['Nobody comes by to collect anymore. I keep looking up at five o\'clock anyway.', 'Steak\'s on me. It\'s always on me. Don\'t thank me for it.', 'I sent flowers. No card.'],
    Mother: ['He was a good boy. He never missed a Sunday.', 'You knew my Sal? Everybody says they knew him. Nobody says how.', 'Forty people owed him money. You know how many came to the church? Four.'],
    street: ['You\'re the one who did Sal.', 'My cousin says it was you. I said I don\'t have a cousin.', 'I still owe Sal two grand. Who do I... never mind. Have a good night.'],
  },
};
const WHO = { paid: ['Pops', 'Sal'], book: ['Dolores', 'Tommy'], gun: ['Pops', 'Mother'] }, NAME = { Mother: 'Sal\'s mother' };
const TITLE = { paid: 'You paid Sal. He eats lunch at Pops\' now.', book: 'Sal is in jail, Pops is in Delaware, and Dolores has the grill.', gun: 'Sal is dead. Gina still brings it up.' };

export class Story {
  constructor(G) {
    this.g = G; this.run = null; this.on = false; this.cast = new Map(); this.face = new Map(); this.props = []; this.crew = []; this.locals = []; this.barkT = 60; this.lines = 0; this.me = { anim: 'idle', t: 0 };
    this.club = G.interiors.claim('sonsclub', 'Sons of Abruzzi', 247, 611, (r) => this.clubRoom(r), { sign: { bg: '#173a2a', fg: '#efe3c0' } });
    const m = MISSIONS.find((q) => q.id === 'membersonly'), d = this.club; if (d) { m.x = d.x + 15; m.z = d.z + d.nz * 2.2; }
    if (!G.missions.list.some((q) => q.id === MISSIONS[0].id)) G.missions.list.push(...MISSIONS);
    const P = G.player, swap = P.switchLead.bind(P), rig = G.camRig, cam = rig.update.bind(rig);
    P.switchLead = () => { if (!this.live) return swap(); if (!this.swap || G._fade) return G.toast('Not in the middle of this.'); swap(); this.swap(); };
    rig.update = (dt, ...a) => { cam(dt, ...a); if (this.on && this.cam) this.frame(dt); };
    G.events.on('lifeEnd', () => this.drop());
  }
  get s() { return this.g.state.story || {}; }
  get live() { return !!this.run && this.g.missions.active?.ctx === this.run; }

  // ---------- running a mission ----------
  begin(c) {
    const P = this.g.player; if (this.run) this.drop(); this.run = c; this.done = false; this.cast.clear(); this.follow0 = P.following; P.following = false; this.sendHome();
    c.tick(() => { this.prompt = null; if (this.on && this.g.input.hit('KeyE', 'Space')) { this.skip = true; this.g.input.pressed.delete('KeyE'); this.g.input.pressed.delete('Space'); } const n = this.next; if (n && (n.t -= c.dt) <= 0) { this.next = null; n.fn(); } for (const [n, p] of this.cast) if (p.dead && !p.foe) return c.fail(`${NAME[n] || n} is dead.`); });
  }
  // over, one way or another: hand everything back
  drop() {
    const g = this.g, P = g.player; if (!this.run) return; const inClub = g.inside?.id === 'sonsclub' && !P.dead; this.run = null; this.swap = null; this.next = null; this.prompt = null; this.cam = null; this.quiet = false; this.done = false; this.follows = null;
    this.carry(null); this.prop('gina', null); if (this.on) { this.on = false; } this.hudOn(); if (P.control === 'story') P.control = null; P.hold = false; P.following = this.follow0; if (!P.dead) P.setWeapon(P.owned.has(this.gun0) ? this.gun0 : P.weapon); this.gun0 = null;
    for (const o of this.props) g.scene.remove(o); this.props.length = 0; for (const p of this.cast.values()) this.free(p); this.cast.clear(); this.face.clear(); this.crew = []; this.sc = [];
    if (this.boat) { g.features.water.remove(this.boat); this.boat = null; } if (P.vehicle?.boat) P.vehicle.mine = false;
    if (inClub) g.fade(() => { if (g.inside?.id !== 'sonsclub') return; const d = this.club; g.interiors.clear(); P.ped.setPos(d.x + d.nx * 1.2, d.z + d.nz * 1.2, Math.atan2(d.nx, d.nz)); });
  }

  // ---------- staging ----------
  *cut(fn) { // to black, change the set, and back
    const c = this.run, g = this.g, P = g.player; this.hudOff(); c.mark(null); yield c.until(() => !g._fade); let set = false; g.fade(() => { if (this.run === c) { this.on = true; P.control = P.vehicle ? P.control : 'story'; if (!this.gun0) this.gun0 = P.weapon; P.endGesture(); if (!P.vehicle) P.setWeapon('fists'); this.crew = []; this.face.clear(); fn(); if (!P.vehicle) P.control = 'story'; g.features.stealth.stand(); P.ped.char.anim = ''; } set = true; }); yield c.until(() => set && !g._fade); this.skip = false;
  }
  action() { // back to the player
    const P = this.g.player; this.on = false; this.cam = null; this.hudOn(); if (P.control === 'story') P.control = null; this.me.anim = 'idle'; if (this.gun0) P.setWeapon(P.owned.has(this.gun0) ? this.gun0 : 'fists'); this.gun0 = null; P.ped.char.anim = ''; this.behind(); this.face.clear();
  }
  behind() { const r = this.g.camRig, P = this.g.player; r.yaw = (P.vehicle ? P.vehicle.h : P.ped.h) + Math.PI; r.pitch = 0.16; r.eye = undefined; r.idle = 0; }
  hudOff() { if (!this.dark) { this.dark = true; document.getElementById('hud').classList.add('hidden-cine'); } }
  hudOn() { if (this.dark) { this.dark = false; if (!this.g.player.dead) document.getElementById('hud').classList.remove('hidden-cine'); } }
  lead(k) { const P = this.g.player; if (P.vehicle) P.exit(true); if (P.active === k) return; const a = P.ped.pos, x = a.x, z = a.z; P.active = k; P.setWeapon(P.owned.has(P.weapon) ? P.weapon : 'fists'); P.ped.setPos(x, z, 0); }
  put(k, x, z, h) { const P = this.g.player, p = P.leads[k].ped; p.riding = false; p.social = null; p.setPos(x, z, h); if (k === P.active && P.vel) P.vel.x = P.vel.z = 0; }
  // clear the set of passers-by and cars
  stage(x, z, r = 7) { this.clear(x, z, r); }
  clear(x, z, r, but) { const g = this.g; for (const p of [...g.peds.list]) if (p !== but && !p.keep && near(p.pos, { x, z }, r) && !p.inVehicle) g.peds.remove(p); for (const v of [...g.vehicles]) if (near(v, { x, z }, r) && v !== g.player.vehicle && !v.keep && !v.owned && !v.boat && v.id !== g.player.lastCarId) { for (const L of [g.traffic.cars, g.traffic.parked]) { const i = L.indexOf(v); if (i >= 0) L.splice(i, 1); } g.removeVehicle(v); } }
  actor(name, x, z, h, o = {}) { const p = this.run.ped({ ...LOOK[name] }, x, z, { role: o.role || 'guest', health: o.health || 100, h }); dress(p, name); this.hire(name, p); p.foe = !!o.foe; return p; }
  hire(name, p) { while (this.cast.has(name)) name += '\''; this.cast.set(name, p); p.keep = p.vital = true; p.reactTo = p.flee = noop; p.state = 'script'; p.scriptAnim = 'idle'; p.scriptSpeed = 0; p.group = p.bench = null; if (!this.run.g.missions.ents.includes(p)) this.run.g.missions.ents.push(p); return p; }
  free(p) { delete p.reactTo; delete p.flee; p.vital = p.keep = false; p.afloat = null; if (p.dead || p.removed) return; if (p.pos.z > 2000) return this.g.peds.remove(p); p.char.setExpression(0); p.scriptSpeed = 0; p.char.hold(null); if (p.state === 'script') { p.state = 'walk'; p.loop = null; p.walkSpeed = 1.4; } }
  leave(p) { this.free(p); for (const [n, q] of this.cast) if (q === p) this.cast.delete(n); }
  wipe(...list) { for (const p of list) { this.leave(p); if (!p.removed) this.g.peds.remove(p); } }
  vanish(v) { const g = this.g, i = g.missions.ents.indexOf(v); if (i >= 0) g.missions.ents.splice(i, 1); if (v !== g.player.vehicle && g.vehicles.includes(v)) g.removeVehicle(v); }
  duck(list) { const P = this.g.player; for (const p of list) { stand(p, 'cower'); p.scriptAnim = 'cower'; p.vital = true; } P.leads.gina.ped.social = { anim: 'cower', t: 600 }; }
  mode(v, th) { v.input.throttle = th; v.input.brake = v.input.steer = 0; v.vx = v.vz = v.r = 0; }

  // ---------- the camera ----------
  shot(a, l, b = a, t = 5) { this.cam = { a, b, l, t: 0, T: t }; this.fresh = true; }
  side(p, q, d = 4) { const a = p.pos, b = q.pos, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, l = hyp(b.x - a.x, b.z - a.z) || 1, y = heightAt(mx, mz), sees = (k) => sweepSphere(mx, y + 1.3, mz, -(b.z - a.z) / l * k, 0.06, (b.x - a.x) / l * k, d, 0.3), s = sees(1) >= sees(-1) ? 1 : -1, n = [-(b.z - a.z) / l * s, (b.x - a.x) / l * s]; this.shot([mx + n[0] * d + 0.5, y + 1.7, mz + n[1] * d], [mx, y + 1.3, mz], [mx + n[0] * d * 0.86, y + 1.6, mz + n[1] * d * 0.86], 7); }
  over(p, q) { const a = p.pos, b = q.pos, l = hyp(b.x - a.x, b.z - a.z) || 1, u = (b.x - a.x) / l, w = (b.z - a.z) / l; this.shot([a.x - u * 1.5 - w * 0.75, a.y + 1.78, a.z - w * 1.5 + u * 0.75], q, [a.x - u * 1.25 - w * 0.7, a.y + 1.74, a.z - w * 1.25 + u * 0.7], 9); }
  close(p, d = 1.8, s = 0.45) { const h = p.h, a = p.pos, f = [Math.sin(h), Math.cos(h)], at = (k) => [a.x + f[0] * k + f[1] * s, a.y + 1.62, a.z + f[1] * k - f[0] * s]; this.shot(at(d), p, at(d * 0.88), 6); }
  frame(dt) {
    const C = this.cam, G = this.g, cam = G.camera; C.t += dt; const k = smooth(clamp(C.t / C.T, 0, 1)), at = (i) => C.a[i] + (C.b[i] - C.a[i]) * k, L = C.l.pos ? [C.l.pos.x, C.l.pos.y + 1.52, C.l.pos.z] : C.l; let x = at(0), y = at(1), z = at(2);
    if (!C.l.pos || C.free === undefined) { // nothing solid between the camera and what it is looking at
      const dx = x - L[0], dy = y - L[1], dz = z - L[2], d = Math.hypot(dx, dy, dz); C.free = Math.min(1, sweepSphere(L[0], L[1], L[2], dx / d, dy / d, dz / d, d, 0.2) / d); }
    x = L[0] + (x - L[0]) * C.free; y = L[1] + (y - L[1]) * C.free; z = L[2] + (z - L[2]) * C.free; cam.position.set(x, y, z); cam.lookAt(L[0], L[1], L[2]); const p = G.player; if (!p.vehicle) p.ped.char.root.visible = true; if (Math.abs(cam.fov - 44) > 0.1) { cam.fov = 44; cam.updateProjectionMatrix(); } G.camRig.fov = 50;
  }

  // ---------- acting ----------
  who(n) { const L = this.g.player.leads; return n === 'Dez' ? L.dez.ped : n === 'Gina' ? L.gina.ped : typeof n === 'string' ? this.cast.get(n) : n; }
  scene(list) { this.sc = list.map((n) => this.who(n)); this.heard = this.sc[1]; this.talker = this.sc[0]; }
  sub(n, text, sec = 3.2) { this.g.hud.subtitle(`<b>${n}:</b> ${text}`, sec); }
  // one line in a scene. The camera goes to whoever is talking, and E moves things along
  *say(n, text, anim = 'talk', sec = clamp(1.25 + text.length * 0.05, 1.9, 5.8)) {
    const c = this.run, P = this.g.player, p = this.who(n); this.sub(n, text, sec + 0.2); this.lines++; if (p !== this.talker) { this.heard = this.talker; this.talker = p; }
    if (this.fresh) this.fresh = false; else if (!P.vehicle && this.heard && this.heard !== p && near(p.pos, this.heard.pos, 14)) { if (this.lines % 5) this.angle(p); else this.side(p, this.heard); this.fresh = false; } // a shot that was set on purpose stays for its line
    const mood = anim === 'yell' || anim === 'point' ? 3 : anim === 'nervous' || anim === 'handsup' ? 1 : 0; p.char.say(sec); p.char.setExpression(mood); this.pose(p, anim, sec); let t = 0; this.skip = false;
    yield c.until(() => { t += c.dt; if (this.skip && t > 0.35) { this.skip = false; return true; } this.skip = false; return t >= sec; });
    p.char.setExpression(0); if (!p.dead && anim !== 'handsup') this.pose(p, 'idle', 0);
  }
  angle(p) { const q = this.heard.pos, a = p.pos, l = hyp(q.x - a.x, q.z - a.z) || 1, u = (q.x - a.x) / l, w = (q.z - a.z) / l, d = Math.min(2.35, l + 0.75); this.shot([a.x + u * d + w * 0.72, a.y + 1.66, a.z + w * d - u * 0.72], p, [a.x + u * d * 0.93 + w * 0.66, a.y + 1.64, a.z + w * d * 0.93 - u * 0.66], 6); }
  pose(p, anim, sec) { const P = this.g.player; if (p === P.ped) { if (this.me.anim !== anim) p.char.anim = ''; this.me.anim = anim; } else if (p.lead) p.social = anim === 'idle' ? null : { anim, t: sec }; else stand(p, anim); }
  *walk(p, x, z, sp = 1.5) { const c = this.run; let t = 0; yield c.until(() => go(p, x, z, sp, c.dt) < 0.5 || (t += c.dt) > 6); stand(p); }
  // along the aisle of a train car: straight lines, nothing to walk round
  glide(p, x, z, sp, dt) { const dx = x - p.pos.x, dz = z - p.pos.z, d = hyp(dx, dz); if (d < 0.06) { stand(p); return true; } const k = Math.min(1, sp * dt / d); p.pos.x += dx * k; p.pos.z += dz * k; p.scriptAnim = 'walk'; p.scriptSpeed = sp; turn(p, { x, z }, dt, 8); return false; }
  ask(label, fn) { this.prompt = [label, fn]; }
  *press(c, label, test) { let hit = false; yield c.until(() => { if (!hit && test()) this.ask(label, () => { hit = true; }); return hit; }); this.prompt = null; }
  // keep E held at a spot until it's done
  *work(c, at, r, label, sec, here, lost) {
    const g = this.g, P = g.player; let k = 0, there = null;
    yield c.until(() => { const h = here(); if (h !== there) { there = h; if (h) c.mark(at.x, at.z); else lost(); } if (!h || !near(P.ped.pos, at, r)) { k = Math.max(0, k - c.dt * 0.2); return false; } g.hud.prompt(label); if (g.input.down('KeyE')) { k += c.dt / sec; if (!P.gesture) P.act('tinker', 1); g.hud.meter(true, k, [0, k]); } return k >= 1; }); g.hud.meter(false); P.endGesture();
  }
  // things in hands and on the floor
  hold(kind) { this.g.player.ped.char.hold(thing(kind)); }
  carry(kind) { const P = this.g.player; this.bag = kind; if (this.held) { this.held.hold(null); this.held = null; if (!P.vehicle && !P.dead) P.setWeapon(P.weapon); } }
  prop(k, kind) { const L = this.g.player.leads[k].ped; if (kind) { L.char.hold(thing(kind)); this.lent = L; } else if (this.lent === L) { L.char.hold(null); this.lent = null; } }
  lay(kind, x, y, z) { const o = thing(kind); o.position.set(x, y, z); this.g.scene.add(o); this.props.push(o); return o; }
  lift(o) { this.g.scene.remove(o); const i = this.props.indexOf(o); if (i >= 0) this.props.splice(i, 1); }

  // ---------- every frame ----------
  update(dt) {
    const g = this.g, P = g.player;
    if (this.run && !this.live) this.drop();
    if (this.live) {
      if (this.bag && !this.on && !P.vehicle && P.weapon === 'fists' && !P.gesture) { const ch = P.ped.char; if (this.held !== ch) { this.held = ch; ch.hold(thing(this.bag)); } }
      if (this.on) {
        for (const p of [...(this.sc || []), ...this.crew.map((n) => this.who(n))]) { if (!p || p.dead || p.down > 0 || p.scriptSpeed > 0) continue; const to = this.face.get(p) || (p === this.talker ? this.heard : this.talker); if (to && to !== p) turn(p, to.pos, dt, 5); }
        if (!P.vehicle && !P.dead && P.control === 'story') { const m = this.me; P.ped.speed = 0; P.ped.char.pose(dt, m.anim); P.ped.char.root.rotation.y = P.ped.h; }
      }
      for (const [p, q] of this.face) if (!this.on && !p.dead && !p.removed) turn(p, q.pos, dt);
      return;
    }
    this.after(dt);
  }
  onFoot() {
    if (this.live) return this.prompt && !this.on ? [[...this.prompt, { always: true, first: true }]] : null;
    const g = this.g, pp = g.player.pos, l = !g.missions.active && this.locals.find((q) => !q.p.dead && q.p.state === 'script' && near(q.p.pos, pp, 2.4)); return l ? [[`Talk to ${NAME[l.n] || l.n}`, () => this.chat(l), { first: true }]] : null;
  }

  // ---------- afterwards ----------
  spot(n) { const d = this.club; return { Pops: [332, 712.2, Math.PI], Dolores: [332, 712.2, Math.PI], Sal: [335.6, 712.4, Math.PI * 0.8], Tommy: [336, 711.6, Math.PI * 1.1], Mother: [d.x + 2, d.z + d.nz * 0.5, Math.atan2(d.nx, d.nz)] }[n]; }
  after(dt) {
    const g = this.g, end = this.s.end, P = g.player; if (!end || g.inside || P.dead) return; const p0 = P.pos; const busy = g.missions.active;
    if ((this.t = (this.t || 0) - dt) <= 0) {
      this.t = 0.6; if (this.told !== end) { this.told = end; this.sendHome(); }
      for (const n of WHO[end]) {
        const [x, z, h] = this.spot(n), d = hyp(p0.x - x, p0.z - z), i = this.locals.findIndex((q) => q.n === n), l = this.locals[i];
        if (l && (l.p.removed || l.p.dead && d > 90 || d > 135)) { this.release(l); this.locals.splice(i, 1); if (l.p.dead) this.goneT = g.time + 600; } else if (!l && !busy && d < 110 && !(this.goneT > g.time) && (d > 45 || !g.inView(x, 1, z, 2))) {
          const p = g.peds.spawn({ ...LOOK[n] }, x, z, { h, role: 'guest' }); dress(p, n); p.keep = true; p.state = 'script'; p.scriptAnim = 'idle'; p.scriptSpeed = 0; this.locals.push({ n, p, x, z, h, i: 0, t: 4 + R() * 6 });
        }
      }
      if (end === 'gun') this.candles();
    }
    for (const l of this.locals) {
      const p = l.p; if (p.dead || p.removed || p.down > 0 || p.stagger > 0) continue; if (p.state !== 'script') { if (p.state === 'walk') { p.state = 'script'; l.back = true; } else continue; }
      if (l.back || !near(p.pos, l, 0.9)) { l.back = go(p, l.x, l.z, 1.4, dt) > 0.45; if (l.back) continue; }
      if (l.say > 0) { l.say -= dt; turn(p, P.ped.pos, dt); if (l.say <= 0) stand(p); continue; } p.h += angDiff(p.h, l.h) * Math.min(1, dt * 3);
      if ((l.t -= dt) <= 0) { l.t = 7 + R() * 9; if (l.n === 'Sal') { stand(p, 'eat'); p.char.hold(this.steak ||= makeFood('steak')); } else stand(p, { Pops: 'lookout', Dolores: 'phone', Tommy: 'nervous', Mother: 'calm' }[l.n]); l.act = 4; } else if (l.act > 0 && (l.act -= dt) <= 0) { stand(p); p.char.hold(null); }
    }
    // word gets around: now and then somebody who passes you has something to say about it
    if ((this.barkT -= dt) <= 0 && !busy && !P.vehicle && !g.police.stars && !g.hud.choosing && !g.interact.act) { const p = g.peds.nearest(p0.x, p0.z, 5, (q) => q.state === 'walk' && !q.dead && q.role === 'civ' && !q.keep); if (p && p0.z > 100) { this.barkT = 200 + R() * 160; this.gossip(p, 'Passerby'); } else this.barkT = 2; }
  }
  gossip(p, name) { const g = this.g, L = TALK[this.s.end]?.street; if (!L) return; this.gi = (this.gi ?? Math.floor(R() * L.length)) + 1; g.hud.subtitle(`<b>${name || (p.look.female ? 'Woman' : 'Man')}:</b> ${L[this.gi % L.length]}`, 3.8); p.char.say(2.6); }
  talk(p) { return this.s.end && !p.keep && (p.role === 'civ' || p.role === 'tourist') ? [['Heard about Sal?', () => { this.g.player.act('talk', 1.2); p.state = 'talk'; p.talkAnim = 'listen'; p.t = 4.4; p.nextTalk = { t: 1, anim: 'talk', mood: 0, go: () => this.gossip(p) }; }]] : null; }
  chat(l) { const g = this.g, L = TALK[this.s.end][l.n], text = L[l.i++ % L.length]; g.player.act('talk', 1); g.player.meet?.(l.p, 1.3, 0.2); stand(l.p, l.n === 'Mother' ? 'calm' : 'talk'); l.p.char.hold(null); l.say = clamp(1.4 + text.length * 0.05, 2, 5.6); l.p.char.say(l.say); g.hud.subtitle(`<b>${NAME[l.n] || l.n}:</b> ${text}`, l.say + 0.3); }
  release(l) { if (!l.p.removed) this.g.peds.remove(l.p); }
  sendHome() { for (const l of this.locals) this.release(l); this.locals.length = 0; }
  // the little row of candles outside the club
  candles() {
    if (this.wax) return; const d = this.club, B = new Builder(), y = 0; for (let i = 0; i < 7; i++) { const x = d.x + 0.95 + i * 0.27, z = d.wz + d.nz * (0.22 + (i % 2) * 0.13), h = 0.14 + (i * 37 % 5) * 0.022; B.box('v', 0.07, h, 0.07, ['#a3201c', '#efe6d2', '#1f4a7a'][i % 3], x, y + h / 2, z); B.box('v', 0.018, 0.035, 0.018, '#ffc04a', x, y + h + 0.018, z); } B.box('v', 0.34, 0.44, 0.03, '#2a1d14', d.x + 1.76, 0.24, d.wz + d.nz * 0.08); B.box('v', 0.27, 0.36, 0.034, '#c9bfa8', d.x + 1.76, 0.25, d.wz + d.nz * 0.08);
    const geo = B.merge(B.parts.v), m = new THREE.Mesh(geo, VC); m.updateMatrixWorld(true); m.userData.still = true; this.g.scene.add(this.wax = drawWithin(m, 80));
  }
  brief() { const e = this.s.end; return e ? [['How it ended', TITLE[e]]] : null; }

  // ---------- Sal's club ----------
  clubRoom(r) {
    const g = this.g, job = g.missions.active?.m.id === 'membersonly'; r.size(14, 16, 3.1, { wall: '#94805f', rail: '#4a3424', floor: 'wood', windows: [], trim: '#3a2a1e', lamp: 'panel', bright: 1.7 });
    // front: the bar, a sofa and the TV
    r.counter(-0.4, 5.2, 4.6, 0.7, '#3b2618', '#2c1c12', 1.05); r.box('wood', 4.6, 0.38, 0.1, '#3b2618', -0.4, 1.05, 4.92); r.box('wood', 4.7, 0.04, 0.2, '#2c1c12', -0.4, 1.43, 4.92); r.solid(-0.4, 4.92, 4.7, 0.12, 1.5); /* high enough to crouch behind */ for (const x of [-2, -0.7, 0.6]) r.stool(x, 4.45); r.shelf(-6.55, 3, Math.PI / 2, 2); r.sofa(-5.7, 5.7, Math.PI / 2, '#4b2a26', 1.7); r.tv(-3.4, 7.3, Math.PI * 0.9); r.table(4.9, 4.4, 1, 1); r.chair(4.9, 3.5, 0); r.chair(4.9, 5.3, Math.PI);
    // the wall to the card room: the way through is on the right
    r.box('vc', 10.4, 3.1, 0.18, '#94805f', -1.8, 0, 0.9); r.solid(-1.8, 0.9, 10.4, 0.18, 3.1); r.box('vc', 0.9, 3.1, 0.18, '#94805f', 6.55, 0, 0.9); r.solid(6.55, 0.9, 0.9, 0.18, 3.1); r.box('vc', 2.7, 0.8, 0.18, '#94805f', 4.75, 2.3, 0.9);
    r.box('wood', 2.5, 0.16, 1.4, '#3a2415', 1.9, 0.68, -1.7); r.box('vc', 2.2, 0.03, 1.1, '#1f5a3c', 1.9, 0.83, -1.7); for (const i of [-1, 1]) for (const j of [-1, 1]) r.box('wood', 0.16, 0.68, 0.16, '#2c1a0f', 1.9 + i * 1.05, 0, -1.7 + j * 0.5); r.solid(1.9, -1.7, 2.5, 1.4, 0.98); // pool table
    r.table(-2.4, -1.5, 1.2, 1.2, '#4a2e1c'); r.chair(-2.4, -0.5, Math.PI); r.chair(-3.3, -1.5, Math.PI / 2); r.box('vc', 1, 1, 0.5, '#6a4b32', -4.4, 0, 0.45); r.solid(-4.4, 0.45, 1, 0.5, 1);
    // the wall to the office: the way through is on the left
    r.box('vc', 9.4, 3.1, 0.18, '#94805f', 2.3, 0, -4); r.solid(2.3, -4, 9.4, 0.18, 3.1); r.box('vc', 0.7, 3.1, 0.18, '#94805f', -6.65, 0, -4); r.solid(-6.65, -4, 0.7, 0.18, 3.1); r.box('vc', 3.9, 0.8, 0.18, '#94805f', -4.35, 2.3, -4);
    r.desk(3.2, -6.6, 0); r.chair(3.2, -7.4, 0); r.shelf(6.6, -6, -Math.PI / 2, 2.2, { stock: 'books' }); r.box('metal', 0.9, 1.05, 0.55, '#565c62', -2, 0, -7.6); r.box('metal', 0.9, 1.05, 0.55, '#4d5358', -1.05, 0, -7.6); r.solid(-1.5, -7.6, 1.9, 0.55, 1.05); r.sofa(-0.9, -4.7, 0, '#3f4a3a', 1.7);
    r.box('wood', 1.1, 0.8, 0.5, '#4a3323', 5.2, 0, -7.6); r.solid(5.2, -7.6, 1.1, 0.5, 1.3); r.box('vc', 0.5, 0.11, 0.36, '#15161a', 5, 0.8, -7.6); r.box('vc', 0.5, 0.11, 0.36, '#1d1e23', 5, 0.92, -7.6); r.box('glow', 0.08, 0.03, 0.01, '#7ee08a', 5.14, 0.96, -7.415); r.box('vc', 0.34, 0.3, 0.3, '#202226', 5.52, 0.8, -7.6); r.box('glow', 0.26, 0.2, 0.01, '#8fb6cc', 5.52, 0.85, -7.445); this.vcr = { x: 5.1, z: -6.75 };
    r.sign('Sons of Abruzzi, est. 1961', 2.6, 0.34, -1.6, 2.4, 0.78 + 0.23, 0, { bg: '#173a2a', fg: '#efe3c0' }); r.picture(3.6, 1.7, -3.89, 0); r.picture(-0.4, 1.7, -3.89, 0); r.plant(6.2, 7.2, 1.1);
    if (job) return; const shut = this.s.end === 'book' || this.s.end === 'gun';
    r.person('civ', -0.6, 6.2, Math.PI, 'idle', { staff: 1, look: { female: false, body: 'Male_Adult_03', tintShirt: '#efeae0' } }); if (!shut) { r.person('civ', -5.6, 5.6, Math.PI / 2, 'sit', { look: { ...LOOK.goon3 } }); r.person('civ', 4.9, 3.6, 0, 'sit', { look: { female: false, body: 'Male_Adult_08' } }); }
    r.spot(-0.6, 4.4, 2, () => [['Espresso ($2)', () => r.buy(2, () => { const P = g.player; P.act('drink', 2.4); P.health = Math.min(100, P.health + 10); P.stamina = 100; g.hud.subtitle(`<b>Bartender:</b> ${shut ? 'Members only. We\'re short on members.' : 'Members only. You\'re drinking, so you\'re a member.'}`, 3); })]]);
  }
}
