// Awards and the completion page in the pause menu. Almost everything is read from what the other features already save,
// so an old save gets credit for what it has done. An award whose feature isn't in the game is hidden and not counted.
//
// G.state.awards = { n: { award: best value seen }, c: { the few counters nobody else keeps } }
// n only goes up, so losing a corner or spending your savings never takes an award away.
import { POI } from './map.js';
import { WEAPONS } from './player.js';
import { fmtMoney, hyp } from './util.js';

const size = (o) => { let n = 0; for (const k in o) n++; return n; }, has = (o, k) => (o && k in o ? 1 : 0);
const CATS = [['story', 'Story', 30], ['jobs', 'Side jobs', 30], ['city', 'City', 20], ['stuff', 'Collection', 20]]; // the number is its share of the whole
// place, and how close counts (metres)
const TOUR = [['cityHall', 75], ['lovePark', 35], ['artMuseum', 60], ['boathouse', 70], ['indHall', 55], ['magicGardens', 40], ['segerPark', 50], ['readingTerminal', 60], ['templeBell', 45], ['bfBridge', 105], ['station30', 60], ['rittenhouse', 50]];
const HOMES = ['rowhouse', 'twin', 'loft', 'apartment'], SHOPS = ['ice', 'laundry', 'grocery', 'wash', 'bar', 'crane'], GAMES = ['darts', 'pool', 'cards', 'dice'];
const among = (o, list) => { let n = 0; for (const k of list) n += has(o, k); return n; };
const chapter4 = (G, done) => { let n = 0; for (const m of G.missions.list) if (m.chapter === 4 && (!done || done.includes(m.id))) n++; return n; };
const robbed = (s) => { let n = 0; for (const k in s.rob?.shops) n += s.rob.shops[k][1]; return n; };
const engine = (s) => { let n = s.carshop?.dez?.engine || 0; for (const c of s.carshop?.cars || []) n = Math.max(n, c.engine || 0); return n; };
const squared = (s) => { let n = 0; for (const k in s.streetJobs?.reg) if (s.streetJobs.reg[k].step > 2) n++; return n; };
const oddJobs = (s) => { let n = 0; for (const k in s.streetJobs?.done) n += s.streetJobs.done[k]; return n; };
const tables = (s) => { let n = 0; for (const k of GAMES) if (s.games?.rec?.[k]?.[0]) n++; return n; };
const topSkill = (s) => { let n = 0; for (const k in s.skills) n = Math.max(n, s.skills[k]); return n; };

