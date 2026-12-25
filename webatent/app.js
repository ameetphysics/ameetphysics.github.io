{
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const pad = n => String(n).padStart(2, '0');
const clock = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`; };
const nice = ms => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60); return h ? `${h}h ${pad(m % 60)}m` : m || !ms ? `${m}m` : `${Math.floor(ms / 1000)}s`; };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const midnight = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };
const weekStart = t => addDays(midnight(t), -((new Date(t).getDay() + 6) % 7));

// ---- remembered choices ----
const prefs = { tags: ['Study', 'Homework', 'Reading', 'Project'], tag: 'Study', mode: 'stopwatch', goal: 60, focus: 25, rest: 5, usecam: true, len: '10', shape: 'wide', sticker: 'big' };
try { Object.assign(prefs, JSON.parse(localStorage.webatent || '{}')); } catch {}
const keep = () => { try { localStorage.webatent = JSON.stringify(prefs); } catch {} };

// ---- storage on this computer ----
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const dbReady = (() => {
  const r = indexedDB.open('webatent', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('sessions', { keyPath: 'id' });
    r.result.createObjectStore('frames', { autoIncrement: true }).createIndex('sid', 'sid');
  };
  return done(r);
})();
const store = async (name, mode = 'readonly') => (await dbReady).transaction(name, mode).objectStore(name);
const allSessions = async () => (await done((await store('sessions')).getAll())).sort((a, b) => b.start - a.start);
const framesOf = async id => done((await store('frames')).index('sid').getAll(id));
const putSession = async s => { await done((await store('sessions', 'readwrite')).put(s)); sync(s); };
async function dropSession(id) {
  await done((await store('sessions', 'readwrite')).delete(id));
  const os = await store('frames', 'readwrite');
  for (const k of await done(os.index('sid').getAllKeys(id))) os.delete(k);
  if (cloud) cloud.doc(id).delete().catch(() => {});
}

// ---- hours (never footage) also go to the person's private cloud rows, where there are any ----
let cloud = null;
const sync = s => { if (cloud && s.done) { const { frames, remote, ...row } = s; cloud.doc(s.id).set(row).catch(() => {}); } };
(async () => {
  try {
    const [db, user] = await Promise.all([window.claude?.use('db'), window.claude?.use('user')]);
    const id = await user?.id();
    if (!db || !id) return;
    cloud = db.collection('data/users/' + id);
    const rows = await cloud.get(), have = new Set((await allSessions()).map(s => s.id)), there = new Set();
    for (const d of rows.docs) {
      there.add(d.id);
      if (!have.has(d.id)) await done((await store('sessions', 'readwrite')).put({ ...d.data(), id: d.id, frames: 0, remote: true }));
    }
    if (!rows.metadata?.fromCache) for (const s of await allSessions()) if (!there.has(s.id)) sync(s);
    if (view !== 'record' && view !== 'edit') show(view);
  } catch {}
})();

// ---- messages to the person ----
let noteTimer;
function note(text, act, label) {
  clearTimeout(noteTimer);
  $('note').classList.toggle('open', !!text);
  if (!text) return;
  $('note').firstElementChild.textContent = text;
  $('note').querySelector('.act')?.remove();
  if (act) $('noteX').before(el('button', { className: 'gold act', textContent: label, onclick: () => { note(); act(); } }));
}
// For good news that needs nothing from the person.
const brief = text => { note(text); noteTimer = setTimeout(note, 6000); };
$('noteX').onclick = () => note();
let audio;
function beep() {
  if (!audio) return;
  [0, .25, .5].forEach(t => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 660; g.gain.setValueAtTime(.18, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + t + .2);
    o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .22);
  });
}

// ---- views ----
let view = 'record';
function show(v) {
  view = v;
  for (const id of ['record', 'overview', 'sessions', 'edit']) $(id).hidden = id !== v;
  document.querySelectorAll('nav button').forEach(b => b.dataset.view === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0); openPop(); glide(document.querySelector('nav'));
  if (v !== 'edit') stopPlayer();
  if (v === 'overview') overview().catch(storageError);
  if (v === 'sessions') gallery().catch(storageError);
  $('live').hidden = !active || v === 'record';
}
const storageError = () => note('This browser is blocking storage for this page, so sessions can’t be kept. Try a normal window, not Incognito.');
document.querySelector('nav').onclick = e => { if (e.target.dataset.view) { note(); show(e.target.dataset.view); } };
$('live').onclick = () => show('record');

// ---- setup controls ----
const press = (box, attr, val) => { box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset[attr] === val)); glide(box); };
// Moves a segmented control's highlight onto its chosen button.
function glide(box) {
  requestAnimationFrame(() => {
    const b = box.querySelector('[aria-pressed=true],[aria-current=page]');
    for (const [k, v] of [['x', b?.offsetLeft], ['y', b?.offsetTop], ['w', b?.offsetWidth], ['h', b?.offsetHeight]]) box.style.setProperty('--' + k, (v || 0) + 'px');
  });
}
const glideAll = () => document.querySelectorAll('.seg').forEach(glide);
addEventListener('resize', glideAll); document.fonts.ready.then(glideAll);

function openPop(id) {
  for (const [pop, chip] of [['tagpop', 'tagchip'], ['clockpop', 'clockchip']]) {
    const on = pop === id && !$(pop).classList.contains('open');
    $(pop).classList.toggle('open', on); $(chip).setAttribute('aria-expanded', on);
    if (on) glideAll();
  }
}
$('tagchip').onclick = () => openPop('tagpop');
$('clockchip').onclick = () => openPop('clockpop');
addEventListener('pointerdown', e => { if (!e.target.closest('.pop,.chip')) openPop(); });
addEventListener('keydown', e => { if (e.key === 'Escape') openPop(); });

const chip = (id, label, value) => $(id).replaceChildren(el('span', { textContent: label }), value);
function drawSetup() {
  $('tags').replaceChildren(...prefs.tags.map(t => { const b = el('button', { type: 'button', textContent: t, onclick: () => { prefs.tag = t; keep(); drawSetup(); editLive(); } }); b.setAttribute('aria-pressed', t === prefs.tag); return b; }));
  glide($('tags'));
  press($('modes'), 'mode', prefs.mode);
  $('timerset').hidden = prefs.mode !== 'timer';
  $('pomoset').hidden = prefs.mode !== 'pomodoro';
  chip('tagchip', 'Working on', prefs.tag);
  chip('clockchip', 'Clock', { stopwatch: 'Stopwatch', timer: `Timer, ${nice(prefs.goal * 60000)}`, pomodoro: `Pomodoro, ${prefs.focus} and ${prefs.rest}` }[prefs.mode]);
  $('clockchip').disabled = active;
  const st = $('stage').classList;
  st.toggle('live', active); st.toggle('paused', paused); st.toggle('filming', !!stream); st.toggle('clockonly', active && !prefs.usecam);
  $('film-strip').classList.toggle('open', active && prefs.usecam);
  $('start').firstElementChild.textContent = prefs.usecam ? 'Record' : 'Start';
  $('start').tabIndex = active ? -1 : 0;
  tip(active ? 'Switch tabs or apps freely. Keep the lid and this tab open.' : 'Your footage stays on this computer until you save or send it.');
}
const tip = text => { $('tip').firstElementChild.textContent = text; };

// ---- the dial and the clock ----
$('ticks').innerHTML = [...Array(60)].map((_, i) => `<line x1="150" x2="150" y1="${i % 5 ? 8 : 2}" y2="22" transform="rotate(${i * 6} 150 150)" class="${i % 5 ? '' : 'h'}"/>`).join('');
$('hand').style.animationDelay = `-${new Date().getSeconds()}s`;
const light = share => { const n = Math.round(share * 60); [...$('ticks').children].forEach((l, i) => l.classList.toggle('on', i < n)); };
function setTime(text) {
  const box = $('time'), was = box.dataset.t || '';
  if (text === was) return;
  box.dataset.t = text;
  if (text.length !== was.length) return box.replaceChildren(...[...text].map(c => el('i', { textContent: c, className: c === ':' ? 'c' : '' })));
  [...text].forEach((c, i) => { if (c !== was[i]) box.children[i].replaceWith(el('i', { textContent: c, className: document.hidden ? '' : 'new' })); });
}
for (const id of ['goal', 'focus', 'rest']) {
  $(id).value = prefs[id];
  $(id).onchange = () => { const i = $(id); prefs[id] = i.value = Math.min(+i.max, Math.max(1, Math.round(+i.value) || 1)); keep(); drawSetup(); };
}
$('usecam').checked = prefs.usecam;
$('usecam').onchange = () => { prefs.usecam = $('usecam').checked; keep(); drawSetup(); };
$('modes').onclick = e => { if (e.target.dataset.mode) { prefs.mode = e.target.dataset.mode; keep(); drawSetup(); } };
$('tagform').onsubmit = e => {
  e.preventDefault();
  const t = $('newtag').value.trim(); if (!t) return;
  if (!prefs.tags.includes(t)) prefs.tags.push(t);
  prefs.tag = t; $('newtag').value = ''; keep(); drawSetup(); editLive();
};
$('msg').oninput = () => editLive();
const editLive = () => active && worker.postMessage({ type: 'edit', fields: { tag: prefs.tag, msg: $('msg').value.trim() } });

// ---- recording ----
let worker, active = false, paused = false, stream = null, wake = null, unlock = null, mode = 'stopwatch';
function makeWorker() {
  worker = new Worker('recorder-worker.js');
  worker.onmessage = ({ data: m }) => handlers[m.type]?.(m);
  worker.onerror = () => note('The recorder could not start. Reload the page and try again.');
}
const handlers = {
  tick(m) {
    const target = m.phase === 'break' ? prefs.rest : prefs.focus;
    const t = mode === 'timer' ? Math.max(0, prefs.goal * 60000 - m.ms) || m.ms : mode === 'pomodoro' ? target * 60000 - m.phaseMs : m.ms;
    setTime(clock(t));
    light(mode === 'timer' ? Math.min(1, m.ms / (prefs.goal * 60000)) : mode === 'pomodoro' ? m.phaseMs / (target * 60000) : (m.ms / 1000 % 60) / 60);
    $('live').textContent = (paused ? 'Paused ' : '') + clock(m.ms);
    document.title = `${paused ? '❚❚' : '●'} ${clock(t)} Webatent`;
    $('phase').textContent = paused ? 'Paused' : mode === 'pomodoro' ? (m.phase === 'break' ? 'Break, camera resting' : `Focus round ${m.round}, ${nice(m.ms)} total`) : mode === 'timer' ? (m.ms >= prefs.goal * 60000 ? 'Goal reached, still counting' : `to go of ${nice(prefs.goal * 60000)}`) : prefs.tag;
    if (m.awayMs > 999) tip(`Kept going for ${nice(m.awayMs)} while you were in other tabs or apps.` + (prefs.usecam ? ' Those frames are underlined in gold.' : ''));
  },
  frame(m) {
    const img = el('img', { src: URL.createObjectURL(m.blob), className: m.hidden ? 'away' : '', alt: '' });
    $('strip').append(img);
    while ($('strip').children.length > 18) { URL.revokeObjectURL($('strip').firstChild.src); $('strip').firstChild.remove(); }
  },
  async grab() {
    if (window.MediaStreamTrackProcessor || !stream || $('cam').readyState < 2) return;
    try { const img = await createImageBitmap($('cam')); worker.postMessage({ type: 'bitmap', img }, [img]); } catch {}
  },
  goal() { beep(); note(`You hit your ${nice(prefs.goal * 60000)} goal. Finish when you’re ready; the clock is still counting.`); },
  phase(m) { beep(); note(m.phase === 'break' ? `Break time. ${prefs.rest} minutes off.` : `Back to it. Round ${m.round}.`); },
  slept(m) { note(`Your computer was asleep for ${nice(m.ms)}, so that time wasn’t counted.`); },
  error(m) { note(m.full ? 'This computer is out of space for new frames. Delete some old sessions. The clock is still running.' : `Something went wrong while recording: ${m.message}`); },
  async finished({ session }) {
    active = paused = false;
    stopCamera(); unlock?.(); unlock = null; wake?.release().catch(() => {}); wake = null;
    document.title = 'Webatent'; $('phase').textContent = ''; $('msg').value = '';
    $('strip').querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src)); $('strip').replaceChildren();
    light(0);
    drawSetup(); sync(session); openEdit(session);
  },
};
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream?.spare?.stop(); stream = null; $('cam').srcObject = null; $('stage').classList.remove('mirror', 'filming'); }

async function startCamera() {
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 15 } } });
  const track = stream.getVideoTracks()[0];
  $('cam').srcObject = stream; $('stage').classList.toggle('mirror', track.getSettings().facingMode !== 'environment');
  // A clone feeds the recorder, straight from the camera, so it doesn't depend on this page being drawn.
  if (window.MediaStreamTrackProcessor) {
    stream.spare = track.clone();
    stream.feed = new MediaStreamTrackProcessor({ track: stream.spare, maxBufferSize: 1 }).readable;
  }
  track.onended = () => {
    if (!active) return;
    beep(); stopCamera();
    note('The camera stopped, but your time is still counting.', reconnect, 'Turn camera back on');
  };
}
const feed = () => stream?.feed && worker.postMessage({ type: 'camera', stream: stream.feed }, [stream.feed]);
async function reconnect() { try { await startCamera(); feed(); drawSetup(); } catch (e) { cameraProblem(e); } }
function cameraProblem(e) {
  const why = { NotAllowedError: 'Webatent isn’t allowed to use the camera. Allow it from the icon in the address bar, then try again.', NotFoundError: 'No camera was found on this computer.', NotReadableError: 'The camera is busy or switched off. Close other apps using it and check the camera switch.' };
  note((why[e?.name] || 'The camera isn’t available here.') + ' You can also turn off “Film a timelapse” under Clock to track time only.');
}
async function stayAwake() {
  if (active && !paused && !document.hidden) try { wake = await navigator.wakeLock.request('screen'); } catch {}
}
// A held lock tells other Webatent tabs that a recording is under way here.
const takeLock = () => new Promise(ok => {
  if (!navigator.locks) return ok(true);
  navigator.locks.request('webatent-recording', { ifAvailable: true }, l => { ok(!!l); if (l) return new Promise(r => { unlock = r; }); }).catch(() => ok(true));
});

$('start').onclick = async () => {
  $('start').disabled = true; note();
  try {
    try { audio ??= new AudioContext(); audio.resume(); } catch {}
    if (!await takeLock()) return note('Webatent is already recording in another tab.');
    if (prefs.usecam) try { await startCamera(); } catch (e) { stopCamera(); unlock?.(); unlock = null; return cameraProblem(e); }
    if (!worker) makeWorker();
    navigator.storage?.persist?.().catch(() => {});
    active = true; paused = false; mode = prefs.mode;
    worker.postMessage({ type: 'start', hidden: document.hidden, session: { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), start: Date.now(), end: Date.now(), tag: prefs.tag, msg: $('msg').value.trim(), mode, goalMs: prefs.goal * 60000, focusMs: prefs.focus * 60000, breakMs: prefs.rest * 60000 } });
    feed(); stayAwake(); $('pause').textContent = 'Pause'; drawSetup();
    openPop();
  } finally { $('start').disabled = false; }
};
$('pause').onclick = () => {
  paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; $('stage').classList.toggle('paused', paused);
  worker.postMessage({ type: paused ? 'pause' : 'resume' });
  if (paused) { wake?.release().catch(() => {}); wake = null; } else stayAwake();
};
$('finish').onclick = () => worker.postMessage({ type: 'finish' });
document.addEventListener('visibilitychange', () => { worker?.postMessage({ type: 'visibility', hidden: document.hidden }); stayAwake(); });
addEventListener('beforeunload', e => { if (active) e.preventDefault(); });

// ---- the clip: one drawing routine for the preview and the saved video ----
const sizes = { wide: [1280, 720], tall: [720, 1280], square: [1080, 1080] };
function wrap(c, text, max) {
  const lines = ['']; 
  for (const w of text.split(/\s+/)) { const t = (lines.at(-1) + ' ' + w).trim(); if (c.measureText(t).width > max && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = t; }
  return lines.slice(0, 3);
}
const serif = '"Libre Bodoni",Didot,Georgia,serif', sans = '"Instrument Sans",system-ui,sans-serif';
const clipFonts = () => Promise.all([document.fonts.load(`500 40px ${serif}`, '0123456789:Webatent'), document.fonts.load(`500 40px ${sans}`)]).catch(() => {});
function paint(c, W, H, img, s, t) {
  const u = Math.min(W, H) / 720, p = 40 * u, style = prefs.sticker, mid = W / 2;
  const write = (font, px, text, x, y, align = 'center') => { c.font = `500 ${px * u}px ${font}`; c.textAlign = align; c.fillText(text, x, y); };
  c.fillStyle = '#0a0908'; c.fillRect(0, 0, W, H);
  if (img) { const k = Math.max(W / img.width, H / img.height), w = img.width * k, h = img.height * k; c.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
  if (style === 'big' || s.msg) { const g = c.createLinearGradient(0, H * .42, 0, H); g.addColorStop(0, '#0000'); g.addColorStop(1, '#000d'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  c.textBaseline = 'alphabetic'; c.shadowColor = '#0008'; c.shadowBlur = 14 * u;
  let y = H - p;
  if (s.msg) {
    c.fillStyle = '#f6f1e7'; c.font = `500 ${28 * u}px ${sans}`;
    for (const l of wrap(c, s.msg, W - 3 * p).reverse()) { write(sans, 28, l, mid, y); y -= 38 * u; }
    y -= 12 * u;
  }
  if (style === 'big') {
    // Digits sit in fixed cells so the time doesn't shiver as it runs.
    const text = clock(t), cell = 70 * u, colon = 34 * u, total = [...text].reduce((a, x) => a + (x === ':' ? colon : cell), 0);
    let x = mid - total / 2; c.fillStyle = '#f6f1e7';
    for (const d of text) { const w = d === ':' ? colon : cell; write(serif, 116, d, x + w / 2, y); x += w; }
    c.fillStyle = '#dcc28e'; write(sans, 24, `${s.tag}, ${new Date(s.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, mid, y - 106 * u);
  }
  c.fillStyle = '#f6f1e7';
  if (style === 'corner') write(serif, 46, clock(t), p, p + 34 * u, 'left');
  write(serif, 26, 'Webatent', W - p, p + 24 * u, 'right');
  c.shadowBlur = 0; c.shadowColor = 'transparent'; c.textAlign = 'left';
}
// Which frame, and what the clock reads, at second x of the clip. The last .8 s holds the total.
const clipLength = n => Math.min(+prefs.len, Math.max(2, n / 6));
function at(frames, s, x, len) {
  const k = Math.min(1, x / Math.max(.1, len - .8)), i = Math.min(frames.length - 1, Math.floor(k * frames.length));
  return { i, t: k >= 1 ? s.ms : frames[i].t };
}

