// Audio: recorded sounds (assets/audio/sfx.json) placed in the city, with synthesized ones for the rest, and recorded songs on the radio.
import { clamp, hyp } from './util.js';
import { Radio, STATIONS } from './radio.js';

export class Audio {
  constructor(game) {
    this.g = game; this.ctx = null; this.vol = { master: 0.8, music: 0.55, sfx: 0.9 }; this.station = 0; this.last = 1; this.duckT = 0;
  }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -14; lim.knee.value = 12; lim.ratio.value = 5; lim.attack.value = 0.003; lim.release.value = 0.18; this.master.connect(lim).connect(ctx.destination); // keeps a firefight from clipping
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    // shared noise buffer
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = nb;
    // street echo: a short stereo tail that bounces off the buildings
    const L = Math.floor(ctx.sampleRate * 1.5), ir = ctx.createBuffer(2, L, ctx.sampleRate); for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); let y = 0; for (let i = 0; i < L; i++) { const u = i / L; y += ((Math.random() * 2 - 1) - y) * (0.55 - 0.42 * u); a[i] = y * Math.pow(1 - u, 3.2) * (i < ctx.sampleRate * 0.018 ? 0 : 1); } for (const e of [0.031, 0.057, 0.083]) a[Math.floor((e + c * 0.006) * ctx.sampleRate)] += 0.5; }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir; this.verbG = ctx.createGain(); this.verbG.gain.value = 0.55; this.verb.connect(this.verbG).connect(this.sfx);
    // city ambience: a recorded street
    this.ambGain = ctx.createGain(); this.ambGain.gain.value = 0; this.ambGain.connect(this.sfx);
    // engine: two recorded loops, low and high revs, blended and pitched together; the muffler filter opens with the throttle
    this.eng = { f: ctx.createBiquadFilter(), gn: ctx.createGain(), lo: ctx.createGain(), hi: ctx.createGain() }; this.eng.f.type = 'lowpass'; this.eng.f.frequency.value = 600; this.eng.f.Q.value = 0.6; this.eng.gn.gain.value = 0; this.eng.lo.connect(this.eng.f); this.eng.hi.connect(this.eng.f); this.eng.f.connect(this.eng.gn).connect(this.sfx);
    // tyre roll and wind, both rising with speed
    this.roll = { f: ctx.createBiquadFilter(), g: ctx.createGain() }; this.roll.f.type = 'lowpass'; this.roll.f.frequency.value = 300; this.roll.g.gain.value = 0; this.loopNoise().connect(this.roll.f).connect(this.roll.g).connect(this.sfx);
    // the nearest passing car, panned to where it is, with a pitch drop as it goes by
    this.pass = { f: ctx.createBiquadFilter(), n: ctx.createBiquadFilter(), g: ctx.createGain(), p: ctx.createStereoPanner() }; this.pass.f.type = 'lowpass'; this.pass.f.frequency.value = 520; this.pass.n.type = 'bandpass'; this.pass.n.frequency.value = 700; this.pass.n.Q.value = 0.5; this.pass.g.gain.value = 0;
    const pn = ctx.createGain(); pn.gain.value = 0.5; this.pass.f.connect(this.pass.g); this.loopNoise().connect(this.pass.n).connect(pn).connect(this.pass.g); this.pass.g.connect(this.pass.p).connect(this.sfx);
    // tire squeal: band-passed noise
    const sq = this.loopNoise(); this.sqF = ctx.createBiquadFilter(); this.sqF.type = 'bandpass'; this.sqF.frequency.value = 1800; this.sqF.Q.value = 6; this.sqG = ctx.createGain(); this.sqG.gain.value = 0; sq.connect(this.sqF).connect(this.sqG).connect(this.sfx);
    // siren voice
    this.sir = { o: ctx.createOscillator(), g: ctx.createGain() }; this.sir.o.type = 'triangle'; this.sir.g.gain.value = 0; this.sir.o.connect(this.sir.g).connect(this.sfx); this.sir.o.start();
    // helicopter thump
