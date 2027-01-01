// PTA — boot, loading screen, game loop and glue between systems.
import * as THREE from 'three';
import { createRenderer, QUALITY } from './render.js';
import { Env } from './env.js';
import { initTextures, initMaterials, U, texturesReady } from './materials.js';
import { buildCity, heightAt } from './city.js';
import { buildRoadGraph, route, colliders, POI, districtAt, streetName, setSurfaceZones } from './map.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { FX } from './fx.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Player } from './player.js';
import { Combat } from './combat.js';
import { Police } from './police.js';
import { Audio } from './audio.js';
import { STATIONS } from './radio.js';
import { HUD, MAP_SCALE } from './hud.js';
import { Missions, Interactions } from './missions.js';
import { KIND } from './props.js';
import { startLite, halveTexture, suits } from './lite.js';
import { skipStill, updateReach, setReach } from './still.js';
import { updateScatter, setScatterReach } from './scatter.js';
import { Vehicle, collideStatic, collideVehicles } from './vehicles.js';
import { dropRider } from './bikebody.js';
import { makePistol, loadCharacters } from './character.js';
import { SpatialHash, R, clamp, fmtMoney, hyp } from './util.js';
import { BOUNDS, SCHUYLKILL, DELAWARE, WATER_Y } from './map.js';
import { Court } from './hoops.js';
import { Features } from './features.js';
import { POPS_TIP } from './looting.js';
import { Interiors } from './interiors.js';
import { Markers } from './markers.js';
import { Skids } from './skids.js';
import { installHeightFog, RiverReflection, SH } from './shading.js';
installHeightFog(); // must patch three's fog chunks before any material compiles

const $ = (id) => document.getElementById(id);
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked */ } } };
// the storage keys keep the old name so existing saves still load
const SAVE_KEY = 'phillygta.save.v1', SET_KEY = 'phillygta.settings.v1';

// ============ LOADING SCREEN (video carousel from the reel) ============
const CLIPS = ['parkway', 'broadst', 'lovepark', 'cheesesteak', 'oldcity', 'boathouse', 'southst', 'riverbank'];
const TIPS = [
  'Witnesses have to call it in. Stop a mugging before the phone comes out.',
  'Lost the cops? Heat sticks around. Change cars or clothes to shake it.',
  'A cheesesteak wit\' wiz from Pops\' fixes everything. Mostly.',
  'Press F to jump out of a car, even a moving one. It hurts.',
  'Deposit cash at ATMs: you lose what\'s in your pocket if you get wasted or busted.',
  'Run the Art Museum steps in under 9 seconds for a little something.',
  'Twelve golden pretzels are hidden around the city.',
  'South Street gets a brass band after dark.',
];
async function startLoader() {
  const track = $('reel-track');
  const tip = $('load-tip'); let ti = R.int(0, TIPS.length - 1); tip.textContent = TIPS[ti];
  setInterval(() => { ti = (ti + 1) % TIPS.length; tip.textContent = TIPS[ti]; }, 3200);
  // cards first with poster stills (as soon as each arrives), then swap in looping video (blob URLs work under strict media CSP)
  const order = [...CLIPS, ...CLIPS];
  const cards = order.map((n) => { const d = document.createElement('div'); d.className = 'reel-card'; track.appendChild(d); return { d, n }; });
  const blobs = {};
  await Promise.all(CLIPS.map(async (n) => {
    try {
      const [vb] = await Promise.all([fetch(`assets/clips/${n}.mp4`).then(r => r.blob()), fetch(`assets/clips/${n}.jpg`).then(r => r.blob()).then((b) => { const u = URL.createObjectURL(b); for (const c of cards) if (c.n === n) c.d.style.backgroundImage = `url(${u})`; })]);
      blobs[n] = { v: URL.createObjectURL(vb) };
    } catch { /* stills stay */ }
  }));
  for (const c of cards) {
    const b = blobs[c.n]; if (!b) continue;
    const v = document.createElement('video'); v.src = b.v; v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto';
    v.playbackRate = 0.7; v.addEventListener('loadeddata', () => { v.playbackRate = 0.7; v.play().catch(() => {}); });
    c.d.appendChild(v);
  }
}
const setLoad = (p, msg) => { $('load-fill').style.width = Math.round(p * 100) + '%'; if (msg) $('load-status').textContent = msg; };
const frameYield = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// ============ GAME ============
class EventBus { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }

const BARKS = {
  driver: ['Learn to drive, jagoff!', 'Yo! You see the light or what?!', 'Get outta the street!', 'Go Birds... and go AROUND me!'],
  scared: ['Oh my god!', 'Somebody call 911!', 'Not today, not today!', 'Run, hon, run!'],
  calling: ['Yeah, police? There\'s a maniac on {street}!', '911? Somethin\'s goin\' down on {street}!'],
  jacked: ['My car! That\'s my CAR!', 'Are you serious right now?!', 'I just paid that off!'],
  angry: ['You wanna go? Let\'s go!', 'Oh, you picked the wrong one.'],
  cop: ['Police! Get on the ground!', 'Hands where I can see \'em!'],
  bump: ['Watch it!', 'Yo, excuse you!', 'You blind or what?', 'Hey! Walkin\' here!'],
  arrest: ['Stop right there!', 'You\'re under arrest, pal!', 'Don\'t make me chase you up Broad Street!'],
  reenactor: ['Hear ye! Liberty for all! Tours at noon!', 'No taxation without representation!', 'The British are... no wait, wrong city.'],
};