let cur = null, frames = [], player = 0;
function stopPlayer() { player++; }
async function openEdit(s) {
  cur = s; frames = []; show('edit');
  $('emsg').value = s.msg || '';
  $('etag').replaceChildren(...[...new Set([...prefs.tags, s.tag])].map(t => el('option', { textContent: t, selected: t === s.tag })));
  frames = await framesOf(s.id);
  if (cur !== s) return;
  $('film').hidden = !frames.length;
  $('facts').textContent = [`${nice(s.ms)} of ${s.tag}`, new Date(s.start).toLocaleString(undefined, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), s.awayMs > 999 && `${nice(s.awayMs)} of it recorded while you were in other tabs or apps`, s.sleepMs && `${nice(s.sleepMs)} asleep, not counted`, !frames.length && (s.remote ? 'The footage is on the computer that filmed it' : 'No footage')].filter(Boolean).join('. ') + '.';
  play();
}
async function play() {
  const me = ++player, c = $('play'), [W, H] = sizes[prefs.shape]; c.width = W; c.height = H;
  for (const id of ['len', 'shape', 'sticker']) press($(id), 'v', prefs[id]);
  const x = c.getContext('2d');
  await clipFonts(); if (me !== player) return;
  if (!frames.length) return paint(x, W, H, null, cur, cur.ms);
  const len = clipLength(frames.length), t0 = performance.now(); let img, shown = -1;
  while (me === player) {
    const { i, t } = at(frames, cur, (performance.now() - t0) / 1000 % (len + .6), len);
    if (i !== shown) { const next = await createImageBitmap(frames[i].blob).catch(() => null); if (next) { img?.close(); img = next; } shown = i; }
    if (me !== player) break;
    paint(x, W, H, img, cur, t);
    await new Promise(requestAnimationFrame);
  }
  img?.close();
}
for (const id of ['len', 'shape', 'sticker']) $(id).onclick = e => { if (e.target.dataset.v) { prefs[id] = e.target.dataset.v; keep(); play(); } };
const saveEdit = () => { cur.msg = $('emsg').value.trim(); cur.tag = $('etag').value; if (!frames.length) play(); clearTimeout(saveEdit.t); const s = cur; saveEdit.t = setTimeout(() => putSession(s).catch(storageError), 400); };
$('emsg').oninput = $('etag').onchange = saveEdit;
$('doneBtn').onclick = () => show('sessions');
$('del').onclick = async () => {
  const b = $('del');
  if (b.dataset.sure) { clearTimeout(saveEdit.t); await dropSession(cur.id); show('sessions'); }
  else { b.dataset.sure = 1; b.textContent = 'Delete for good?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete session'; }, 4000); return; }
  delete b.dataset.sure; b.textContent = 'Delete session';
};