this.heliG = ctx.createGain(); this.heliG.gain.value = 0; this.heliG.connect(this.sfx); this.rainG = ctx.createGain(); this.rainG.gain.value = 0; this.rainG.connect(this.sfx);
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = this.vol.music; this.musicGain.connect(this.master);
    this.bandGain = ctx.createGain(); this.bandGain.gain.value = 0; this.bandGain.connect(this.master);
    this.loadSounds(); this.radio = new Radio(ctx, this.musicGain, this.bandGain); this.radio.station = this.station;
  }
  // ---- recorded sounds: one file, unpacked in the background so nothing waits for it ----
  async loadSounds() {
    this.S = {}; let pack; try { const r = await fetch('assets/audio/sfx.json'); if (!r.ok) throw new Error(r.status); pack = await r.json(); } catch (e) { console.warn('sounds failed to load:', e.message); return; }
    const un = async (k) => { const b = atob(pack.files[k]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); delete pack.files[k]; try { this.S[k] = await this.ctx.decodeAudioData(u.buffer); } catch (e) { console.warn('sound', k, e.message); } };
    for (const k of Object.keys(pack.files)) await un(k); // one after the other: no hitch
    const lp = (k, out, cut) => { const b = this.S[k]; if (!b) return null; const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; const L = pack.loops[k]; if (L) { s.loopStart = L[0]; s.loopEnd = L[1]; } if (cut) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; s.connect(f).connect(out); } else s.connect(out); s.start(0, L ? L[0] : 0); return s; };
    this.eng.a = lp('engLow', this.eng.lo); this.eng.b = lp('engHigh', this.eng.hi); this.pass.o = lp('engLow', this.pass.f); lp('city', this.ambGain, 2600); lp('heli', this.heliG); lp('rain', this.rainG, 7000);
    this.ready = true;
  }
  // plays one of the takes of a recorded sound, never the same take twice in a row; false if it isn't loaded, so the caller can synthesize instead
  play(name, { gain = 1, rate = 1, vary = 0.06, x, z, range = 120, verb = 0, when = 0 } = {}) {
    if (!this.ctx || !this.S) return false; const T = this.takes ||= {}, t = T[name] ||= { n: 0, last: -1 }; if (!t.n) { if (this.S[name]) t.n = -1; else { let n = 0; while (this.S[name + n]) n++; if (!this.ready || !n) return this.one(this.S[name + '0'], gain, rate, vary, x, z, range, verb, when); t.n = n; } }
    let i = 0; if (t.n > 1) { i = Math.floor(Math.random() * (t.n - 1)); if (i >= t.last) i++; t.last = i; } return this.one(this.S[t.n < 0 ? name : name + i], gain, rate, vary, x, z, range, verb, when);
  }
  one(buf, gain, rate, vary, x, z, range, verb, when) {
    if (!buf) return false; const ctx = this.ctx; let out = this.sfx, cut = 0;
    if (x !== undefined) { const p = this.g.player.pos, att = clamp(1 - hyp(p.x - x, p.z - z) / range, 0, 1) ** 1.6; if (att <= 0.004) return true; gain *= att; if (att < 0.8) cut = 1400 + 12000 * att; const pan = this.panOf(x, z); if (Math.abs(pan) > 0.05) { out = ctx.createStereoPanner(); out.pan.value = pan; out.connect(this.sfx); } } // farther away: quieter, duller, and on the correct side
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary); g.gain.value = gain; let n = s; if (cut) { n = ctx.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = cut; s.connect(n); }
    n.connect(g).connect(out); if (verb) { const v = ctx.createGain(); v.gain.value = verb; g.connect(v).connect(this.verb); } s.start(when ? ctx.currentTime + when : 0); return true;
  }
  loopNoise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(); return s; }
  setVolumes() { if (!this.ctx) return; this.master.gain.value = this.vol.master; this.sfx.gain.value = this.hushed ? 0 : this.vol.sfx; this.musicGain.gain.value = this.vol.music; }
  // ---- one-shots ----
  burst({ dur = 0.2, freq = 1200, q = 1, type = 'lowpass', gain = 0.5, x, z, verb = 0, when = 0, decay = 4, tone = 0, toneF = 80 } = {}) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime + 0.008 + when;
    let att = 1, out = this.sfx; if (x !== undefined) { const p = this.g.player.pos, d = hyp(p.x - x, p.z - z); att = clamp(1 - d / 120, 0, 1) ** 1.6; if (att <= 0) return; freq *= 0.45 + 0.55 * att; const pan = this.panOf(x, z); if (Math.abs(pan) > 0.05) { out = ctx.createStereoPanner(); out.pan.value = pan; out.connect(this.sfx); } } // farther away: quieter, duller, and on the correct side
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain * att, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(out); if (verb) { const vg = ctx.createGain(); vg.gain.value = verb; g.connect(vg).connect(this.verb); } s.start(t, Math.random()); s.stop(t + dur + 0.05);
    if (tone) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(toneF * 2, t); o.frequency.exponentialRampToValueAtTime(toneF * 0.5, t + dur); const og = ctx.createGain(); og.gain.setValueAtTime(tone * att, t); og.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(og).connect(out); o.start(t); o.stop(t + dur); }
  }
  panOf(x, z) { const c = this.g.camera, p = this.g.player.pos, dx = x - p.x, dz = z - p.z, d = hyp(dx, dz); if (d < 0.6 || !c) return 0; const e = c.matrixWorld.elements; return clamp((dx * e[0] + dz * e[2]) / d, -1, 1) * 0.8 * clamp(d / 6, 0, 1); }
  beep(f = 880, dur = 0.08, gain = 0.15, type = 'square', when = 0) { if (!this.ctx) return; const t = this.ctx.currentTime + when; const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.02); }
  gunshot(kind, dist = 0, x, z) { // the snap, the body and the echo down the block
    if (kind === 'npc' && this.npcGun) kind = this.npcGun; if (this.bigShot(kind, dist, x, z)) return;
    const w = kind === 'smg' ? 'smg' : 'pistol'; if (this.play(w, { gain: (kind === 'smg' ? 0.75 : 0.95) * (x === undefined ? clamp(1 - dist / 140, 0.1, 1) : 1), x, z, range: 160, verb: kind === 'smg' ? 0.25 : 0.45, vary: 0.04 })) return;
    const far = clamp(1 - dist / 140, 0.1, 1), smg = kind === 'smg', o = x === undefined ? {} : { x, z }, k = x === undefined ? far : 1;
    this.burst({ dur: 0.035, freq: 5200, type: 'highpass', gain: 0.55 * k, ...o }); this.burst({ dur: smg ? 0.11 : 0.2, freq: smg ? 2300 : 1700, gain: 0.95 * k, tone: 0.7 * k, toneF: smg ? 105 : 82, verb: smg ? 0.35 : 0.6, ...o }); this.burst({ dur: 0.45, freq: 520, gain: 0.2 * k, when: 0.03, ...o });
  }
  punch() { if (this.play('punch', { gain: 0.8 })) return void this.play('body', { gain: 0.35, rate: 0.9 }); this.burst({ dur: 0.05, freq: 1500, gain: 0.35 }); this.burst({ dur: 0.12, freq: 420, gain: 0.7, tone: 0.55, toneF: 62 }); }
  slap() { if (this.play('body', { gain: 0.5, rate: 1.35 })) return; this.burst({ dur: 0.035, freq: 2600, gain: 0.55 }); this.burst({ dur: 0.09, freq: 1200, type: 'bandpass', q: 1.2, gain: 0.35 }); }
  // shotgun and rifles: the same recordings, lower and longer, with a thump under them
  bigShot(kind, dist, x, z) {
    const B = { shotgun: ['pistol', 0.6, 1.25, 0.6, 58], rifle: ['smg', 0.8, 0.95, 0.4, 84], hunting: ['pistol', 0.74, 1.25, 0.9, 64] }[kind]; if (!B) return false;
    const k = x === undefined ? clamp(1 - dist / 140, 0.1, 1) : 1, o = x === undefined ? {} : { x, z }; this.play(B[0], { gain: B[2] * k, rate: B[1], x, z, range: 190, verb: B[3], vary: 0.04 });
    this.burst({ dur: kind === 'rifle' ? 0.12 : 0.3, freq: 900, gain: 0.55 * k, tone: 0.6 * k, toneF: B[4], ...o }); if (kind !== 'rifle') this.burst({ dur: 0.9, freq: 420, gain: 0.22 * k, when: 0.05, verb: 0.6, ...o }); return true;
  }
  whoosh() { this.burst({ dur: 0.12, freq: 900, type: 'bandpass', q: 2, gain: 0.15 }); }
  step(k = 1) { if (this.play('step', { gain: 0.22 * k, vary: 0.1 })) return; this.burst({ dur: 0.05, freq: 420 + Math.random() * 260, gain: 0.09 * k }); }
  ballBounce(k = 1, x, z) { this.burst({ dur: 0.09, freq: 420, gain: 0.32 * k, tone: 0.55 * k, toneF: 92, x, z }); }
  rim(k = 1, x, z) { this.burst({ dur: 0.22, freq: 2300, type: 'bandpass', q: 9, gain: 0.5 * k, tone: 0.22 * k, toneF: 410, x, z }); }
  board(k = 1, x, z) { this.burst({ dur: 0.12, freq: 700, gain: 0.4 * k, tone: 0.4 * k, toneF: 150, x, z }); }
  swish(x, z) { this.burst({ dur: 0.26, freq: 5200, type: 'bandpass', q: 0.8, gain: 0.3, x, z }); }
  // a few overlapping voice-like bursts: cheer (bright, rising) or groan (dark, falling)
  crowd(kind, x, z, n = 5) { const up = kind === 'cheer'; for (let i = 0; i < n; i++) setTimeout(() => this.burst({ dur: up ? 0.7 : 0.55, freq: (up ? 950 : 480) + Math.random() * 350, type: 'bandpass', q: 2.4, gain: up ? 0.24 : 0.17, x, z }), i * 45 + Math.random() * 60); }
  clapSound(x, z) { this.burst({ dur: 0.04, freq: 1700, type: 'bandpass', q: 1.2, gain: 0.16, x, z }); }
  glass() { if (this.play('glass', { gain: 0.7 })) return; this.burst({ dur: 0.35, freq: 4000, type: 'highpass', gain: 0.5 }); }
  crash(k = 1) { const c = clamp(k, 0.15, 1.2); if (this.play(c > 0.45 ? 'crash' : 'metal', { gain: 0.35 + c * 0.6, rate: 1.05 - c * 0.12 })) { if (c > 0.45) this.play('metal', { gain: c * 0.5, rate: 0.8, when: 0.03 }); if (c > 0.8) { this.play('glass', { gain: 0.45, when: 0.06 }); this.play('clatter', { gain: 0.4, when: 0.25 }); } return; } this.burst({ dur: 0.5, freq: 700, gain: clamp(k, 0.2, 1.2), tone: 0.6 * k, toneF: 50 }); }
  thud(x, z, k = 1) { if (this.play('wood', { gain: 0.7 * k, rate: 0.75, x, z })) return; this.burst({ dur: 0.22, freq: 380, gain: 0.55 * k, tone: 0.45 * k, toneF: 72, x, z }); }
  clang(x, z, k = 1) { if (this.play('metal', { gain: 0.8 * k, x, z })) { if (k > 0.5) this.play('clatter', { gain: 0.5 * k, x, z, when: 0.2 }); return; } this.burst({ dur: 0.4, freq: 1500, type: 'bandpass', q: 5, gain: 0.7 * k, tone: 0.3 * k, toneF: 190, x, z }); }
  reload(t) { if (this.play('reload', { gain: 0.5, rate: clamp(1.45 / t, 0.8, 1.5), vary: 0 })) return; for (const [w, f, g] of [[0.1, 1900, 0.22], [t * 0.62, 1300, 0.3], [t * 0.86, 2400, 0.26]]) setTimeout(() => this.burst({ dur: 0.05, freq: f, type: 'bandpass', q: 3, gain: g }), w * 1000); }
  explosion(x, z) { if (this.play('boom', { gain: 1.3, vary: 0.05, x, z, range: 260, verb: 0.7 })) { this.play('clatter', { gain: 0.5, x, z, when: 0.7 }); this.play('glass', { gain: 0.4, x, z, when: 0.35 }); return; } this.burst({ dur: 0.08, freq: 3500, gain: 0.8 }); this.burst({ dur: 1.7, freq: 320, gain: 1.4, tone: 1.2, toneF: 38, verb: 0.9 }); for (let i = 0; i < 7; i++) this.burst({ dur: 0.08, freq: 1800 + Math.random() * 2500, type: 'bandpass', q: 4, gain: 0.12, when: 0.35 + Math.random() * 1.1 }); }
  chirp(x, z) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, n = 2 + Math.floor(Math.random() * 4), f0 = 3100 + Math.random() * 1500, p = c.createStereoPanner(), a = clamp(1 - hyp(this.g.player.pos.x - x, this.g.player.pos.z - z) / 60, 0, 1) * 0.035; p.pan.value = this.panOf(x, z); p.connect(this.sfx); for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), u = t + i * 0.12; o.type = 'sine'; o.frequency.setValueAtTime(f0, u); o.frequency.exponentialRampToValueAtTime(f0 * (0.75 + Math.random() * 0.6), u + 0.07); g.gain.setValueAtTime(0.0001, u); g.gain.exponentialRampToValueAtTime(Math.max(a, 0.0002), u + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, u + 0.08); o.connect(g).connect(p); o.start(u); o.stop(u + 0.1); } }
  horn(x, z, mine = false) { if (!this.ctx) return; const t = this.ctx.currentTime; let att = 1; if (!mine) { const p = this.g.player.pos; att = clamp(1 - hyp(p.x - x, p.z - z) / 90, 0, 1) * 0.6; } if (att <= 0) return; const hf = this.ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 2400 * Math.max(att, 0.3); hf.connect(this.sfx); for (const f of [405, 508]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * (mine ? 1 : 0.9 + Math.random() * 0.2); const g = this.ctx.createGain(); g.gain.setValueAtTime(0.08 * att, t); g.gain.setValueAtTime(0.08 * att, t + (mine ? 0.45 : 0.3)); g.gain.exponentialRampToValueAtTime(0.001, t + (mine ? 0.5 : 0.35)); o.connect(g).connect(hf); o.start(t); o.stop(t + 0.6); } }
  door(open, x, z) { this.play(open ? 'open' : 'close', { gain: open ? 0.5 : 0.75, x, z, range: 40 }); }
  carAlarm() { for (let i = 0; i < 10; i++) this.beep(i % 2 ? 1300 : 900, 0.2, 0.08, 'square', i * 0.25); }
  wantedUp() { this.beep(660, 0.1, 0.12, 'sine'); this.beep(990, 0.14, 0.12, 'sine', 0.1); }
  cash() { this.beep(1320, 0.07, 0.1, 'sine'); this.beep(1760, 0.12, 0.1, 'sine', 0.07); }
  ui() { this.beep(700, 0.04, 0.06, 'sine'); }
  missionPassed() { this.duckT = 2; [523, 659, 784, 1046].forEach((f, i) => this.beep(f, 0.3, 0.1, 'triangle', i * 0.12)); }
  missionFailed() { this.duckT = 2; [392, 330, 262].forEach((f, i) => this.beep(f, 0.35, 0.1, 'triangle', i * 0.18)); }
  // ---- continuous ----
  startEngine(v) { if (v.T.pedal) { this.engCar = null; return; } this.engCar = v; this.rpm = 0.05; if (!v.T.bike) this.door(false); this.play('ignite', { gain: 0.5, when: 0.18, vary: 0.03, rate: v.T.cls === 'Transit' || v.T.cls === 'Van' ? 0.8 : v.T.bike ? 1.25 : 1 }); }
  stopEngine() { if (this.engCar && !this.engCar.T.bike) this.door(true); this.engCar = null; }
  sirens(k) { this.sirenK = k; }
  heli(d) { this.heliD = Math.min(this.heliD ?? 999, d); }
  setBand(d) { this.bandD = d; }
  update(dt) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const v = this.engCar;
    if (v && !v.dead) {
      const sp = Math.abs(v.forwardSpeed), G5 = [0, 7, 14, 22, 31, 42]; let gear = this.gear || 0; if (gear < 4 && sp > G5[gear + 1]) gear++; else if (gear > 0 && sp < G5[gear] - 2.2) gear--; if (gear !== this.gear) { this.shiftT = gear > (this.gear || 0) ? 0.16 : 0; this.gear = gear; } this.shiftT = Math.max(0, (this.shiftT || 0) - dt);
      const th = this.shiftT > 0 ? 0 : v.input.throttle, c = v.T.cls, pitch = v.T.pitch ? v.T.pitch : c === 'Transit' || c === 'Van' ? 0.72 : c === 'Muscle' ? 0.86 : c === 'Sports' ? 1.18 : 1;
      const want = 0.16 + clamp((sp - G5[gear] * 0.55) / (G5[gear + 1] - G5[gear] * 0.55), 0, 1.05) * 0.84 + th * 0.06; this.rpm = (this.rpm ?? 0.16) + (want - (this.rpm ?? 0.16)) * Math.min(1, dt * 9); const rpm = this.rpm;
      const hz = (30 + rpm * 82) * pitch * (1 + Math.sin(t * 23) * 0.012 * (1 - rpm)), mix = clamp((rpm - 0.28) / 0.4, 0, 1); // both loops follow the same note, so blending them never sounds like two engines
      this.eng.a?.playbackRate.setTargetAtTime(hz / 43, t, 0.03); this.eng.b?.playbackRate.setTargetAtTime(hz / 76, t, 0.03); this.eng.lo.gain.setTargetAtTime(Math.cos(mix * Math.PI / 2), t, 0.05); this.eng.hi.gain.setTargetAtTime(Math.sin(mix * Math.PI / 2) * 0.85, t, 0.05);
      this.eng.f.frequency.setTargetAtTime(380 + th * 2100 + rpm * 1500, t, 0.06); this.eng.gn.gain.setTargetAtTime(0.13 + th * 0.12 + rpm * 0.05, t, 0.07);
      this.roll.f.frequency.setTargetAtTime(220 + sp * 26, t, 0.1); this.roll.g.gain.setTargetAtTime(clamp(sp / 40, 0, 1) ** 1.3 * 0.2, t, 0.12);
      this.sqG.gain.setTargetAtTime(clamp(v.slip - 0.25, 0, 1) * 0.12, t, 0.05);
    } else { this.eng.gn.gain.setTargetAtTime(0, t, 0.1); this.roll.g.gain.setTargetAtTime(0, t, 0.1); this.sqG.gain.setTargetAtTime(0, t, 0.05); }
    { const P = this.g.player.pos; let nb = null, bd = 45; if (!this.g.inside) for (const c of this.g.vehicles || []) { if (c === v || c.dead || c.T.pedal || !(Math.abs(c.forwardSpeed) > 1.5)) continue; const d = hyp(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; nb = c; } }
      const ps = this.pass; if (nb) { const cl = ((P.x - nb.x) * Math.sin(nb.h) + (P.z - nb.z) * Math.cos(nb.h)) * nb.forwardSpeed / Math.max(bd, 1); ps.o?.playbackRate.setTargetAtTime((nb.T.pitch || 1) ** 0.6 * (0.85 + Math.abs(nb.forwardSpeed) * 0.045) * (1 + clamp(cl, -30, 30) / 200), t, 0.12); ps.p.pan.setTargetAtTime(this.panOf(nb.x, nb.z), t, 0.1); } ps.g.gain.setTargetAtTime(nb ? (1 - bd / 45) ** 2 * 0.2 * (v ? 0.45 : 1) : 0, t, 0.15);
      this.birdT = (this.birdT ?? 3) - dt; if (this.birdT < 0) { this.birdT = 2 + Math.random() * 6; if (this.g.env.night < 0.35 && !this.g.inside && !v) { const a = Math.random() * 6.28, q = 10 + Math.random() * 25; this.chirp(P.x + Math.cos(a) * q, P.z + Math.sin(a) * q); } } }
    const sk = this.sirenK || 0; this.sir.g.gain.setTargetAtTime(sk * 0.05, t, 0.2);
    if (sk > 0) { const yelp = (this.g.police?.stars ?? this.g.state?.wanted ?? 0) >= 3, w = yelp ? (t * 3.2) % 1 : 0.5 + 0.5 * Math.sin(t * Math.PI * 0.62); this.sir.o.frequency.setTargetAtTime(yelp ? 720 + (w < 0.5 ? w * 2 : 2 - w * 2) * 760 : 640 + w * 780, t, 0.02); } // long wail, then a fast yelp from three stars
    this.heliG.gain.setTargetAtTime(this.heliD !== undefined ? clamp(1 - this.heliD / 160, 0, 1) * 0.5 : 0, t, 0.3); this.heliD = undefined;
    const indoors = this.g.inside ? 0.2 : 1; this.ambGain.gain.setTargetAtTime(indoors * (this.g.env.night < 0.5 ? 0.32 : 0.2) * (v ? 0.5 : 1), t, 1); this.rainG.gain.setTargetAtTime(indoors * clamp(this.g.env.rain, 0, 1) * (v ? 0.16 : 0.24), t, 0.8);
    const near = this.bandD !== undefined && this.bandD < 95 && !this.g.inside; this.bandGain.gain.setTargetAtTime(near ? clamp(1 - this.bandD / 90, 0, 1) * 0.5 : 0, t, 0.5); this.bandD = undefined;
    // the radio only plays in vehicles (or on headphones), and dips for a moment under the mission jingles
    this.duckT = Math.max(0, this.duckT - dt); this.musicGain.gain.setTargetAtTime(this.vol.music * (this.duckT > 0 ? 0.3 : 1), t, 0.15);
    const car = this.g.player.vehicle; this.radio.update((car && !car.T.pedal && !(car.boat && !car.T.motor) || this.headphones) && this.station > 0 && this.vol.music > 0, near);
  }
  // ---- radio: 0 is off ----
  tune(i, quiet) {
    if (i > 0) this.last = i; this.station = i; if (this.radio) this.radio.station = i;
    this.g.hud?.radio(this.stationName(), this.songName()); if (quiet) return;
    this.g.keepRadio?.(i, this.last); if (this.ctx) this.burst({ dur: i ? 0.28 : 0.05, freq: i ? 2600 : 900, type: 'bandpass', q: 0.7, gain: i ? 0.07 : 0.2 }); // a bit of static between stations, a click for off
  }
  nextStation(dir = 1) { const n = STATIONS.length + 1; this.tune((this.station + dir + n) % n); }
  toggleRadio() { this.tune(this.station ? 0 : this.last); }
  stationName() { return this.station ? STATIONS[this.station - 1].name : 'Radio off'; }
  songName() { const n = this.station && this.radio?.now(this.station); return n ? `${n.song.title}, ${n.song.by}` : ''; }
  // engines, sirens and rain stop while the game is paused; the radio keeps playing
  hush(on) { this.hushed = on; if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0 : this.vol.sfx, this.ctx.currentTime, 0.05); }
  resume() { this.ctx?.resume?.(); }
}