async function boot() {
  startLoader();
  // graphics quality: picked for this computer until someone picks it themselves
  const kept = LS.get(SET_KEY, {}); if (!kept.picked && !kept.eased && kept.quality !== 'high') delete kept.quality;
  const settings = Object.assign({ quality: 'medium', assist: 'normal', chase: 'normal', sens: 1, invertY: false, slowmo: true, master: 0.8, music: 0.55, sfx: 0.9, hud: true, radio: 1 + Math.floor(Math.random() * 5), lastRadio: 1 }, kept); if (!kept.quality) settings.quality = suits(); if (!QUALITY[settings.quality]) settings.quality = 'low';
  const lite = settings.quality === 'lite', by = (l, a, b, c) => ({ lite: l, low: a, high: c })[settings.quality] ?? b; if (lite) { startLite(); setScatterReach(0.55); setReach(0.6); }
  setLoad(0.05, 'Starting the engine…');
  let texReady = null; const charsP = loadCharacters('assets/models/', () => {}, { count: window.__testLite ? 8 : by(10, 14, 24, 32), onBody: (sc) => { if (lite) sc.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { m.normalMap = null; halveTexture(m.map); } }); texReady && sc.traverse((o) => { if (o.isMesh) for (const t of [o.material.map, o.material.normalMap]) if (t) texReady(t); }); } }); // realistic rigged people + mocap clips, fetched while the city builds
  const rend = await createRenderer($('game'), settings.quality);
  const { scene, camera, renderer } = rend; if (!window.__testLite) texReady = (t) => renderer.initTexture(t); // send textures to the GPU as they arrive, not on first sight
  setLoad(0.15, 'Painting brick and limestone…'); await frameYield();
  initTextures(); initMaterials();
  const quality = { ...rend.q, traffic: by(12, 18, 28, 34), peds: by(20, 30, 44, 56) };
  const env = new Env(scene, renderer, quality);
  setLoad(0.3, 'Building Center City…'); await frameYield();
  try { await Promise.race([Promise.all([...[400, 500, 600, 700].map((w) => document.fonts.load(w + ' 32px "Saira Condensed"'))]), new Promise((r) => setTimeout(r, 2500))]); } catch { /* fonts are optional */ }
  skipStill(scene); const city = buildCity(scene, quality, (p, m) => setLoad(0.3 + p * 0.4, m));
  await frameYield();
  setLoad(0.72, 'Casting the people of Philly…'); await charsP;
  setLoad(0.74, 'Lighting the sky…'); await Promise.all([texturesReady(), env.loadSky()]);

  const G = window.game = {
    scene, camera, renderer, rend, env, city, settings, quality, colliders, makePistol,
    input: new Input($('game')), events: new EventBus(),
    graph: buildRoadGraph(), vehicles: [], vHash: new SpatialHash(20), pHash: new SpatialHash(10),
    state: { cash: 200, bank: 0, dirty: 0, done: [], skills: { driving: 5, shooting: 5, stamina: 10, strength: 10, stealth: 0, charisma: 10 }, relationship: 20, profile: 0, rep: {}, pretzels: [], ate: 0, kills: 0, copKills: 0, crashes: 0, waypoint: null, oldSchool: false, god: false, stars: 0, feed: [] },
    ui: { blocking: false, hitmarker() { const c = $('crosshair'); c.classList.add('hit'); setTimeout(() => c.classList.remove('hit'), 120); }, damageFlash() { $('game').style.filter = 'saturate(1.6) sepia(.4) hue-rotate(-30deg)'; setTimeout(() => $('game').style.filter = '', 90); } },
    timeScale: 1, slowT: 0, time: 0, paused: false, __noRender: !!window.__testNoRender, firstSpawn: true,
  };
  const vf = new THREE.Frustum(), vm = new THREE.Matrix4(), vs = new THREE.Sphere(); let vfN = -1;
  G.inView = (x, y, z, r) => { if (vfN !== G.frameN) { vfN = G.frameN; camera.updateMatrixWorld(); vf.setFromProjectionMatrix(vm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); } vs.center.set(x, y, z); vs.radius = r; return vf.intersectsSphere(vs); };
  G.camRig = new CameraRig(camera); G.camRig.yaw = 0; G.camRig.vehicles = G.vehicles; G.input.sens = settings.sens; G.input.invertY = settings.invertY;
  G.fx = new FX(scene);
  city.props.onBreak = (p, sp) => { // sound, sparks and (for lamps) the light goes out
    G.fx.sparks(p.x, 0.6, p.z, p.kind === 'lamp' || p.kind === 'signal' ? 14 : 5); G.audio?.clang?.(p.x, p.z, clamp(sp / 18, 0.3, 1)); if (p.lamp) { const a = city.glowPoints.geometry.attributes.size; p.gs = a.getX(p.lamp.gi); a.setX(p.lamp.gi, 0); a.needsUpdate = true; G.fx.sparks(p.x, 5, p.z, 10); G.audio?.glass?.(); }
    if (p.kind === 'news' || p.kind === 'bin' || p.kind === 'mail') G.fx.paper?.(p.x, p.z, p.kind === 'mail' ? 14 : 8);
  };
  city.props.onFix = (p) => { if (p.lamp) { const a = city.glowPoints.geometry.attributes.size; a.setX(p.lamp.gi, p.gs); a.needsUpdate = true; } };
  G.audio = new Audio(G); Object.assign(G.audio.vol, { master: settings.master, music: settings.music, sfx: settings.sfx }); G.audio.last = settings.radio || settings.lastRadio; G.audio.tune(settings.radio, true);
  G.keepRadio = (i, last) => { settings.radio = i; settings.lastRadio = last; LS.set(SET_KEY, settings); };
  G.addVehicle = (v) => { scene.add(v.group); G.vehicles.push(v); v.onImpact = (k) => { if (v === G.player?.vehicle) { G.audio.crash(k / 15); if (k > 15 && G.settings.slowmo) { G.timeScale = 0.35; G.slowT = 0.55; } G.state.crashes++; G.player.drivingClean = 0; } }; };
  G.removeVehicle = (v) => { scene.remove(v.group); const i = G.vehicles.indexOf(v); if (i >= 0) G.vehicles.splice(i, 1); if (v.T.bike) dropRider(v); else v.body.geometry.dispose(); };
  G.input.phoneOpen = () => !!G.phone?.open;
  G.toast = (h, t) => G.hud ? G.hud.toast(h, t) : null;
  G.big = (a, b, t) => G.hud.big(a, b, t);
  G.feed = (user, text) => { G.state.feed.unshift({ user, text, t: G.env.timeString }); G.state.feed.length = Math.min(G.state.feed.length, 30); };
  G.skill = (k, e) => { const s = G.state.skills; const before = Math.floor(s[k]); s[k] = Math.min(100, s[k] + (0.6 * e) / (1 + s[k] / 50)); if (Math.floor(s[k] / 10) > Math.floor(before / 10)) G.toast(`<b>${k[0].toUpperCase() + k.slice(1)}</b> skill up: ${Math.floor(s[k])}`); };
  G.profile = (d) => { G.state.profile = clamp(G.state.profile + d, 0, 100); };
  G.bark = (who, kind) => {
    const lines = BARKS[kind]; if (!lines) return; const p = who.pos || { x: who.x, z: who.z };
    if (hyp(p.x - G.player.pos.x, p.z - G.player.pos.z) > 28) return;
    const st = streetName('x', Math.round(p.x / 100) * 100) || 'Broad St';
    const label = kind === 'cop' || kind === 'arrest' ? 'Cop' : kind === 'reenactor' ? 'Town crier' : kind === 'driver' ? 'Driver' : (who.look?.female ? 'Woman' : 'Man');
    G.hud.subtitle(`<b>${label}:</b> ${R.pick(lines).replace('{street}', st)}`, 2.6);
    who.char?.setExpression?.(kind === 'bump' || kind === 'angry' || kind === 'cop' || kind === 'arrest' ? 3 : 1); who.char?.say?.(1.8);
  };
  G.crime = (type, sev, x, z, direct = false) => {
    if (G.state.god) return;
    const P = G.player.pos;
    // police who can see it respond instantly
    let seen = direct;
    for (const c of G.police.cops) { if (c.dead) continue; const cp = c.inVehicle ? { x: c.inVehicle.x, z: c.inVehicle.z } : c.pos; if (G.police.canSee(cp.x, cp.z, P.x, P.z, 60)) { seen = true; break; } }
    if (seen) G.police.witness(sev, x, z);
    else G.peds.alarm(x, z, type === 'gunfire' || type === 'shoot' ? 60 : 30, sev, { sight: type !== 'gunfire' && type !== 'shoot' });
    if (sev >= 2) G.profile(sev * 0.5);
    if (type === 'shoot' && R() < 0.3) G.feed('@fishtown_frank', `Shots fired near ${districtAt(x, z)}. Stay safe, Philly.`);
  };
  G.onPedDeath = (p, from, kind) => {
    G.events.emit('pedDeath', p, from, kind);
    if (from?.isPlayer || from === G.player.ped) { G.state.kills++; if (p.role === 'cop') { G.state.copKills++; G.police.addStar(1); } G.profile(p.role === 'civ' || p.role === 'tourist' ? 3 : 1); G.crime('murder', p.role === 'cop' ? 4 : 2, p.pos.x, p.pos.z); }
  };
  G.changeOutfit = (n, free = false) => {
    const P = G.player, L = P.lead; L.outfit = n;
    const outfits = P.active === 'dez' ? [{ tintShirt: null, tintPants: null }, { tintShirt: '#2b2b2e', tintPants: '#26272b' }, { tintShirt: '#7a2230', tintPants: '#c9b58a' }, { tintShirt: '#2f4a2c', tintPants: '#3a3a3a' }]
      : [{ tintShirt: null, tintPants: null }, { tintShirt: '#e9c434', tintPants: '#1f2b4a' }, { tintShirt: '#c8201e', tintPants: '#262626' }, { tintShirt: '#5b3a8c', tintPants: '#3a5d8f' }];
    Object.assign(L.look, outfits[n % outfits.length]);
    const old = P.ped; const pos = old.pos.clone(), h = old.h; scene.remove(old.char.root); old.char.dispose();
    const np = new (old.constructor)(G, L.look, { role: 'lead' }); np.isPlayer = true; np.lead = P.active; np.setPos(pos.x, pos.z, h); scene.add(np.char.root); L.ped = np; P.setWeapon(P.weapon);
    if (G.police.heat.outfit) { delete G.police.heat.outfit; delete G.police.heat.appearance; G.toast('New look: <b>outfit</b> heat cleared.'); }
    if (!free) G.audio.cash();
  };
  G.teleport = (x, z) => { const P = G.player; if (z < 2000) G.interiors.clear(); if (P.vehicle) P.vehicle.place(x, z, P.vehicle.h); else P.ped.setPos(x, z, P.ped.h); };
  // your place on the city map (the door you came in by, while inside a building)
  G.wpos = () => G.inside ? G.inside.door : G.player.pos;
  G.nextQuest = () => G.missions.active || G.interact.act || G.police.stars ? null : G.missions.available()[0] || null;
  // the one place the game is pointing you to right now
  G.guide = () => {
    const m = G.missions.marker, w = G.state.waypoint; if (m) return { x: m.x, z: m.z, c: '#f2b632', follow: G.missions.follow };
    if (w) return { x: w.x, z: w.z, c: '#ff4fa3', title: 'Waypoint' }; const q = G.nextQuest(); return q ? { x: q.x, z: q.z, c: '#f2b632', title: q.title } : null;
  };
  G.carSpot = (v, p) => carSpot(G, v, p);
  // T: a cab straight to the next quest or waypoint
  G.cab = () => {
    const st = G.state, to = G.missions.active ? null : G.guide(); if (!to) return G.toast(G.missions.active ? 'No cabs in the middle of a job.' : 'Set a waypoint on the map first.');
    if (G.interact.act) return; if (G.police.stars) return G.toast('No cab will stop for you right now.'); if (G.inside) return G.toast('Step outside to catch a cab.');
    if (hyp(to.x - G.player.pos.x, to.z - G.player.pos.z) < 60) return G.toast('You\'re almost there. Follow the arrows.'); if (st.cash < 20) return G.toast('A cab costs $20.');
    G.fade(() => { st.cash -= 20; if (G.player.vehicle) G.player.exit(true); G.player.enterT = 0; const n = route(G.graph, to.x, to.z, to.x, to.z)[0] || to, p = to.title === 'Waypoint' ? { x: n.x + 9.5, z: n.z + 9.5 } : { x: to.x + 3.5, z: to.z + 1 }; G.colliders.resolveCircle(p, 0.5, 1); G.teleport(p.x, p.z); if (G.player.vel) G.player.vel.x = G.player.vel.z = 0; G.camRig.yaw = Math.atan2(p.x - to.x, p.z - to.z); G.env.setHour(G.env.hour + 0.4); G.audio.cash(); G.toast('Cab fare <b>$20</b>.'); });
  };
  // fade to black, do something, fade back in
  G.fade = (fn, t = 0.3) => { if (G._fade) return; G._fade = { t, T: t, fn }; $('fade').classList.add('on'); };
  G.gps = { path: [], target: null, t: 0, set(t) { this.target = t; this.t = 0; if (!t) this.path = []; } };

  setLoad(0.75, 'Hiring pedestrians…'); await frameYield();
  G.hud = new HUD(G);
  G.combat = new Combat(G);
  G.player = new Player(G);
  G.traffic = new Traffic(G);
  G.peds = new Peds(G);
  G.police = new Police(G);
  G.missions = new Missions(G);
  setSurfaceZones(city.zoneCanvas, BOUNDS);
  G.interiors = new Interiors(G); G.interact = new Interactions(G); G.court = new Court(G, city.hoops); G.markers = new Markers(G); G.skids = new Skids(scene);
  G.features = new Features(G);

  // starting point: Dez's rowhouse, South Philly, golden hour, his '90s sedan at the curb
  const startCar = new Vehicle('sedan', '#1d2a24'); startCar.place(158, 605.7, Math.PI / 2); startCar.owned = true; startCar.locked = false; startCar.keep = true; startCar.fuel = startCar.fuelMax; G.addVehicle(startCar);
  G.player.ped.setPos(POI.safeDez.door.x, POI.safeDez.door.z - 1, Math.PI);
  G.player.leads.gina.ped.setPos(POI.safeGina.door.x, POI.safeGina.door.z, 0);
  env.setHour(16.4);
  for (const p of city.pigeons || []) G.fx.addFlock(p.x, p.z, 14);
  loadGame(G, LS.get(SAVE_KEY, null));
  G.homeCar = startCar; G.features.call('loaded'); // features that keep things in G.state put them back now
  G.camRig.yaw = G.player.ped.h + Math.PI;

  // 07: planar river reflections (medium and high; it renders the city a second time, but only while you're near a river)
  if (!lite && settings.quality !== 'low' && city.water) { G.refl = new RiverReflection(renderer, scene, camera, WATER_Y + 0.02, { scale: settings.quality === 'high' ? 0.5 : 0.35 }); G.refl.hide.push(city.water); }
  G.preRender = (dt) => {
    updateScatter(camera.position.x, camera.position.z); updateReach(camera.position.x, camera.position.z);
    SH.uTime.value = G.time || 0;
    G.rend.setExposure(0.76 - G.env.night * 0.1); // ACES boosts input by 1/0.6 internally; this keeps mid-tones near the old look and lamps unclipped
    if (G.refl) {
      const cx = camera.position.x; const dS = Math.max(0, Math.abs(cx - (SCHUYLKILL.x0 + SCHUYLKILL.x1) / 2) - (SCHUYLKILL.x1 - SCHUYLKILL.x0) / 2), dD = Math.max(0, DELAWARE.x0 - cx);
      const d = Math.min(dS, dD); const near = camera.position.y > WATER_Y + 0.3 ? 1 - Math.min(1, Math.max(0, (d - 260) / 200)) : 0;
      // safety net for weaker GPUs: if the frame rate sags below ~30 fps while reflecting, switch reflections off
      if (!G.__dt && G.refl.enabled && near > 0 && G.fps && G.fps < 30) { G._slowRefl = (G._slowRefl || 0) + (dt || 0.016); if (G._slowRefl > 4) G.refl.enabled = false; } else G._slowRefl = 0;
      G.refl.update(near, dt || 0.016);
    }
  };

  // warm up: spawn traffic/peds near the start, compile shaders, render a few frames
  setLoad(0.85, 'Compiling shaders…'); await frameYield();
  for (let i = 0; i < 60; i++) { G.traffic.spawnT = 0; G.traffic.update(0.016, 0); G.peds.spawnT = 0; G.peds.update(0.016); }
  G.firstSpawn = false;
  rebuildHashes(G);
  env.update(0, G.player.pos, true); city.update(0.1, G.player.pos, env.night, 0);
  G.camRig.update(0.016, G.input, G.player, G.fx);
  try { await renderer.compileAsync(scene, camera); } catch { /* older drivers */ }
  G.preRender(0.016); rend.render(0.016);
  setLoad(1, 'Ready. Welcome to Philly.');
  let started = false, saved = !!LS.get(SAVE_KEY, null);
  G.save = (silent) => { saved = true; LS.set(SAVE_KEY, saveGame(G)); if (!silent) G.toast('Game saved.'); };
  // progress also saves by itself: every two minutes, and when you close or leave the tab. Never while dead or once a new game (which erases the save) was asked for.
  $('pause').addEventListener('click', (e) => { if (e.target.id === 'b-load') G.noSave = true; }, true); // loading means going back to the old save
  const auto = () => { if (!started || G.noSave || G.player.dead || saved && !LS.get(SAVE_KEY, null)) return; G.save(true); saved = true; };
  addEventListener('pagehide', auto); document.addEventListener('visibilitychange', () => { if (document.hidden) auto(); }); setInterval(() => { if (!G.paused && !G.missions.active && !G.police.stars) auto(); }, 120000);
  G.wasted = () => endLife(G, 'WASTED');
  G.busted = () => endLife(G, 'BUSTED');
  setupMenus(G); watchGraphics(G);

  // hold the loading screen for 5–7 s total so the reel gets its moment
  const elapsed = performance.now() - window.__boot.t0; const minT = 5500;
  if (elapsed < minT) await new Promise(r => setTimeout(r, minT - elapsed));
  const btn = $('start-btn'); btn.hidden = false; $('load-status').textContent = 'Ready.';
  const go = () => {
    if (started) return; started = true;
    G.audio.init(); G.audio.resume(); G.input.wantLock = true; G.input.lock();
    $('loader').classList.add('gone'); setTimeout(() => $('loader').remove(), 900); $('hud').hidden = false;
    G.big('Philadelphia', 'South Philly, ' + env.timeString, 3);
    setTimeout(() => G.toast('Follow the yellow arrows to your first quest, or press <b>T</b> to take a cab there. <b>Esc</b> opens the map.', 9), 2500);
  };
  btn.onclick = go; addEventListener('keydown', go, { once: true });
  // auto-start after 7 s (audio/pointer lock wait for the first click)
  setTimeout(() => { if (!started) { go(); } }, Math.max(0, 7000 - (performance.now() - window.__boot.t0)) + 1500);
  window.__ready = true;
  loop(G);
}