// [id, group, name, what it takes, goal, (state, counters, G) => how far, feature it needs, { pay, unit, from: where a new game starts }]
const LIST = [
  ['wit', 'story', 'You ordered it right', 'Finish Wit\' Wiz.', 1, (s) => did(s, 'witwiz')],
  ['three', 'story', 'Middle management', 'Finish three missions.', 3, (s) => s.done.length],
  ['heist', 'story', 'Banker\'s hours', 'Finish Under the Clock.', 1, (s) => did(s, 'heist'), , { pay: 500 }],
  ['ch4', 'story', 'That was supposed to be the end', 'Finish Exact Change.', 1, (s) => did(s, 'exactchange'), 'story'],
  ['end', 'story', 'What did we learn', 'Finish chapter 4.', (G) => chapter4(G), (s, c, G) => chapter4(G, s.done), 'story', { pay: 1000 }],
  ['close', 'story', 'Finishing each other\'s sandwiches', 'Get Dez and Gina to 60. A high five helps.', 60, (s) => s.relationship, , { from: 20 }],

  ['odd', 'jobs', 'Sure, I got a minute', 'Do ten street jobs for strangers.', 10, oddJobs, 'jobs'],
  ['regulars', 'jobs', 'I know a guy. It\'s me', 'Finish all three jobs for each of the six regulars.', 6, squared, 'jobs', { pay: 500 }],
  ['taxi', 'jobs', 'No, I don\'t take cards', 'Drop off ten taxi fares.', 10, (s, c) => c.taxi],
  ['steps', 'jobs', 'Nobody is filming this', 'Run the Art Museum steps in under 9 seconds.', 1, (s, c) => c.steps],
  ['kelly', 'jobs', 'The river was a blur', 'Gold in the Kelly Drive Sprint: under 75 seconds.', 1, (s, c) => c.kelly],
  ['hoops', 'jobs', 'Better than the Sixers this year', 'Make eight of ten at Seger Park.', 8, (s, c) => c.hoops],
  ['river', 'jobs', 'No wake zone', 'Gold in the river run: under 1:42.', 1, (s) => (s.water?.best < 102 ? 1 : 0), 'water'],
  ['races', 'jobs', 'The speed limit is a rumor', 'Win five street races.', 5, (s) => s.races?.wins, 'races'],
  ['slips', 'jobs', 'Sign here, Mikey', 'Win Mikey Blue\'s car off him. He asks after eight wins.', 1, (s) => (s.races?.prize ? 1 : 0), 'races'],
  ['medic', 'jobs', 'Cheaper than the real one', 'Save 15 patients as a paramedic.', 15, (s) => s.emergency?.medic?.n, 'emergency'],
  ['fire', 'jobs', 'Somebody left the stove on', 'Put out ten fires.', 10, (s) => s.emergency?.fire?.n, 'emergency'],
  ['cop', 'jobs', 'Conflict of interest', 'Catch ten suspects in a cop car.', 10, (s) => s.emergency?.cop?.n, 'emergency'],
  ['rob', 'jobs', 'Unhappy customer', 'Pull ten robberies.', 10, robbed, 'robberies'],

  ['tour', 'city', 'Bus tour, no bus', 'Visit 12 landmarks on foot.', TOUR.length, (s, c) => size(c.seen), , { pay: 250 }],
  ['rides', 'city', 'Doors are closing', 'Ride the subway ten times.', 10, (s) => s.trains?.rides, 'trains'],
  ['jump', 'city', 'Exact change only', 'Jump the turnstile five times.', 5, (s) => s.trains?.jumped, 'trains'],
  ['bike', 'city', 'Yes, that\'s a bike lane', 'Pedal 5 km on a shared bike.', 5, (s, c) => c.bike / 1000, 'bikes', { unit: 'km' }],
  ['kayak', 'city', 'Don\'t drink the wooder', 'Paddle a kayak 1 km.', 1, (s, c) => c.kayak / 1000, 'water', { unit: 'km' }],
  ['helped', 'city', 'Brotherly love, allegedly', 'Help ten strangers in trouble.', 10, (s) => s.events?.helped, 'events', { pay: 250 }],
  ['seen', 'city', 'Seen it all', 'Come across 25 street events.', 25, (s) => s.events?.n, 'events'],
  ['quiet', 'city', 'Shh', 'Take ten people down from behind.', 10, (s, c) => c.quiet, 'stealth'],
  ['lost', 'city', 'Alternate side parking', 'Lose the cops five times.', 5, (s, c) => c.lost],
  ['three_stars', 'city', 'They had a helicopter', 'Lose the cops after hitting three stars.', 1, (s, c) => c.hot],
  ['turf', 'city', 'Corner office', 'Take three corners.', 3, (s, c) => size(c.turf), 'gangs'],
  ['allturf', 'city', 'Every corner, one deli each', 'Take all 12 corners. You don\'t have to hold them all at once.', 12, (s, c) => size(c.turf), 'gangs', { pay: 1000 }],
  ['ate', 'city', 'Your doctor called', 'Eat ten cheesesteaks.', 10, (s) => s.ate],
  ['crash', 'city', 'It was like that when I got it', 'Crash 100 times.', 100, (s) => s.crashes],

  ['pretzels', 'stuff', 'Twisted', 'Find all 12 golden pretzels.', 12, (s) => s.pretzels.length],
  ['guns', 'stuff', 'It\'s a collection, officer', 'Own one of every weapon, at any time.', () => size(WEAPONS) - 1, (s, c) => size(c.guns)],
  ['finds', 'stuff', 'Somebody was saving that', 'Pick up all seven stashes hidden outdoors.', 7, (s) => size(s.looting?.taken), 'looting'],
  ['homes', 'stuff', 'Four sets of keys', 'Buy all four homes.', 4, (s) => among(s.property?.own, HOMES), 'property'],
  ['shops', 'stuff', 'Small business owner', 'Buy all six businesses.', 6, (s) => among(s.property?.own, SHOPS), 'property'],
  ['income', 'stuff', 'Passive income, active complaints', 'Make $25,000 from your businesses.', 25000, (s) => s.property?.earned, 'property', { unit: '$' }],
  ['motor', 'stuff', 'Louder than the PPA', 'Fit a stage 3 engine.', 3, engine, 'carshop'],
  ['tables', 'stuff', 'House rules', 'Win at darts, eight-ball, blackjack and street dice.', 4, tables, 'games', { pay: 250 }],
  ['cash', 'stuff', 'Rainy day fund', 'Have $100,000, cash and bank together.', 100000, (s) => s.cash + s.bank, , { unit: '$' }],
  ['skill', 'stuff', 'Jack of one trade', 'Get any skill to 50.', 50, topSkill, , { from: 10 }],
].map(([id, cat, name, how, goal, read, needs, o]) => ({ id, cat, name, how, goal, read, needs, pay: 0, unit: '', from: 0, ...o }));
function did(s, id) { return s.done.includes(id) ? 1 : 0; }

