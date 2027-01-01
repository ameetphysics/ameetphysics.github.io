// Radio: real recordings on five stations that keep "broadcasting", so tuning in lands in the middle of a song. One song is loaded at a time, only when it's needed.
const SONG = (file, title, by, len) => ({ file, title, by, len });
export const STATIONS = [
  { name: 'Soul Philly 104', songs: [SONG('make-funk', 'Make Funk', 'Holizna', 163), SONG('wednesday-night', 'Wednesday Night', 'Zane Little', 176.6), SONG('eat', 'Eat', 'Holizna', 179.5)] },
  { name: '215 Boom Bap', songs: [SONG('city-in-the-rearview', 'City in the Rearview', 'Holizna', 175.6), SONG('opinions', 'Opinions', 'Holizna', 168)] },
  { name: 'Wooder Ice Wave 92', songs: [SONG('speed-limit', '50 Over the Speed Limit', 'Holizna', 130.7), SONG('night-life', 'Night Life', 'Holizna', 224), SONG('mutant-club', 'Mutant Club', 'Holizna', 130.7)] },
  { name: 'Stoop Lo-Fi 88', songs: [SONG('windows-down', 'Windows Down', 'Holizna', 165.8), SONG('keeping-cool', 'Keeping Cool', 'Holizna', 153.1)] },
  { name: 'Broad St Brass 98', songs: [SONG('catchy-swing', 'Catchy Swing', 'Doge', 60), SONG('jazz-n-brass', "Jazz n' Brass", 'Emma MA', 82.3)] },
];
const load = async (file) => { const r = await fetch(`assets/audio/${file}.mp3`); if (!r.ok) throw new Error(`no ${file}`); return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' })); };

// A song player that only works while somebody can hear it
class Deck {
  constructor(ctx, out) {
    this.el = new window.Audio(); this.el.preload = 'auto'; this.g = ctx.createGain(); this.g.gain.value = 0; this.ctx = ctx; this.want = null; this.file = null;
    ctx.createMediaElementSource(this.el).connect(this.g).connect(out);
  }
  async play(file, at = 0, loop = false) {
    if (this.want === file) return; this.want = file; this.fade(0, 0.05);
    try {
      if (this.file !== file) { const url = await load(file); if (this.want !== file) return URL.revokeObjectURL(url); if (this.url) URL.revokeObjectURL(this.url); this.url = url; this.file = file; this.el.src = url; }
      this.el.loop = loop; const t = typeof at === 'function' ? at() : at; if (t > 0.5 || this.el.currentTime > 0.5) this.el.currentTime = t; await this.el.play(); if (this.want === file) this.fade(1, 0.25);
    } catch (e) { if (this.want === file) { this.want = null; this.retry = performance.now() + 5000; } if (e.name !== 'AbortError') console.warn('radio:', e.message); }
  }
  stop() { if (this.want === null) return; this.want = null; this.fade(0, 0.08); setTimeout(() => { if (this.want === null) this.el.pause(); }, 350); }
  fade(v, t) { this.g.gain.setTargetAtTime(v, this.ctx.currentTime, t); }
}

export class Radio {
  constructor(ctx, out, band) { this.ctx = ctx; this.deck = new Deck(ctx, out); this.band = new Deck(ctx, band); this.t0 = performance.now() / 1000 - Math.random() * 600; this.station = 0; }
  // what a station is playing right now
  now(i = this.station) {
    const s = STATIONS[i - 1]; if (!s) return null;
    let t = (performance.now() / 1000 - this.t0 + i * 71) % s.songs.reduce((a, b) => a + b.len, 0); for (const g of s.songs) { if (t < g.len) return { song: g, at: t }; t -= g.len; } return { song: s.songs[0], at: 0 };
  }
  // called every frame: `on` is whether anyone can hear the car radio, `band` whether the street band is close
  update(on, band) {
    const n = on && this.now();
    if (n) { if (performance.now() > (this.deck.retry || 0)) this.deck.play(n.song.file, () => { const m = this.now(); return m && m.song === n.song ? m.at : 0; }); } else this.deck.stop();
    if (band) { if (performance.now() > (this.band.retry || 0)) this.band.play('jazz-n-brass', 0, true); } else this.band.stop();
  }
}