function rebuildHashes(G) {
  G.vHash.clear(); for (const v of G.vehicles) G.vHash.insert(v, v.x, v.z);
  G.pHash.clear(); for (const p of G.peds.list) if (!p.dead && !p.inVehicle) G.pHash.insert(p, p.pos.x, p.pos.z);
  for (const c of G.police.cops) if (!c.dead && !c.inVehicle) G.pHash.insert(c, c.pos.x, c.pos.z);
  const P = G.player; if (!P.vehicle) G.pHash.insert(P.ped, P.ped.pos.x, P.ped.pos.z);
}

function stepVehicles(G, dt) {
  const P = G.player, pp = P.pos;
  const SUB = 1 / 120; let acc = dt; const assists = { counter: G.settings.assist !== 'off', arcade: G.settings.assist === 'arcade', wet: G.env.rain };
  const active = G.vehicles.filter(v => v.mode !== 'traffic' && (v.speed > 0.05 || v.mode === 'player' || v.mode === 'cop' || Math.abs(v.r) > 0.01) && Math.abs(v.x - pp.x) < 350 && Math.abs(v.z - pp.z) < 350);
  while (acc > 1e-6) {
    const h = Math.min(SUB, acc); acc -= h;
    for (const v of active) {
      if (v.mode === 'parked' || v.mode === 'wreck' || v.mode === 'ai') { v.input.throttle = 0; v.input.steer *= 0.9; v.input.brake = v.mode === 'ai' ? 1 : 0.6; v.input.handbrake = v.mode === 'wreck' ? 1 : 0; }
      v.step(h, v.mode === 'player' ? assists : { wet: G.env.rain, counter: true });
      collideStatic(v, h);
    }
  }
  // vehicle–vehicle (moving ones against everything nearby)
  const near = [];
  for (const v of active) {
    G.vHash.query(v.x, v.z, 12, near);
    for (const o of near) {
      if (o === v || (active.includes(o) && o.id < v.id)) continue;
      const k = collideVehicles(v, o);
      if (k > 2) {
        if (o.mode === 'traffic') G.traffic.disrupt(o);
        if (k > 6) { G.fx.sparks((v.x + o.x) / 2, 0.8, (v.z + o.z) / 2, 10); }
        if (v === P.vehicle || o === P.vehicle) { G.audio.crash(k / 12); if (k > 15 && G.settings.slowmo) { G.timeScale = 0.35; G.slowT = 0.5; } const other = v === P.vehicle ? o : v; if (other.police) G.crime('ramcop', 2, other.x, other.z, true); else if (k > 6) G.crime('crash', 0, other.x, other.z); if (other.mode === 'ai' && R() < 0.5) G.bark(other, 'driver'); }
      }
    }
    // people see it coming and get out of the way, if they have time
    if (v.speed > 6 && v.mode !== 'traffic' && !P.dead) { const fx = v.vx / v.speed, fz = v.vz / v.speed, look = Math.min(20, v.speed * 0.75);
      for (const p of G.pHash.query(v.x + fx * look * 0.6, v.z + fz * look * 0.6, look * 0.6 + 2, near)) { if (p.dead || p.isPlayer || p.lying || p.stagger > 0 || p.role === 'cop' || p.role === 'band' || p.inVehicle || p.state === 'script' || p.dodgeT > G.time) continue; const dx = p.pos.x - v.x, dz = p.pos.z - v.z, f = dx * fx + dz * fz, s = Math.abs(dx * -fz + dz * fx), t = (f - v.T.L / 2) / v.speed; if (t < 0.2 || t > 0.75 || s > v.T.W / 2 + 0.6) continue; if (R() < 0.62) p.dodge(v); else p.dodgeT = G.time + 1.5; } }
    // vehicle vs pedestrians
    if (v.speed > 3) {
      G.pHash.query(v.x, v.z, v.T.L / 2 + 1.5, near);
      for (const p of near) {
        if (p.dead || p.isPlayer || p.down > 0 || p.afloat || Math.abs(p.pos.y - v.y) > 2.5) continue;
        const dx = p.pos.x - v.x, dz = p.pos.z - v.z, fx = Math.sin(v.h), fz = Math.cos(v.h);
        const lf = dx * fx + dz * fz, ls = Math.abs(dx * -fz + dz * fx);
        if (Math.abs(lf) < v.T.L / 2 + 0.3 && ls < v.T.W / 2 + 0.3) {
          const sp = v.speed; p.pos.x += v.vx * 0.08; p.pos.z += v.vz * 0.08;
          p.hitV = { x: v.vx, z: v.vz }; p.hurt(sp * 6, v === P.vehicle ? P.ped : null, 'car'); G.fx.dust(p.pos.x, 0.5, p.pos.z); G.audio.punch();
          if (v === P.vehicle) { G.crime(p.role === 'cop' ? 'hitcop' : 'hitrun', p.dead ? (p.role === 'cop' ? 3 : 2) : 1, p.pos.x, p.pos.z, p.role === 'cop'); v.damage(5); }
        }
      }
    }
  }
  // fire & explosions
  for (const v of G.vehicles) {
    if (v.health < v.maxHealth * 0.35 && !v.dead && Math.abs(v.x - pp.x) < 150 && Math.abs(v.z - pp.z) < 150 && R() < 0.3) G.fx.smoke(v.x + Math.sin(v.h) * v.T.L * 0.38, v.y + 1.1, v.z + Math.cos(v.h) * v.T.L * 0.38, 0.8, v.health < v.maxHealth * 0.15 ? 1 : 0);
    if (v.fireT > 0 && !v.dead) {
      v.fireT -= dt; G.fx.fire(v.x + Math.sin(v.h) * v.T.L * 0.35, v.y + 1.1, v.z + Math.cos(v.h) * v.T.L * 0.35, 1.2);
      if (v === P.vehicle && (v.fireT * 4 | 0) % 4 === 0) G.hud.prompt(`<b>The ${v.T.bike ? 'bike' : 'car'} is on fire!</b> Press <kbd>F</kbd> to get ${v.T.bike ? 'off' : 'out'}!`);
      if (v.fireT <= 0) explode(G, v);
    }
    if (Math.abs(v.x - pp.x) < 130 && Math.abs(v.z - pp.z) < 130 && (v.mode === 'player' || v.mode === 'cop' || v.mode === 'parked' || v.mode === 'ai')) {
      // sliding tires leave rubber and smoke; hard braking leaves lighter marks at all four wheels
      const sp = v.speed, side = sp > 3 ? clamp((v.slip - 0.16) * 2.6, 0, 1) : v.slip > 0.5 ? 0.6 : 0, brk = 0, ch = Math.cos(v.h), sh = Math.sin(v.h), soft = v.surf === 'grass';
      v.wheels.forEach((w, k) => { const q = w.piv.position, x = v.x + ch * q.x + sh * q.z, z = v.z - sh * q.x + ch * q.z, a = Math.max(k > 1 ? side : side * 0.45, brk); G.skids.mark(v.id * 4 + k, x, z, v.T.bus ? 0.3 : 0.2, soft ? 0 : a * 0.62);
        if (soft ? sp > 4 && R() < 0.25 : k > 1 && side > 0.3 && R() < 0.35 + side * 0.4) { if (soft) G.fx.dust(x, 0.2, z); else G.fx.tireSmoke(x, z, 0.35 + side * 0.65); } });
    }
  }
}
function explode(G, v) {
  v.dead = true; v.mode = 'wreck'; v.health = 0; v.siren = false;
  G.fx.explosion(v.x, v.y, v.z); G.audio.explosion(v.x, v.z);
  v.char(); v.doorWant = 0;
  v.vz += (R() - 0.5) * 4; v.vx += (R() - 0.5) * 4; v.y += 0.3;
  const P = G.player, mine = !!v.blame, by = mine ? P.ped : null;
  if (P.vehicle === v) { P.exit(true); G.combat.hitPlayer(150, v, 'boom'); }
  else { const d = hyp(P.pos.x - v.x, P.pos.z - v.z); if (d < 8) G.combat.hitPlayer((8 - d) * 12, v, 'boom'); }
  for (const p of [...G.peds.list, ...G.police.cops]) { const d = hyp(p.pos.x - v.x, p.pos.z - v.z); if (d < 7 && !p.dead) p.hurt(200 - d * 20, by, 'boom'); }
  for (const o of G.vehicles) { if (o === v) continue; const d = hyp(o.x - v.x, o.z - v.z); if (d < 9) { o.damage((9 - d) * 60, by); if (o.mode === 'traffic') G.traffic.disrupt(o); } }
  for (const b of colliders.query(v.x, v.z, 6)) if (b.prop) { const dx = b.prop.x - v.x, dz = b.prop.z - v.z, d = hyp(dx, dz) || 1; if (d < 6 && KIND[b.prop.kind].v) G.city.props.crash(b.prop, dx / d * 12, dz / d * 12, true); }
  G.peds.alarm(v.x, v.z, 80, 0);
  if (mine) { if (v.police) G.crime('copcar', 3, v.x, v.z, true); else G.crime('arson', 2, v.x, v.z); }
}