// the keystone off every road sign in the state: solid once earned, an outline until then
const icon = (on) => `<svg class="aw-i" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2h10v3h3l-2 13H4L2 5h3z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>${on ? '<path d="M6.4 10.4l2.6 2.7 4.7-5.2" fill="none" stroke="#17181c" stroke-width="1.9"/>' : ''}</svg>`;
const CSS = `.aw-i{width:18px;height:18px;flex:none}.aw-line{display:flex;gap:10px;align-items:center}.aw-top td:nth-child(3){text-align:right;padding-right:0}
.aw-h{font-weight:600;font-size:25px;margin:30px 0 4px;max-width:980px}.aw{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));column-gap:36px;max-width:980px}
.aw>div{display:flex;gap:12px;padding:9px 0 10px;border-bottom:1px solid var(--line);font-size:17px;line-height:1.25;color:var(--muted)}.aw .aw-i{margin-top:3px}.aw p{margin:0;flex:1;min-width:0}.aw b{display:block;font-weight:600;font-size:19px;color:var(--paper)}.aw span{white-space:nowrap;font-variant-numeric:tabular-nums}.aw .on .aw-i{color:var(--paper)}
@media (max-width:760px){.aw{grid-template-columns:1fr}}`;

export class Awards {
  constructor(G) {
    this.g = G; this.t = 1; this.peak = 0; this.act = null; this.queue = [];
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    G.events.on('lifeEnd', () => { this.peak = 0; });
    G.events.on('takedown', () => { if (!G.state.cheated) this.st.c.quiet++; });
    G.events.on('lostCops', () => { if (!G.state.cheated) { const c = this.st.c; c.lost++; if (this.peak >= 3) c.hot = 1; } this.peak = 0; });
  }
  get st() {
    const s = this.g.state; if (s.awards?.c) return s.awards;
    return s.awards = { n: {}, c: { taxi: 0, steps: 0, kelly: 0, hoops: 0, bike: 0, kayak: 0, quiet: 0, lost: 0, hot: 0, seen: {}, turf: {}, guns: {} } };
  }
  live(a) { return !a.needs || !!this.g.features[a.needs]; }
  goal(a) { return typeof a.goal === 'function' ? a.goal(this.g) : a.goal; }

  update(dt) {
    const G = this.g, P = G.player;
    if (!G.state.cheated) {
      const c = this.st.c, v = P.vehicle, a = G.interact.act;
      if (G.police.stars > this.peak) this.peak = G.police.stars;
      if (v && (v.T.pedal || v.T.cls === 'Kayak')) c[v.T.pedal ? 'bike' : 'kayak'] += v.speed * dt;
      // the old side activities don't save results, so look at them while they run and once more as they end
      if (a !== this.act) { if (this.act) this.ended(this.act, c); this.act = a; this.fares = 0; }
      if (a?.kind === 'taxi' && a.fares > this.fares) { c.taxi += a.fares - this.fares; this.fares = a.fares; }
      else if (a?.kind === 'hoops' && a.s?.made > c.hoops) c.hoops = a.s.made;
    } else this.act = null;
    if ((this.t -= dt) > 0) return; this.t = 1;
    this.check(); this.show();
  }
  ended(a, c) {
    if (a.kind === 'steps' && a.go && a.t < 9 && this.g.player.ped.pos.y > 9.6) c.steps = 1;
    if (a.kind === 'race' && a.cps && a.i >= a.cps.length && a.t < 75) c.kelly = 1;
  }

