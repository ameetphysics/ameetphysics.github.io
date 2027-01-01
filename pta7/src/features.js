// Features: self-contained additions to the game (trains, street jobs, looting and so on), one file each.
// A feature is an object with any of the methods below. The game calls them; one that throws is reported once and skipped.
//
//   update(dt)      every frame while the game runs (check G.player.dead and G.inside yourself)
//   onFoot()        [[label, fn, { always, first }], ...] choices offered with E, 2, 3... while walking.
//                   always: also offered during missions and inside buildings. first: wins over doors and shops.
//   inCar(v)        the same, for the vehicle being driven
//   talk(ped)       [[label, fn], ...] extra lines when talking to someone
//   room(room)      a building interior is being built: add furniture, people and spots (see Room in interiors.js)
//   icons()         map markers: [{ x, z, c, t, label, small, big }]
//   brief()         [[title, text], ...] rows under "Side activities" in the pause menu
//   stats()         [[name, value], ...] rows under "Stats & skills"
//   controls()      [[keys, what], ...] rows in the controls list
//   drawMap(ctx, toX, toZ, scale, big)  paint areas on the minimap and the pause map, under the icons (scale: pixels per metre; big: the pause map)
//   apps()          phone apps: [{ n, c, i, items: () => [[title, text], ...], use: (index) => {} }]
//
// Anything kept in G.state is saved and loaded by itself, so store plain data there: (G.state.trains ??= {}).
// An activity that owns the screen (a race, a card game) goes through G.interact.begin({ kind, update(dt, time), end() }).
// A business behind a street door: G.interiors.claim(id, name, x, z, build) in interiors.js.
// Events: G.events.on('pedDeath' | 'pedHurt' | 'lifeEnd' | 'missionPassed' | 'jobDone' | 'enterVehicle' | 'exitVehicle' | 'punched' | 'cash', fn).
const made = [], seen = new Set();
const feature = (id, make) => made.push([id, make]);

export class Features {
  constructor(G) {
    this.all = [];
    for (const [id, make] of made) { try { this.all.push(this[id] = make(G)); } catch (e) { console.error('feature ' + id, e); } }
  }
  call(name, ...a) { for (const f of this.all) if (f[name]) try { f[name](...a); } catch (e) { this.oops(name, e); } }
  collect(name, ...a) { const out = []; for (const f of this.all) if (f[name]) try { const r = f[name](...a); if (r) out.push(...r); } catch (e) { this.oops(name, e); } return out; }
  oops(name, e) { const k = name + e?.message; if (!seen.has(k)) { seen.add(k); console.error(e); } }
}

// Each feature has its own place below, so they can be added in any order.
// --- trains
import { Trains } from './trains.js';
feature('trains', (G) => new Trains(G));

// --- street jobs
import { Jobs } from './jobs.js';
feature('jobs', (G) => new Jobs(G));

// --- looting
import { Looting } from './looting.js';
feature('looting', (G) => new Looting(G));

// --- bikes
import { Bikes } from './bikes.js';
feature('bikes', (G) => new Bikes(G));

// --- boats and swimming
import { Water } from './water.js';
feature('water', (G) => new Water(G));

// --- stealth and cover
import { Stealth } from './stealth.js';
feature('stealth', (G) => new Stealth(G));

// --- gangs
import { Gangs } from './gangs.js';
feature('gangs', (G) => new Gangs(G));

// --- street races
import { Races } from './races.js';
feature('races', (G) => new Races(G));

// --- arsenal
import { Arsenal } from './arsenal.js';
feature('arsenal', (G) => new Arsenal(G));

// --- robberies
import { Robberies } from './robberies.js';
feature('robberies', (G) => new Robberies(G));

// --- property
import { Property } from './property.js';
feature('property', (G) => new Property(G));

// --- car shop
import { CarShop } from './carshop.js';
feature('carshop', (G) => new CarShop(G));

// --- emergency services
import { Emergency } from './emergency.js';
feature('emergency', (G) => new Emergency(G));

// --- street events
import { Events } from './events.js';
feature('events', (G) => new Events(G));

// --- story
import { Story } from './story.js';
feature('story', (G) => new Story(G));

// --- games
import { Games } from './games.js';
feature('games', (G) => new Games(G));

// --- looks
import { Looks } from './looks.js';
feature('looks', (G) => new Looks(G));

// --- gym
import { Gym } from './gym.js';
feature('gym', (G) => new Gym(G));

// --- cheats
import { Cheats } from './cheats.js';
feature('cheats', (G) => new Cheats(G));

// --- pockets
import { Pockets } from './pockets.js';
feature('pockets', (G) => new Pockets(G));

// --- awards
import { Awards } from './awards.js';
feature('awards', (G) => new Awards(G));

void feature;