function endLife(G, kind) {
  const P = G.player; if (P.dead) return; P.dead = true; G.events.emit('lifeEnd', kind); if (G.interact.act) G.interact.endAct(); P.endGesture();
  G.missions.active && G.missions.fail(kind === 'WASTED' ? 'You died.' : 'You got busted.');
  const lost = G.state.cash; const fee = kind === 'WASTED' ? 300 : 500;
  G.big(kind === 'WASTED' ? 'Wasted' : 'Busted', kind === 'WASTED' ? `Hospital bill ${fmtMoney(fee)}, pocket cash lost` : `Bail ${fmtMoney(fee)}, pocket cash and guns confiscated`, 4.5);
  $('hud').classList.add('hidden-cine'); G.timeScale = 0.4; G.slowT = 3;
  if (P.vehicle) P.exit(true);
  P.enterT = 0; P.deathAnim = kind === 'WASTED' ? 'fall' : 'kneel'; P.ped.char.animT = 0;
  setTimeout(() => {
    G.state.cash = 0; G.state.bank = Math.max(0, G.state.bank - Math.max(0, fee - lost));
    if (kind === 'BUSTED') { P.owned = new Set(['fists']); P.ammo = {}; P.setWeapon('fists'); }
    G.police.wipe(); P.health = 100; P.armor = 0; P.dead = false; P.deathAnim = null; P.reset();
    const sp = kind === 'WASTED' ? POI.hospital.spawn : POI.precinct.spawn;
    G.interiors.clear(); P.ped.setPos(sp.x, sp.z, 0); G.camRig.yaw = Math.PI; $('hud').classList.remove('hidden-cine');
    G.env.setHour(G.env.hour + 6); G.toast(kind === 'WASTED' ? 'Patched up at the hospital.' : 'Released from the Roundhouse.');
  }, 4200);
}

