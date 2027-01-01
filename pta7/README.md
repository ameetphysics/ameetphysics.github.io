# PTA

A browser-based open-world crime game set in a stylized Philadelphia, built from its own design document.

## Play
Serve this folder over **https or localhost** (`npm start`, or `npx serve .`) and open `index.html`.
Libraries load from the jsDelivr CDN, so you need an internet connection the first time.
Opening `index.html` straight from disk (`file://`) won't work, because browsers block ES modules there.

## Controls
- WASD to move or drive, mouse to look, Shift to sprint, Alt to walk, Space to jump or brake hard, R to reload on foot
- F to get into any car nearby (a prompt says whether you will get in, carjack the driver or break in and hotwire it), F again to get out, E to interact
- Basketball: hold E to wind up, let go in the green, X to leave
- Left click to punch or shoot, right click to aim, 1–8 to pick a weapon, hold Q for the weapon wheel
- Tab to switch between Dez and Gina (after the Liberty mission), R to change the radio station, X to turn it on or off, C for the phone
- In a car, a small list of keys sits above the speedometer (turn it off with "Show car controls" in Settings)
- M or Esc for the map and pause menu, P for photo mode, H to surrender
- Z crouches, B takes cover, E from behind takes someone down quietly
- I opens your pockets (food, first aid, spare vests), ` opens the cheat code line
- J in a taxi, ambulance, fire truck or police car starts its job; H toggles a siren
- F gets on a motorcycle, bicycle or boat; E climbs out of the water at ladders and docks
- **E** at a door goes inside, and **E** at the exit goes out. **T** takes a $20 cab to the next quest or your waypoint.

## What there is to do
- **Story**: the heist, then chapter 4 (`src/story.js`): somebody taped it. Six missions by subway, motorcycle and boat, with three endings that stick.
- **Subway** (`src/trains.js`): ride the Broad Street and Market-Frankford lines between 14 stations, with fares and a free transfer at City Hall.
- **Street jobs** (`src/jobs.js`): about one person in five on the sidewalk needs a hand, and six regulars each have a chain of three jobs.
- **Street events** (`src/events.js`): a plain dot on the map is something happening nearby. Help, ignore it or make it worse; some people remember.
- **Looting** (`src/looting.js`): search bodies with E, pick pockets with 2 from behind, sell it all at Passyunk Pawn. Guns, vests and kits are stashed around town.
- **Weapons** (`src/arsenal.js`): bats, knives, a shotgun, rifles with a scope, grenades and molotovs, sold at Liberty Arms.
- **Robberies** (`src/robberies.js`): hold up clerks, crack safes, wear a ski mask, and get out before the police box you in.
- **Stealth and cover** (`src/stealth.js`): cover stops bullets, guards see and hear, and bodies get found.
- **Territory** (`src/gangs.js`): three crews hold twelve corners. Take them, collect from them, defend them, and bring up to two people along (Crew app).
- **Street races** (`src/races.js`): five meets marked X, six courses, $100 to $2,500 to enter, and a race for the car after eight wins.
- **Motorcycles and bicycles** (`src/bikes.js`, `src/bikebody.js`): three motorcycles in traffic and at curbs, and share bicycles at five docks.
- **Swimming and boats** (`src/water.js`, `src/boat.js`, `src/river.js`): kayaks at Boathouse Row, motorboats at docks marked B, and the River run from Penn's Landing.
- **Property** (`src/property.js`): four homes that keep your cars, and six businesses that earn by the day (Property app).
- **Car upgrades** (`src/carshop.js`): paint, wheels, trim and performance parts at Fishtown Body & Paint and Pops' garage.
- **Emergency services** (`src/emergency.js`): ambulances and fire trucks answer calls. Take one, or a police car, and press J to work.
- **Mulvaney's** (`src/games.js`, `src/pool.js`), 6th and Christian: darts, eight-ball, blackjack and drinks, with street dice outside after 8 pm.
- **Barber and wardrobe** (`src/looks.js`, `src/wardrobe.js`): cuts, colors, beards, outfits, hats and glasses. Changing unseen shakes the police once per chase.
- **Gym** (`src/gym.js`): Icehouse Boxing on Girard Ave, with separate skills for Dez and Gina.
- **Pockets** (`src/pockets.js`): carry food, first aid kits and spare vests, and use them on foot, in cover or driving.
- **Cheat codes** (`src/cheats.js`): type a Philly word, or dial it on the phone's Keypad app, which keeps clues and the codes you've found. Cheating pauses awards.
- **Progress** (`src/awards.js`): completion percentage and 43 awards in the pause menu.

## Tech
- Rendering: Three.js r187 with postprocessing (high-threshold emissive bloom, ACES filmic tone mapping at lowered exposure, custom color grade, vignette, SMAA) and N8AO ambient occlusion.
- Shading layer (`src/shading.js`): procedural FBM grime and roughness breakup on every surface, Fresnel rim light on characters and cars, subsurface-style wrap lighting on skin and light through leaves, planar river reflections (three's Reflector, medium/high quality, only near the rivers, auto-off if the frame rate drops), animated caustics in the fountain pools, and exponential haze plus height-based ground mist (thicker at dawn, at night and in rain).
- Lighting: image-based lighting from four real HDR panoramas (dawn, day, golden hour, night) prefiltered with PMREM and rotated to match the game's sun (one is loaded for the current hour, the next shortly before it is needed), plus a dynamic sky, sun shadows and pooled street-lamp lights at night.
- Surfaces: PBR texture atlases in `assets/tex` (photo brick, limestone, stucco, asphalt, concrete, herringbone brick pavers, granite, cobble, grass, water normals). Building walls use them in world meters with normal maps, procedural windows (frames, sills, lintels, shutters, blinds) and interior-mapped rooms behind the glass that light up at night. Landmarks use triplanar stone and slate.
- Characters: 32 people from the Microsoft Rocketbox avatar library (MIT license), converted by `tools/cast` and stored as base64 `.json` in `assets/models`, sharing one motion-captured clip set per body type (`people_m`, `people_f`).
- UI: Saira Condensed everywhere, embedded in `fonts.css`.
- Movement: strides are driven by the ground actually covered, with momentum, lean, jump and landing poses, and footsteps in time with the feet.
- Basketball (`src/hoops.js`): ball physics against rim, glass and floor, a spring-simulated net, a rebounder who passes back, two locals on the other hoop, and a crowd that reacts to each shot.
- Quest guidance (`src/markers.js`): light beam, bouncing arrow, arrows along the route, blinking map markers and a pointer that turns toward the goal. With no quest running it points to the next one.
- Buildings (`src/interiors.js`): every street door the facades draw can be entered (E). Rooms are built when you walk in and removed when you leave.
- Driving: planted handling. Cars grip and turn at any speed; the handbrake only brakes. Spring suspension (`src/vehicles.js`).
- Solid street furniture (`src/furniture.js`, `src/props.js`, `src/solids.js`): light poles, traffic lights, hydrants, bins, benches and signs stop you on foot and at low speed. A fast car knocks them over with real toppling; they are put back once you are 150 m away.
- Police (`src/police.js`): patrols and traffic stops, arrests, cover, flanking, roadblocks from 3 stars, SWAT from 4, a helicopter with a searchlight.
- Street life (`src/peds.js`): conversations, benches, bus stops and crowds. Sound (`src/audio.js`) uses recordings (`assets/audio/sfx.json`), panned to where they happen, and echoes off the buildings.
- Knockdowns: thrown in the direction of the hit, land on back or chest, then get up (`src/peds.js`).
- Radio (`src/radio.js`): five stations of real, public domain recordings (credits in `assets/audio/CREDITS.md`). R changes the station, X turns the radio on or off. One song loads at a time, only while someone can hear it.
- Vehicles (`src/carbody.js`): ten lofted bodies with wheel arches, see-through glass, interiors, seated drivers, a hinged driver door and a steering wheel that turns. Far cars drop their small parts and shadows.
- Wet and wood surfaces: dry-day puddles, wood planks (docks, benches, water towers), waterline caustics on quay walls, translucent paper lanterns over Race St in Chinatown.
- Performance: city geometry is split into 320 m cells and only cells in view are drawn, off-screen people are not posed or drawn, distant people animate every second or third frame, parked cars at rest are skipped, and the render resolution drops (to 60% at the lowest) when the game stays under 48 fps, then recovers.
- Added features (`src/features.js`): trains, street jobs, looting and similar additions each live in their own file and plug into the walking, driving, talking, map, phone and pause menus through one small interface, described at the top of that file.
- Test runner: `tools/play.mjs` drives the game headless (`FAST=1` runs the simulation as fast as it can).

## Chromebooks and other weak computers

`src/lite.js` picks the graphics quality for the computer the first time (graphics card name, cores, memory) unless the player has chosen one in Settings. Most Chromebooks, old laptops and computers without a working graphics card get the "Chromebook" preset: cheaper surfaces, half-size pictures, no bloom or ambient occlusion, a shorter shadow range, fewer people and cars. If the game still runs slowly, `tuneResolution` and `easeOff` in `src/main.js` lower the resolution, then the extras, then the crowd, and start the next session one step lower.