  // once a second: note where you are and what you own, then compare every award with its best so far
  check() {
    const G = this.g, s = G.state, P = G.player; if (s.cheated) return; const { n, c } = this.st;
    if (!P.vehicle && !P.dead) { const p = G.wpos(); for (const [k, r] of TOUR) if (!c.seen[k] && hyp(POI[k].x - p.x, POI[k].z - p.z) < r) c.seen[k] = 1; }
    for (const w of P.owned) if (w !== 'fists' && !c.guns[w]) c.guns[w] = 1;
    for (const k in s.gangs?.own) if (s.gangs.own[k] === 'you' && !c.turf[k]) c.turf[k] = 1;
    let got = null;
    for (const a of LIST) {
      if (!this.live(a)) continue; const was = n[a.id] || 0, now = a.read(s, c, G) || 0; if (now <= was) continue;
      n[a.id] = now; const goal = this.goal(a); if (was < goal && now >= goal) { s.cash += a.pay; (got ||= []).push(a); }
    }
    if (!got) return;
    if (got.length > 2) { const pay = got.reduce((x, a) => x + a.pay, 0); this.queue.push(`<b>${got.length} awards</b> for what you've already done${pay ? `, +${fmtMoney(pay)}` : ''}. See Progress in the pause menu.`); } // an old save, all at once
    else for (const a of got) this.queue.push(`<b>${a.name}</b>${a.pay ? `, +${fmtMoney(a.pay)}` : ''}`);
  }
  // one line at a time, and never over a scene, a big message, somebody talking or another notice
  show() {
    if (!this.queue.length) return; const G = this.g, h = G.hud;
    if (G.player.dead || G.photo || G.phone.open || h.bigT > 0 || h.subT > 0 || h.toastsEl.children.length || document.getElementById('hud').classList.contains('hidden-cine')) return;
    G.toast(`<span class="aw-line">${icon(true)}<span>${this.queue.shift()}</span></span>`, 5);
  }

  part(a) { return Math.max(0, Math.min(1, ((this.st.n[a.id] || 0) - a.from) / (this.goal(a) - a.from))); }
  // how complete: every group is the average of its awards, and the whole is the groups by their share
  score() {
    const by = {}; let sum = 0, all = 0;
    for (const [k, , w] of CATS) { const L = LIST.filter((a) => a.cat === k && this.live(a)); const v = L.length ? L.reduce((x, a) => x + this.part(a), 0) / L.length : 0; by[k] = v; if (L.length) { sum += v * w; all += w; } }
    return { by, all: sum / all };
  }
  far(a) {
    const goal = this.goal(a), n = Math.min(goal, this.st.n[a.id] || 0); if (n >= goal) return 'Done'; if (goal === 1 && !a.unit) return '';
    return a.unit === '$' ? `${fmtMoney(Math.floor(n))} of ${fmtMoney(goal)}` : a.unit ? `${(Math.floor(n * 10) / 10).toFixed(1)} of ${goal} ${a.unit}` : `${Math.floor(n)} of ${goal}`;
  }
  page(body) {
    this.check(); const pct = (v) => Math.floor(v * 100 + 1e-6), { by, all } = this.score(), L = LIST.filter((a) => this.live(a)), done = L.filter((a) => this.part(a) >= 1).length, seen = this.st.c.seen;
    const left = TOUR.filter(([k]) => !seen[k]).map(([k]) => POI[k].name);
    const row = (a) => { const on = this.part(a) >= 1; return `<div class="${on ? 'on' : ''}">${icon(on)}<p><b>${a.name}</b>${a.how}${a.id === 'tour' && !on ? ` Left: ${left.slice(0, 4).join(', ')}${left.length > 4 ? ` and ${left.length - 4} more` : ''}.` : ''}${a.pay && !on ? ` Pays ${fmtMoney(a.pay)}.` : ''}</p><span>${this.far(a)}</span></div>`; };
    body.innerHTML = `<h2>Progress, ${pct(all)}%</h2>${this.g.state.cheated ? '<p>Cheats were used on this save, so awards are paused.</p>' : ''}
      <table class="aw-top">${CATS.map(([k, name]) => `<tr><td>${name}</td><td><div class="bar"><i style="width:${by[k] * 100}%"></i></div></td><td>${pct(by[k])}%</td></tr>`).join('')}</table>
      <p>${done} of ${L.length} awards.${done === L.length ? ' That\'s everything. Go outside, the real one\'s pretty good too.' : ''}</p>
      ${CATS.map(([k, name]) => `<div class="aw-h">${name}</div><div class="aw">${L.filter((a) => a.cat === k).map(row).join('')}</div>`).join('')}`;
  }
}
