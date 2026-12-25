// The recorder. It runs in a worker because Chrome slows a hidden page's timers
// to as little as once a minute, but not a worker's. The clock and the camera
// frames both live here, so switching tabs changes nothing.

const MAX_FRAMES = 600;      // then every other frame is dropped and the gap doubles
const FIRST_GAP = 500;       // ms between frames at the start
const SLEEP_GAP = 90000;     // a longer silence than this means the computer slept
const HEARTBEAT = 5000;      // how often the session is saved, for crash recovery

let db, s, running = false, last = 0, lastSave = 0, nextShot = 0, gap = FIRST_GAP;
let hidden = false, busy = false, reader = null, canvas, keys = [], goalSent = false;
let phase = 'focus', phaseMs = 0, round = 1;

const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (name, mode = 'readwrite') => db.transaction(name, mode).objectStore(name);
const save = () => { lastSave = Date.now(); s.frames = keys.length; return done(store('sessions').put(s)); };
const state = () => postMessage({
  type: 'tick', ms: s.ms, awayMs: s.awayMs, switches: s.switches, frames: keys.length,
  running, phase, phaseMs, round, gap,
});

function tick() {
  const now = Date.now(), d = Math.max(0, now - last);
  last = now;
  if (!s || !running) return;
  if (d > SLEEP_GAP) {
    s.sleepMs += d;
    postMessage({ type: 'slept', ms: d });
  } else {
    if (s.mode === 'pomodoro') pomodoro(d);
    if (phase === 'focus') {
      s.ms += d;
      if (hidden) s.awayMs += d;
    }
    if (s.mode === 'timer' && !goalSent && s.ms >= s.goalMs) { goalSent = true; postMessage({ type: 'goal' }); }
  }
  s.end = now;
  if (now - lastSave > HEARTBEAT) save().catch(fail);
  state();
}

function pomodoro(d) {
  phaseMs += d;
  const target = phase === 'focus' ? s.focusMs : s.breakMs;
  if (phaseMs < target) return;
  phaseMs = 0;
  if (phase === 'break') round++;
  phase = phase === 'focus' ? 'break' : 'focus';
  postMessage({ type: 'phase', phase, round });
}

const wanted = () => running && phase === 'focus' && !busy && Date.now() >= nextShot;

async function shoot(img, w, h) {
  busy = true;
  nextShot = Date.now() + gap;
  try {
    const k = Math.min(1, 1280 / Math.max(w, h));
    const W = Math.round(w * k), H = Math.round(h * k);
    if (!canvas || canvas.width !== W || canvas.height !== H) canvas = new OffscreenCanvas(W, H);
    canvas.getContext('2d').drawImage(img, 0, 0, W, H);
    img.close();
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: .78 });
    if (!s) return;
    const key = await done(store('frames').add({ sid: s.id, t: s.ms, hidden, blob }));
    keys.push(key);
    postMessage({ type: 'frame', blob, hidden });
    if (keys.length >= MAX_FRAMES) await thin();
  } catch (e) { fail(e); } finally { busy = false; }
}

async function thin() {
  const os = store('frames');
  keys = keys.filter((k, i) => { if (i % 2) os.delete(k); return !(i % 2); });
  gap *= 2;
}

async function pump(stream) {
  const mine = reader = stream.getReader();
  try {
    while (reader === mine) {
      const { value, done: end } = await mine.read();
      if (end) break;
      if (reader === mine && wanted()) shoot(value, value.displayWidth, value.displayHeight);
      else value.close();
    }
  } catch (e) { /* the camera was unplugged or turned off; the page hears about that itself */ }
}

function fail(e) {
  postMessage({ type: 'error', full: e?.name === 'QuotaExceededError', message: String(e?.message || e) });
}

async function open() {
  if (db) return;
  const r = indexedDB.open('webatent', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('sessions', { keyPath: 'id' });
    r.result.createObjectStore('frames', { autoIncrement: true }).createIndex('sid', 'sid');
  };
  db = await done(r);
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'start') {
      await open();
      s = { ms: 0, awayMs: 0, sleepMs: 0, switches: 0, frames: 0, done: false, ...m.session };
      keys = []; gap = FIRST_GAP; nextShot = 0; goalSent = false;
      phase = 'focus'; phaseMs = 0; round = 1; hidden = m.hidden;
      last = Date.now(); running = true;
      await save();
      state();
    }
    if (m.type === 'camera') pump(m.stream);
    if (m.type === 'bitmap') { if (s && wanted()) shoot(m.img, m.img.width, m.img.height); else m.img.close(); }
    if (m.type === 'pause' && s) { tick(); running = false; await save(); state(); }
    if (m.type === 'resume' && s) { last = Date.now(); running = true; state(); }
    if (m.type === 'visibility') {
      if (s && running) { tick(); if (m.hidden && !hidden) s.switches++; }
      hidden = m.hidden;
    }
    if (m.type === 'edit' && s) Object.assign(s, m.fields);
    if (m.type === 'finish' && s) {
      tick();
      running = false;
      const r = reader; reader = null; r?.cancel().catch(() => {});
      while (busy) await new Promise(ok => setTimeout(ok, 20));
      s.done = true;
      await save();
      const out = s; s = null;
      postMessage({ type: 'finished', session: out });
    }
  } catch (e) { fail(e); }
};

setInterval(() => {
  tick();
  if (s && wanted()) postMessage({ type: 'grab' }); // used only by browsers that can't hand us the camera
}, 250);