// ---------------- save / load ----------------
// the nearest place a car fits: clear of walls, props, water, people and other cars
function carSpot(G, v, p) {
  const L = v.T.L / 2 + 0.4, W = v.T.W / 2 + 0.4, q = {}, g0 = heightAt(p.x, p.z);
  for (let r = 3.5; r <= 24; r += 2) for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    for (const h of [0, Math.PI / 2]) {
      const fx = Math.sin(h), fz = Math.cos(h); let ok = Math.abs(heightAt(x, z) - g0) < 0.8;
      for (let f = -1; f <= 1 && ok; f++) for (let s = -1; s <= 1 && ok; s++) { q.x = x + fx * f * L + fz * s * W; q.z = z + fz * f * L - fx * s * W; ok = !colliders.resolveCircle(q, 0.3, 1) && heightAt(q.x, q.z) > -0.3; }
      if (ok) for (const o of G.vehicles) if (o !== v && hyp(o.x - x, o.z - z) < o.T.L / 2 + L) { ok = false; break; }
      if (ok && !G.peds.list.some((o) => hyp(o.pos.x - x, o.pos.z - z) < L)) return { x, z, h };
    }
  }
  return null;
}
function saveGame(G) {
  const P = G.player, s = G.state;
  return { v: 1, s: { ...s, feed: s.feed.slice(0, 10) }, hour: G.env.hour, active: P.active, gina: P.ginaUnlocked, owned: [...P.owned], ammo: P.ammo, weapon: P.weapon,
    leads: Object.fromEntries(Object.entries(P.leads).map(([k, L]) => [k, { x: k === P.active ? G.wpos().x : L.ped.pos.z > 2000 ? G.wpos().x : L.ped.pos.x, z: k === P.active || L.ped.pos.z > 2000 ? G.wpos().z : L.ped.pos.z, health: L.health, armor: L.armor, outfit: L.outfit }])) };
}
function loadGame(G, d) {
  if (!d || d.v !== 1) return;
  try {
    Object.assign(G.state, d.s); G.env.setHour(d.hour ?? 17.4);
    const P = G.player; P.ginaUnlocked = !!d.gina; P.owned = new Set(d.owned || ['fists']); P.ammo = { ...d.ammo };
    for (const k in d.leads || {}) { const L = P.leads[k], o = d.leads[k]; L.health = o.health > 0 ? o.health : 100; L.armor = o.armor ?? 0; L.ped.setPos(o.x, o.z, 0); }
    P.active = d.active || 'dez'; for (const k in d.leads || {}) if (d.leads[k].outfit) { const was = P.active; P.active = k; G.changeOutfit(d.leads[k].outfit, true); P.active = was; }
    P.setWeapon(P.owned.has(d.weapon) ? d.weapon : 'fists');
    G.toast?.('Save loaded.');
  } catch (e) { console.warn('bad save', e); }
}