async function render(onProgress) {
  if (!window.VideoEncoder) throw new Error('This browser can’t make videos. Use Chrome.');
  await clipFonts();
  const [W, H] = sizes[prefs.shape], fps = 30, s = { ...cur }, fr = frames, len = clipLength(fr.length), N = Math.round(len * fps);
  let config, kind;
  for (const [codec, k] of [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.40.08', 'vp9']]) {
    const c = { codec, width: W, height: H, bitrate: 5e6, framerate: fps, ...(k === 'avc' && { avc: { format: 'avc' } }) };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) { config = c; kind = k; break; }
  }
  if (!config) throw new Error('This computer has no video encoder that Webatent can use.');
  const target = new Mp4Muxer.ArrayBufferTarget(), muxer = new Mp4Muxer.Muxer({ target, video: { codec: kind, width: W, height: H, frameRate: fps }, fastStart: 'in-memory' });
  let bad; const enc = new VideoEncoder({ output: (a, b) => muxer.addVideoChunk(a, b), error: e => { bad = e; } });
  enc.configure(config);
  const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); let img, shown = -1;
  for (let n = 0; n < N; n++) {
    const { i, t } = at(fr, s, n / fps, len);
    if (i !== shown) { const next = await createImageBitmap(fr[i].blob).catch(() => null); if (next) { img?.close(); img = next; } shown = i; }
    paint(x, W, H, img, s, t);
    if (bad) throw bad;
    const vf = new VideoFrame(c, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(vf, { keyFrame: n % 60 === 0 }); vf.close();
    while (enc.encodeQueueSize > 6 && !bad) await new Promise(ok => enc.addEventListener('dequeue', ok, { once: true }));
    if (n % 10 === 0) onProgress(n / N);
  }
  await enc.flush(); if (bad) throw bad;
  enc.close(); img?.close(); muxer.finalize();
  const d = new Date(s.start);
  return new File([target.buffer], `webatent-${s.tag.replace(/[^\w-]+/g, '-')}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.mp4`, { type: 'video/mp4' });
}
async function withClip(btn, use) {
  const text = btn.textContent; btn.textContent = 'Making your clip…'; $('export').disabled = $('send').disabled = true; $('prog').style.setProperty('--v', 0); $('prog').hidden = false;
  try { await use(await render(v => { $('prog').style.setProperty('--v', v); })); }
  catch (e) { if (e?.name !== 'AbortError' && e?.code !== 'declined') note('The clip wasn’t saved. ' + (e?.message || 'Try again.')); }
  finally { btn.textContent = text; $('export').disabled = $('send').disabled = false; $('prog').hidden = true; }
}
const embedded = window.self !== window.top;
$('export').onclick = e => withClip(e.target, async file => {
  if (embedded) {
    const d = await window.claude?.use('downloads');
    if (!d) throw new Error('Saving isn’t available in this view.');
    await d.save({ filename: file.name, data: file });
  } else {
    const a = el('a', { href: URL.createObjectURL(file), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  brief('Clip saved to your Downloads.');
});
// The share sheet only opens straight from a click, so a clip that took a while to make asks for one more.
if (!embedded && navigator.canShare?.({ files: [new File([''], 'a.mp4', { type: 'video/mp4' })] })) {
  $('send').hidden = false; $('sendnote').hidden = true;
  const share = file => navigator.share({ files: [file], text: cur.msg || undefined });
  $('send').onclick = e => withClip(e.target, file => share(file).catch(err => { if (err.name !== 'NotAllowedError') throw err; note('Your clip is ready.', () => share(file).catch(() => {}), 'Send it'); }));
}

// ---- overview ----
let range = 'week', shownTotal = 0;
$('range').onclick = e => { if (e.target.dataset.v) { range = e.target.dataset.v; overview(true); } };
// Runs the big number up or down to its new value.
function count(to) {
  const from = shownTotal, t0 = performance.now(); shownTotal = to;
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return void ($('total').textContent = nice(to));
  const step = now => {
    if (shownTotal !== to) return;
    const k = Math.min(1, (now - t0) / 1100), v = k === 1 ? to : from + (to - from) * (1 - (1 - k) ** 4);
    $('total').textContent = nice(to >= 60000 && v < 60000 ? 0 : v); if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
async function overview(rangeOnly) {
  press($('range'), 'v', range);
  const list = (await allSessions()).filter(s => s.done), today = midnight();
  const per = {}; for (const s of list) per[dayKey(s.start)] = (per[dayKey(s.start)] || 0) + s.ms;
  const from = { day: today, week: weekStart(today), month: +new Date(new Date().getFullYear(), new Date().getMonth(), 1), all: 0 }[range];
  const inRange = list.filter(s => s.start >= from), sum = inRange.reduce((a, s) => a + s.ms, 0);
  // A week counts once it has three days of 25 minutes or more.
  const good = w => [0, 1, 2, 3, 4, 5, 6].filter(i => (per[dayKey(addDays(w, i))] || 0) >= 25 * 60000).length;
  let streak = 0, w = weekStart(today); const thisWeek = good(w);
  if (thisWeek >= 3) streak++;
  for (w = addDays(w, -7); good(w) >= 3; w = addDays(w, -7)) streak++;
  const activeDays = new Set(inRange.map(s => dayKey(s.start))).size;

  if (!rangeOnly) shownTotal = 0;
  count(sum);
  const label = { day: 'today', week: 'this week', month: 'this month', all: 'in total' }[range];
  $('totalnote').textContent = sum ? `of focused time ${label}` : `Nothing recorded ${range === 'all' ? 'yet' : label}`;
  const fig = (v, l) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: l }));
  $('figs').replaceChildren(fig(inRange.length, inRange.length === 1 ? 'session' : 'sessions'), fig(nice(activeDays ? sum / activeDays : 0), 'a day, on days you worked'), fig(nice(Math.max(0, ...inRange.map(s => s.ms))), 'longest session'), fig(`${streak} ${streak === 1 ? 'week' : 'weeks'}`, `streak, ${Math.min(thisWeek, 3)} of 3 days this week`));
  const tags = {}; for (const s of inRange) tags[s.tag] = (tags[s.tag] || 0) + s.ms;
  const rows = Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([t, ms], i) => el('div', { className: 'tag', style: `--i:${i}` }, el('span', { textContent: t }), el('b', { textContent: nice(ms) }), el('div', {}, el('i', { style: `width:${ms / sum * 100}%` }))));
  $('bytag').replaceChildren(...(rows.length ? rows : [el('p', { className: 'soft', style: 'margin-top:20px', textContent: 'Your tags show up here after a session.' })]));
  if (rangeOnly) return;

  const span = [...Array(14)].map((_, i) => addDays(today, i - 13)), top = Math.max(1, ...span.map(t => per[dayKey(t)] || 0));
  $('bars').replaceChildren(
    el('div', { className: 'bars' }, ...span.map((t, i) => { const ms = per[dayKey(t)] || 0; return el('div', { className: t === today ? 'now' : '', style: `--i:${i}`, title: `${new Date(t).toDateString()}: ${nice(ms)}` }, ...(ms ? [ms === top || t === today ? el('span', { textContent: nice(ms) }) : '', el('i', { style: `height:${Math.max(2, ms / top * 84)}%` })] : [])); })),
    el('div', { className: 'days' }, ...span.map(t => el('small', { textContent: new Date(t).toLocaleDateString(undefined, { weekday: 'narrow' }) }))));
  const first = new Date(new Date().getFullYear(), new Date().getMonth(), 1), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  $('month').textContent = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('cal').replaceChildren(...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => el('span', { className: 'd', textContent: d })), ...Array((first.getDay() + 6) % 7).fill(0).map(() => el('span', { className: 'd' })),
    ...[...Array(days)].map((_, i) => { const t = addDays(+first, i), ms = per[dayKey(t)] || 0; return el('span', { textContent: i + 1, style: `--i:${i}`, title: `${new Date(t).toDateString()}: ${nice(ms)}`, className: (ms ? ms < 36e5 ? 'l1' : ms < 108e5 ? 'l2' : 'l3' : '') + (t === today ? ' now' : '') }); }));
}