// ---------------- pause menu, map, phone, photo mode ----------------
function setupMenus(G) {
  const pause = $('pause'), body = $('pause-body');
  let tab = 'map';
  const tabs = {
    awards: () => G.features.awards?.page(body),
    map: () => {
      body.innerHTML = '<h2>Philadelphia</h2><canvas id="bigmap"></canvas><p style="opacity:.7;max-width:640px">The blinking marker is your next quest. Click anywhere to set a waypoint (pink), and click it again to clear it. Press T in the game to take a cab there.</p>';
      const c = $('bigmap'); const S = 900; c.width = S; c.height = S; const g = c.getContext('2d');
      const base = G.hud.base; const scale = S / Math.max(base.width, base.height);
      const draw = () => {
        g.fillStyle = '#1d3a52'; g.fillRect(0, 0, S, S);
        g.drawImage(base, 0, (S - base.height * scale) / 2, base.width * scale, base.height * scale);
        const tx = (x) => (x - BOUNDS.x0) * MAP_SCALE * scale, tz = (z) => (z - BOUNDS.z0) * MAP_SCALE * scale + (S - base.height * scale) / 2;
        g.font = '600 15px "Saira Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        G.features.call('drawMap', g, tx, tz, MAP_SCALE * scale, true);
        const rt = G.gps.path, w0 = G.wpos(), gd = G.guide(); if (gd && rt.length) { g.strokeStyle = gd.c; g.lineWidth = 5; g.lineJoin = 'round'; g.setLineDash([14, 9]); g.lineDashOffset = -performance.now() / 40; g.beginPath(); g.moveTo(tx(w0.x), tz(w0.z)); for (const n of rt) g.lineTo(tx(n.x), tz(n.z)); g.stroke(); g.setLineDash([]); }
        const ph = performance.now() / 900 % 1; for (const ic of G.hud.icons()) if (gd && hyp(ic.x - gd.x, ic.z - gd.z) < 3) { g.strokeStyle = gd.c; g.globalAlpha = 1 - ph; g.lineWidth = 4; g.beginPath(); g.arc(tx(ic.x), tz(ic.z), 12 + ph * 26, 0, 7); g.stroke(); g.globalAlpha = 1; }
        for (const ic of G.hud.icons()) { const on = gd && hyp(ic.x - gd.x, ic.z - gd.z) < 3, r = ic.small ? 7 : on ? 12 + 3 * Math.sin(performance.now() / 150) : 10; g.fillStyle = '#1a120c'; g.beginPath(); g.arc(tx(ic.x), tz(ic.z), r + 2, 0, 7); g.fill(); g.fillStyle = ic.c; g.beginPath(); g.arc(tx(ic.x), tz(ic.z), r, 0, 7); g.fill(); g.fillStyle = '#1a120c'; g.fillText(ic.t, tx(ic.x), tz(ic.z) + 1); }
        const p = G.wpos(); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.arc(tx(p.x), tz(p.z), 8, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#fff'; g.font = '600 16px "Saira Condensed", sans-serif'; g.fillText('You', tx(p.x), tz(p.z) - 16);
      };
      const loop = () => { if (!c.isConnected || pause.hidden) return; draw(); requestAnimationFrame(loop); }; loop();
      c.onclick = (e) => { const r = c.getBoundingClientRect(); const mx = (e.clientX - r.left) / r.width * S, my = (e.clientY - r.top) / r.height * S; const x = mx / scale / MAP_SCALE + BOUNDS.x0, z = (my - (S - base.height * scale) / 2) / scale / MAP_SCALE + BOUNDS.z0; const wp = G.state.waypoint; if (wp && hyp(wp.x - x, wp.z - z) < 40) G.state.waypoint = null; else G.state.waypoint = { x, z }; if (!G.missions.marker) G.gps.set(G.state.waypoint); draw(); };
    },
    brief: () => {
      const d = G.state.done;
      body.innerHTML = '<h2>Brief</h2>' + G.missions.list.map(m => `<div class="mission-row ${d.includes(m.id) ? 'done' : ''}"><b>${m.title}</b> ${m.giver}${d.includes(m.id) ? ', done' : (m.after || []).every(a => d.includes(a)) ? ', <span style="color:var(--go)">available</span>' : ', locked'}<br>${m.brief}</div>`).join('') +
        '<h2 style="margin-top:24px">Side activities</h2>' + [['Run the Steps', 'Art Museum, on foot. Beat 9 seconds.'], ['Kelly Drive Sprint', 'In a car, from the south end of Kelly Drive.'], ['Seger Park Hoops', 'Ten shots around the arc.'], ['Taxi fares', 'Get in a cab and press J.'], ['Golden pretzels', `${G.state.pretzels.length} of 12 found.`], ['Purse snatchers', 'Chase them down when somebody yells.'], ...G.features.collect('brief')].map(([a, b]) => `<div class="mission-row"><b>${a}</b><br>${b}</div>`).join('');
    },
    stats: () => {
      const s = G.state, sk = s.skills; const tiers = ['Strangers', 'Partners', 'Close', 'Ride or Die']; const prof = ['Professional', 'Hardened', 'Violent', 'Psycho', 'Irredeemable'][Math.min(4, Math.floor(s.profile / 20))];
      body.innerHTML = '<h2>Stats &amp; skills</h2><table>' + Object.entries(sk).map(([k, v]) => `<tr><td>${k[0].toUpperCase() + k.slice(1)}</td><td><div class="bar"><i style="width:${v}%"></i></div></td><td>${Math.floor(v)}</td></tr>`).join('') +
        `<tr><td>Dez &amp; Gina</td><td><div class="bar"><i style="width:${s.relationship}%;background:#ff4fa3"></i></div></td><td>${tiers[Math.min(3, Math.floor(s.relationship / 25))]}</td></tr>` +
        `<tr><td>Criminal profile</td><td><div class="bar"><i style="width:${s.profile}%;background:#c8201e"></i></div></td><td>${prof}</td></tr>` +
        `<tr><td>Cash / Bank / Dirty</td><td colspan=2>${fmtMoney(s.cash)} / ${fmtMoney(s.bank)} / ${fmtMoney(s.dirty)}</td></tr><tr><td>Missions</td><td colspan=2>${s.done.length}/${G.missions.list.length}</td></tr><tr><td>Golden pretzels</td><td colspan=2>${s.pretzels.length}/12</td></tr><tr><td>Cheesesteaks eaten</td><td colspan=2>${s.ate}</td></tr><tr><td>Crashes</td><td colspan=2>${s.crashes}</td></tr><tr><td>Takedowns (cops)</td><td colspan=2>${s.kills} (${s.copKills})</td></tr>${G.features.collect('stats').map(([a, b]) => `<tr><td>${a}</td><td colspan=2>${b}</td></tr>`).join('')}</table>`;
    },
    settings: () => {
      const st = G.settings;
      body.innerHTML = `<h2>Settings</h2>
        <label>Graphics quality <select id="s-q">${Object.entries(QUALITY).map(([k, q]) => `<option value="${k}" ${st.quality === k ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>
        <label>Driving assists <select id="s-a"><option value="normal">Normal</option><option value="arcade">Arcade (more grip)</option></select></label>
        <label>Chase difficulty <select id="s-c"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
        <label>Mouse sensitivity <input id="s-s" type="range" min="0.3" max="2.5" step="0.05" value="${st.sens}"></label>
        <label>Show car controls <input id="s-h" type="checkbox" ${st.hints !== false ? 'checked' : ''}></label>
        <label>Invert look <input id="s-i" type="checkbox" ${st.invertY ? 'checked' : ''}></label>
        <label>Crash slow-motion <input id="s-m" type="checkbox" ${st.slowmo ? 'checked' : ''}></label>
        <label>Master volume <input id="s-v" type="range" min="0" max="1" step="0.05" value="${st.master}"></label>
        <label>Radio <select id="s-n">${['Off', ...STATIONS.map(s => s.name)].map((n, i) => `<option value="${i}" ${i === G.audio.station ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Radio volume <input id="s-r" type="range" min="0" max="1" step="0.05" value="${st.music}"></label>
        <label>Effects volume <input id="s-f" type="range" min="0" max="1" step="0.05" value="${st.sfx}"></label>
        <label>Time of day <select id="s-t"><option value="">Keep running</option><option value="17.6">Golden hour</option><option value="12">Clear midday</option><option value="19.4">Neon dusk</option><option value="22">Night lights</option></select></label>
        <label>Weather <select id="s-w"><option value="">Dynamic</option><option value="0">Clear</option><option value="1">Rain</option></select></label>
        <p style="opacity:.6">Quality changes reload the game (your progress is saved first). Music: Holizna, Zane Little Music, Doge and Emma_MA, all public domain.</p>`;
      $('s-a').value = st.assist === 'arcade' ? 'arcade' : 'normal'; $('s-c').value = st.chase;
      const save = () => LS.set(SET_KEY, st);
      $('s-q').onchange = (e) => { st.quality = e.target.value; st.picked = true; save(); G.save(true); location.reload(); };
      $('s-a').onchange = (e) => { st.assist = e.target.value; save(); }; $('s-c').onchange = (e) => { st.chase = e.target.value; save(); };
      $('s-s').oninput = (e) => { st.sens = G.input.sens = +e.target.value; save(); }; $('s-i').onchange = (e) => { st.invertY = G.input.invertY = e.target.checked; save(); };
      $('s-h').onchange = (e) => { st.hints = e.target.checked; save(); };
      $('s-m').onchange = (e) => { st.slowmo = e.target.checked; save(); };
      for (const [id, k] of [['s-v', 'master'], ['s-r', 'music'], ['s-f', 'sfx']]) $(id).oninput = (e) => { st[k] = G.audio.vol[k] = +e.target.value; G.audio.setVolumes(); save(); };
      $('s-n').onchange = (e) => G.audio.tune(+e.target.value);
      $('s-t').onchange = (e) => { if (e.target.value) G.env.setHour(+e.target.value); };
      $('s-w').onchange = (e) => { if (e.target.value === '') { G.env.weatherTimer = 0; } else { G.env.rainTarget = +e.target.value; G.env.weatherTimer = 600; } };
    },
    controls: () => {
      const rows = [['W A S D', 'Move / drive'], ['Mouse', 'Look'], ['Shift', 'Sprint'], ['Alt', 'Walk slowly'], ['Space', 'Jump / brake hard'], ['F', 'Enter, steal or exit a vehicle'], ['Hold E', 'Shoot a basketball: let go in the green'], ['E', 'Interact, talk, shop, start missions'], ['1–5', 'Dialogue choices, or weapons: 1 fists, 2 pistol, 3 SMG'], ['Right mouse', 'Aim'], ['Left mouse', 'Punch / shoot'], ['G', 'Shove (fists out)'], ['Mouse wheel', 'Cycle weapons'], ['Tab', 'Switch between Dez and Gina'], ['H', 'Horn in a car, surrender on foot at 1 or 2 stars'], ['R', 'Reload on foot, change radio station in a car'], ['X', 'Radio on or off in a car'], ['C', 'Phone'], ['T', 'Cab to the next quest or your waypoint ($20)'], ['V', 'Camera distance'], ['J', 'Taxi fares / vigilante (in a cab or cop car)'], ['P', 'Photo mode'], ['Y', 'Retry a failed mission'], ['Esc / M', 'Pause menu and map'], ['Gamepad', 'Sticks to move and look, RT and LT to fire and aim or to drive and brake, A jump or handbrake, X interact, Y enter or exit a car, LB weapon, RB horn, L3 sprint, R3 camera, d-pad up phone, down cab, left switch lead, right radio, Start menu']];
      body.innerHTML = '<h2>Controls</h2><table>' + [...rows, ...G.features.collect('controls')].map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('') + '</table>';
    },
    save: () => {
      const d = LS.get(SAVE_KEY, null);
      body.innerHTML = `<h2>Save / load</h2><p>${d ? `Last save: ${d.s.done.length} missions done, ${fmtMoney(d.s.cash + d.s.bank)} total.` : 'No save yet.'} The game saves by itself every two minutes and when you leave. Saves are stored in this browser.</p>
        <button class="btn" id="b-save">Save now</button><button class="btn" id="b-load">Load last save</button><button class="btn" id="b-new">New game</button>
        <p style="opacity:.6;margin-top:18px">Tip: sleeping at a safehouse (H on the map) also saves.</p>`;
      $('b-save').onclick = () => { G.save(); tabs.save(); };
      $('b-load').onclick = () => { location.reload(); };
      $('b-new').onclick = (e) => { const b = e.currentTarget; if (d && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Erase save and restart?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'New game'; } }, 4000); return; } try { localStorage.removeItem(SAVE_KEY); } catch { /* */ } location.reload(); };
    },
  };
  const show = (t) => { tab = t; for (const b of pause.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === t); tabs[t](); };
  for (const b of pause.querySelectorAll('[data-tab]')) b.onclick = () => show(b.dataset.tab);
  G.openPause = (t = 'map') => { G.paused = true; $('hud').style.visibility = 'hidden'; pause.hidden = false; G.input.unlock(); G.input.keys.clear(); G.input.mouse.l = G.input.mouse.r = false; G.input.menu = true; show(t); G.ui.blocking = true; G.audio.hush(true); };
  G.closePause = () => { G.paused = false; $('hud').style.visibility = ''; pause.hidden = true; G.input.lock(); G.input.menu = false; G.ui.blocking = false; G.audio.hush(false); };
  $('resume').onclick = () => G.closePause();
  addEventListener('keydown', (e) => {
    if (!$('loader') || $('loader').classList.contains('gone')) {
      if ((e.code === 'Escape' || e.code === 'KeyM') && !G.photo) { if (G.paused) G.closePause(); else if (G.phone.open) G.phone.toggle(); else G.openPause(e.code === 'KeyM' ? 'map' : tab); }
    }
  });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G.photo) { G.togglePhoto(); G.toast('Click to look around.'); return; } // Esc releases the mouse before the page hears the key
    if (!document.pointerLockElement && !G.paused && !G.photo && G.input.wantLock && $('loader') === null) { /* user pressed Esc: browser releases lock; open pause */ G.openPause(tab); } });

  // switching tabs or minimising pauses the game and silences it
  document.addEventListener('visibilitychange', () => {
    const off = document.hidden; if (off && $('loader') === null && !G.paused) { if (G.photo) G.togglePhoto(); G.openPause(tab); }
    if (off) { G.audio.radio?.update(false, false); G.audio.ctx?.suspend?.(); } else G.audio.ctx?.resume?.();
  });

  // ---- phone ----
  const apps = [
    { n: 'Contacts', c: '#3478c2', i: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7"/>' }, { n: 'Messages', c: '#3b9c58', i: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>' }, { n: 'Bank', c: '#2a5aa8', i: '<path d="M3 9l9-5 9 5zM5 9v9M10 9v9M14 9v9M19 9v9M3 20h18"/>' },
    { n: 'Phillygram', c: '#c24b7c', i: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="4"/>' }, { n: 'Radio', c: '#c8702a', i: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>' }, { n: 'Camera', c: '#5b3a8c', i: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>' },
    { n: 'Map', c: '#7c8a5a', i: '<path d="M12 21s7-6.5 7-11a7 7 0 10-14 0c0 4.500 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>' }, { n: 'Taxi', c: '#b8921f', i: '<path d="M4 17v-5l2-5h12l2 5v5zM4 12h16M9 7V4h6v3M7 17v2M17 17v2"/>' }, { n: 'Settings', c: '#555', i: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>' },
  ];
  const own = G.features.collect('apps'); apps.push(...own); // apps that came with a feature
  G.phone = {
    open: false, app: null, sel: 0, items: [],
    toggle() { this.open = G.input.phone = !this.open; $('phone').hidden = !this.open; this.app = null; this.sel = 0; this.render(); G.audio.ui(); },
    render() {
      const s = $('phone-screen'); const st = G.state;
      if (!this.app) { s.innerHTML = `<div class="ph-title">${G.env.timeString}</div><div class="ph-grid">${apps.map((a, i) => `<div class="ph-app ${i === this.sel ? 'sel' : ''}"><i style="background:${a.c}"><svg viewBox="0 0 24 24">${a.i}</svg></i>${a.n}</div>`).join('')}</div><div class="ph-hint">Arrows and Enter to open, C to close</div>`; return; }
      let items = [];
      if (this.app === 'Contacts') items = [['Pops', 'Ask about work'], ['Gina', G.player.ginaUnlocked ? 'Ask to tag along' : 'Not in your phone yet'], ['Taxi', 'Ride to your quest or waypoint ($20)'], ['Mechanic', 'Deliver your last car here ($100)']];
      if (this.app === 'Messages') items = G.missions.available().map(m => [m.giver, m.brief]).concat([['Pops', 'Wit\' wiz is the only correct order. Don\'t argue.']]);
      if (this.app === 'Messages' && st.looting?.tip) items.unshift(['Pops', POPS_TIP]);
      if (this.app === 'Bank') items = [['Cash', fmtMoney(st.cash)], ['Bank', fmtMoney(st.bank)], ['Dirty money', fmtMoney(st.dirty) + (st.dirty ? ' (launder at Pops\' garage)' : '')]];
      if (this.app === 'Phillygram') items = (st.feed.length ? st.feed : [{ user: '@visitphilly_ish', text: 'Golden hour on Broad Street hits different.', t: '' }]).slice(0, 8).map(f => [f.user, f.text]);
      if (this.app === 'Radio') items = [['Now playing', G.audio.station ? `${G.audio.stationName()}<br>${G.audio.songName()}` : 'Nothing'], ['Next station', ''], ['Radio', G.audio.station ? 'On' : 'Off'], ['Headphones', G.audio.headphones ? 'On (on foot)' : 'Off']];
      if (this.app === 'Taxi') items = [['Fast travel', G.state.waypoint ? 'Take a cab to your waypoint ($20)' : 'Take a cab to your next quest ($20)']];
      if (this.app === 'Settings') items = [['Open settings', '']];
      if (this.app === 'Map') items = [['Open map', '']];
      if (this.app === 'Camera') items = [['Photo mode', 'Frame a shot with the reel sticker']];
      const mine = own.find((a) => a.n === this.app); if (mine) { items = mine.items(); this.sel = Math.min(this.sel, Math.max(0, items.length - 1)); }
      this.items = items;
      s.innerHTML = `<div class="ph-title">${this.app}</div><div class="ph-list">${items.map((it, i) => `<div class="ph-item ${i === this.sel ? 'sel' : ''}"><b>${it[0]}</b><br>${it[1]}</div>`).join('')}</div><div class="ph-hint">Enter to use, Backspace to go back</div>`;
    },
    key(code) {
      const n = this.app ? this.items.length : apps.length; const cols = this.app ? 1 : 3;
      if (code === 'ArrowDown') this.sel = (this.sel + cols) % n; else if (code === 'ArrowUp') this.sel = (this.sel - cols + n) % n;
      else if (code === 'ArrowRight' && !this.app) this.sel = (this.sel + 1) % n; else if (code === 'ArrowLeft' && !this.app) this.sel = (this.sel - 1 + n) % n;
      else if (code === 'Backspace') { if (this.app) { this.app = null; this.sel = 0; } else this.toggle(); }
      else if (code === 'Enter') { if (!this.app) { this.app = apps[this.sel].n; this.sel = 0; } else this.use(); }
      this.render(); G.audio.ui();
    },
    use() {
      const it = this.items[this.sel]?.[0], st = G.state, P = G.player;
      if (this.app === 'Contacts') {
        if (it === 'Pops') { const m = G.missions.available()[0]; G.hud.subtitle(`<b>Pops:</b> ${m ? `Got something for you: "${m.title}". Look for ${m.giver} on your map.` : 'Lay low, kid. I\'ll call you.'}`, 4); }
        if (it === 'Gina' && P.ginaUnlocked) { P.following = !P.following; G.hud.subtitle(`<b>Gina:</b> ${P.following ? 'On my way. Don\'t leave without me.' : 'I\'ll catch up later.'}`, 3); if (P.following && !P.vehicle) P.bring(P.leads[P.other()].ped); st.relationship = Math.min(100, st.relationship + 2); }
        if (it === 'Taxi') this.taxi();
        if (it === 'Mechanic') { const v = G.vehicles.find(v => v.id === P.lastCarId); const at = v && !G.inside && carSpot(G, v, P.pos); if (!v || v === P.vehicle) G.toast('No car to deliver.'); else if (v.dead || v.sunk) G.toast('<b>Mechanic:</b> That one\'s scrap. Find yourself another.'); else if (G.inside) G.toast('Step outside first. The mechanic needs a street.'); else if (!at) G.toast('No room for a car here. Try a street.'); else if (st.cash < 100) G.toast('Not enough cash.'); else { st.cash -= 100; v.place(at.x, at.z, at.h); v.fireT = 0; v.health = Math.max(v.health, v.maxHealth * 0.5); G.toast(`Your ${v.T.bike ? 'bike' : 'car'} is parked next to you.`); } }
      }
      if (this.app === 'Radio') { if (it === 'Next station') G.audio.nextStation(1); if (it === 'Radio') G.audio.toggleRadio(); if (it === 'Headphones') G.audio.headphones = !G.audio.headphones; }
      own.find((a) => a.n === this.app)?.use?.(this.sel); if (!this.open) return;
      if (this.app === 'Taxi') this.taxi();
      if (this.app === 'Settings') { this.toggle(); G.openPause('settings'); return; }
      if (this.app === 'Map') { this.toggle(); G.openPause('map'); return; }
      if (this.app === 'Camera') { this.toggle(); G.togglePhoto(); return; }
      this.render();
    },
    taxi() { this.toggle(); G.cab(); },
  };
  addEventListener('keydown', (e) => { if (G.phone.open && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace'].includes(e.code)) { e.preventDefault(); G.phone.key(e.code); } });

  // ---- photo mode ----
  G.togglePhoto = () => {
    if (!G.photo && (G.paused || G.player.dead || G._fade)) return; if (G.phone.open) G.phone.toggle();
    G.photo = !G.photo; $('photo-ui').hidden = !G.photo; $('hud').style.visibility = G.photo ? 'hidden' : '';
    if (G.photo) { G.photoCam = { x: G.camera.position.x, y: G.camera.position.y, z: G.camera.position.z, yaw: G.camRig.yaw, pitch: -G.camRig.pitch * 0.5 }; }
    else { $('game').style.filter = ''; $('photo-ui').classList.remove('clean'); G.rend.grade.uniforms.get('uWarm').value = 1; G.rend.setResScale(G.rend.resScale); }
  };
  G.photoFilter = (n) => {
    const r = G.rend; r.grade.uniforms.get('uWarm').value = n === 4 ? 2.2 : 1;
    G.renderer.setPixelRatio(n === 2 ? 0.4 : Math.min(devicePixelRatio, r.q.pr)); r.setSize();
    $('game').style.filter = n === 3 ? 'grayscale(1) contrast(1.15)' : '';
    G.toast(['', 'Filter: Natural', 'Filter: PS2 Retro', 'Filter: Noir', 'Filter: Golden Postcard'][n], 1.5);
  };
}

// Keep the frame rate smooth. Two slow seconds: draw at a lower resolution, one step at a time, and win it back after 12
// good ones. If that doesn't help, the processor is what's behind, so give back the sharpness and cut the work instead.
function tuneResolution(G) {
  const r = G.rend, floor = r.q.floor || 0.6, slow = G.quality.name === 'Chromebook' ? 38 : 48, t = G._res ||= { slow: 0, good: 0, cap: 1, base: 0, cpu: 0 };
  if (G.fps < slow) { t.slow++; t.good = 0; } else if (G.fps > 57) { t.good++; t.slow = 0; } else { t.slow = 0; t.good = 0; }
  if (t.slow >= 2) {
    if (t.base && r.resScale < 0.9 && G.fps < t.base * 1.05) t.cpu++; else t.cpu = 0;
    if (t.cpu >= 2 && (G._eased || 0) < 3) { t.cpu = 0; t.base = 0; t.slow = -4; r.setResScale(Math.min(1, r.resScale + 0.24)); if (G.fps < 32 && G.time > 25) easeOff(G); }
    else if (r.resScale > floor + 0.02) { t.cap = r.resScale; t.base = G.fps; r.setResScale(Math.max(floor, r.resScale - 0.12)); t.slow = 0; }
    else if (t.slow >= 5 && G.fps < 32 && G.time > 25) { t.slow = -4; easeOff(G); }
  } else if (t.good >= 12 && r.resScale < t.cap - 0.13) { r.setResScale(r.resScale + 0.12); t.good = 0; }
}
// (The first seconds of a session are always slow, so they never count.) Still under about 30 frames a second: drop the extras one by one, and start the next session a quality step lower
export function easeOff(G) {
  const n = G._eased = (G._eased || 0) + 1, r = G.rend; if (n > 3) return;
  if (n === 1) { if (r.aoPass) r.aoPass.enabled = false; if (G.refl) G.refl.enabled = false; G.city.pool.forEach((L, i) => { if (i > 1) { L.visible = false; } }); }
  else if (n === 2) { G.peds.max = Math.round(G.peds.max * 0.6); G.traffic.max = Math.round(G.traffic.max * 0.6); }
  else if (!G.settings.picked) { const down = { high: 'medium', medium: 'low', low: 'lite' }[G.settings.quality]; if (down) { LS.set(SET_KEY, { ...G.settings, quality: down, eased: true }); G.toast('This computer is struggling, so the next start will use lighter graphics.', 5); } }
}

// ---------------- main loop ----------------
function loop(G) {
  let last = performance.now(), fpsAcc = 0, fpsN = 0;
  const P = G.player, input = G.input;
  // one system failing must not freeze the game: note it once, keep the picture and the controls alive, carry on next frame
  const seen = new Set();
  const frame = (now) => {
    requestAnimationFrame(frame);
    try { step(now); } catch (e) {
      const k = String(e?.message); if (!seen.has(k)) { seen.add(k); console.error(e); }
      try { if (!G.__noRender && !G.lost) { G.camRig.update(0.016, input, P, G.fx); G.rend.render(0.016); } } catch { /* the next frame tries again */ } input.endFrame();
    }
  };
  const step = (now) => {
    G.frameN = (G.frameN || 0) + 1;
    // rAF timestamps can be older than performance.now() after a long task (shader compile), so clamp at 0: a negative
    // first step used to run every system backwards for a few seconds (and lit City Hall with the explosion light)
    const wall = Math.max(0, (now - last) / 1000);
    const real = G.__dt || Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; // __dt: fixed step for automated tests
    if (wall < 1) { fpsAcc += wall; fpsN++; } // longer gaps are tab switches, not slow frames
    if (fpsAcc > 1) { G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (!G.__dt && !G.photo && !G.paused) tuneResolution(G); }
    input.poll(real, !!P.vehicle); if (G.paused || G.lost) { input.endFrame(); return; }
    // global keys
    if (input.hit('KeyC') && !G.photo) G.phone.toggle();
    if (input.hit('KeyP')) G.togglePhoto();
    if (input.hit('KeyT') && !G.phone.open && !P.dead) G.cab();
    if (G._fade) { const F = G._fade; F.t -= real; if (F.t <= 0 && F.fn) { const fn = F.fn; F.fn = null; fn(); F.t = 0.12; } else if (F.t <= 0) { G._fade = null; $('fade').classList.remove('on'); } }
    if (G.photo) { photoUpdate(G, real); input.endFrame(); return; }
    if (input.hit('Tab') && !G.inside && !P.dead) P.switchLead();
    if (input.hit('KeyR') && (P.vehicle && !P.vehicle.T.pedal || G.audio.headphones)) G.audio.nextStation(1);
    if (input.hit('KeyX') && P.vehicle && !P.vehicle.T.pedal) G.audio.toggleRadio();
    if (input.hit('KeyH') && !P.vehicle && G.police.stars) G.police.surrender();
    // slow motion
    if (G.slowT > 0) { G.slowT -= real; if (G.slowT <= 0) G.timeScale = 1; }
    const dt = real * G.timeScale; G.time += dt;
    U.uRain.value = G.env.rain;
    P.update(dt);
    if (!P.dead && P.health < 60 && G.time - (P.hurtAt ?? -9) > 5) P.health = Math.min(60, P.health + dt * 7); // catch your breath once you're out of a fight
    if (!G.inside) { stepVehicles(G, dt); G.traffic.update(dt, G.time); }
    rebuildHashes(G);
    G.peds.update(dt);
    G.police.update(dt, G.time);
    G.missions.update(dt);
    if (!P.dead) G.interact.update(dt, G.time);
    G.features.call('update', dt);
    G.court.update(dt); G.skids.flush();
    for (const v of G.vehicles) { if (Math.abs(v.x - P.pos.x) < 400 && Math.abs(v.z - P.pos.z) < 400) { v.group.visible = true; v.sync(dt, G.time); v.lod?.(hyp(v.x - G.camera.position.x, v.z - G.camera.position.z)); } else v.group.visible = false; }
    // GPS
    const gps = G.gps; gps.t -= real;
    const tgt = G.guide(), wp0 = G.wpos();
    if (tgt && (gps.t <= 0 || gps.key !== tgt.title + tgt.c)) {
      gps.t = 1; gps.key = tgt.title + tgt.c; const r = tgt.z > 2000 ? [] : route(G.graph, wp0.x, wp0.z, tgt.x, tgt.z), dd = (a, b) => hyp(a.x - b.x, a.z - b.z);
      if (r.length > 1 && dd(wp0, r[1]) < dd(r[0], r[1]) + 6) r.shift(); // don't send you back to a corner you already passed
      if (r.length > 1 && dd(r[r.length - 2], tgt) < dd(r[r.length - 2], r[r.length - 1])) r.pop();
      gps.path = dd(wp0, tgt) < 45 ? [tgt] : [...r, tgt]; if (G.state.waypoint && !G.missions.marker && hyp(P.pos.x - tgt.x, P.pos.z - tgt.z) < 15) { G.state.waypoint = null; gps.path = []; G.toast('Waypoint reached.'); }
    }
    if (!tgt) gps.path = [];
    // world
    const pp = P.pos;
    G.env.indoor = !!G.inside; G.env.update(dt, pp); G.city.update(dt, pp, G.env.night, G.time);
    G.rend.grade.uniforms.get('uNight').value = G.env.night;
    const threats = [{ x: pp.x, z: pp.z, r: P.vehicle ? 9 : P.sprinting ? 5 : 2.2 }];
    if (!G.inside) G.city.props.update(dt, pp, G);
    G.fx.update(dt, pp, threats);
    for (const s of G.city.steamAt || []) if (Math.random() < dt * 6 && Math.abs(s.x - pp.x) < 80) G.fx.steam(s.x, s.y, s.z);
    G.markers.update(G.time);
    G.camRig.update(real, input, P, G.fx, { groundY: heightAt(G.camRig.pos.x, G.camRig.pos.z), indoor: !!G.inside });
    G.audio.update(dt);
    G.hud.update(real);
    if (!G.__noRender) { G.preRender(real); G.rend.render(real); }
    input.endFrame();
  };
  requestAnimationFrame(frame);
}

function photoUpdate(G, dt) {
  const c = G.photoCam, inp = G.input;
  c.yaw -= inp.mouse.dx * 0.0025; c.pitch = clamp(c.pitch - inp.mouse.dy * 0.0025, -1.4, 1.4);
  const f = { x: -Math.sin(c.yaw) * Math.cos(c.pitch), y: Math.sin(c.pitch), z: -Math.cos(c.yaw) * Math.cos(c.pitch) };
  const a = inp.axes(), sp = inp.down('ShiftLeft') ? 20 : 6;
  c.x += (f.x * a.y + Math.cos(c.yaw) * a.x * -1 * -1) * sp * dt; c.z += (f.z * a.y - Math.sin(c.yaw) * a.x) * sp * dt; c.y += f.y * a.y * sp * dt;
  // stay near the scene: the city is only drawn in full around you, and never dip under the ground
  { const p = G.player.pos, dx = c.x - p.x, dz = c.z - p.z, d = hyp(dx, dz); if (d > 80) { c.x = p.x + dx / d * 80; c.z = p.z + dz / d * 80; } c.y = clamp(c.y, G.inside ? 0.3 : Math.max(0, heightAt(c.x, c.z)) + 0.35, G.inside ? 4 : 70); }
  G.camera.position.set(c.x, c.y, c.z); G.camera.lookAt(c.x + f.x, c.y + f.y, c.z + f.z);
  for (const n of [1, 2, 3, 4]) if (inp.hit('Digit' + n)) G.photoFilter(n);
  if (inp.hit('KeyF')) $('photo-ui').classList.toggle('clean');
  if (inp.hit('Escape')) G.togglePhoto();
  G.preRender(dt); G.rend.render(dt);
}

// the browser can take the graphics card away (sleep, driver update, too many tabs): save, say so, and come back by reloading
function watchGraphics(G) {
  const c = $('game'), f = $('fatal');
  c.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); G.lost = true; try { if (!G.player.dead && !G.inside) G.save(true); } catch { /* keep the older save */ }
    f.hidden = false; f.textContent = 'Your browser stopped the graphics. Reloading in a moment. Your progress is saved.'; setTimeout(() => location.reload(), 4000);
  });
}
function hasWebGL2() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } }

if (!hasWebGL2()) { const f = $('fatal'); f.hidden = false; f.textContent = 'This browser can\'t draw 3D graphics (WebGL 2). Turn on hardware acceleration in its settings, or try a current version of Chrome, Edge, Firefox or Safari.'; $('load-status').textContent = 'PTA can\'t run in this browser.'; }
else boot().catch((e) => { console.error(e); const f = $('fatal'); f.hidden = false; f.textContent = 'The game could not start: ' + e.message + ' Try reloading the page.'; });