// ---- sessions ----
let urls = [];
async function gallery() {
  const list = (await allSessions()).filter(s => s.done);
  urls.forEach(URL.revokeObjectURL); urls = [];
  const use = await navigator.storage?.estimate?.().catch(() => null);
  $('space').textContent = list.length ? `${list.length} saved.` + (use ? ` Footage uses ${(use.usage / 1e6).toFixed(0)} MB on this computer.` : '') : 'Your timelapses will be kept here. Record one to get started.';
  $('grid').replaceChildren(...list.map((s, i) => {
    const day = new Date(s.start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const card = el('button', { className: 'card', style: `--i:${Math.min(i, 12)}`, title: s.msg || '', onclick: () => openEdit(s) }, el('div', {}, el('span', { textContent: s.tag }), el('b', { textContent: nice(s.ms) }), el('span', { className: 'soft', textContent: s.remote ? `${day}, other computer` : day })));
    if (s.frames) (async () => {
      const ix = (await store('frames')).index('sid'), keys = await done(ix.getAllKeys(s.id));
      const f = await done((await store('frames')).get(keys[keys.length >> 1])); if (!f) return;
      const u = URL.createObjectURL(f.blob); urls.push(u); card.prepend(el('img', { src: u, alt: '' })); card.querySelector('.soft').classList.remove('soft');
    })().catch(() => {});
    return card;
  }));
}

// ---- a recording that was cut off by a crash, reload or shutdown ----
async function recover() {
  const cut = (await allSessions()).find(s => !s.done); if (!cut) return;
  if (!await takeLock()) return note('Webatent is recording in another tab.');
  unlock?.(); unlock = null;
  const frames = await done((await store('frames')).index('sid').count(cut.id));
  if (cut.ms < 3000 && !frames) return dropSession(cut.id);
  Object.assign(cut, { done: true, frames }); await putSession(cut);
  note(`Your last session was cut off. Webatent kept ${nice(cut.ms)} of it.`, () => openEdit(cut), 'Open it');
}

drawSetup(); show('record'); recover().catch(storageError);
// Offline service worker left out on Ameet Games: the site's own worker serves this folder.
}
