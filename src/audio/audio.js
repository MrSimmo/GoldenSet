// Plays the sounds: effects placed in the arena, the crowd, the umpire's voice and the menu music.
import { Rng, clamp } from '../core/math.js';
import { SR } from './synth.js';

const CHORDS = [ // two bars each: bass notes, guitar voicing, notes the tune may use
  { b: [38, 45], g: [53, 57, 60, 64], t: [69, 72, 76, 77, 74] }, { b: [43, 38], g: [53, 57, 59, 64], t: [71, 74, 76, 77, 69] }, { b: [36, 43], g: [52, 55, 59, 62], t: [67, 71, 72, 76, 79] }, { b: [45, 40], g: [55, 59, 60, 64], t: [72, 71, 69, 76, 64] },
  { b: [38, 45], g: [53, 57, 60, 65], t: [77, 76, 74, 72, 81] }, { b: [43, 38], g: [53, 59, 62, 65], t: [74, 71, 79, 77, 83] }, { b: [36, 43], g: [55, 59, 62, 64], t: [76, 79, 74, 71, 72] }, { b: [36, 40], g: [52, 57, 60, 64], t: [72, 69, 67, 64, 76] },
];
export class Audio {
  constructor(store) { this.s = store.data.settings; this.buf = {}; this.ready = false; this.loops = {}; this.r = new Rng(9); this.voice = null; this.musicOn = false; this.tension = 0; }
  // Sounds are computed up front; the context itself has to wait for a gesture.
  prepare() { try { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { if (!e.data) { w.terminate(); this.ready = true; this.onReady?.(); return; } this.raw ||= {}; this.raw[e.data[0]] = e.data[1]; if (this.ctx) this.convert(); }; w.onerror = () => w.terminate(); } catch { /* no workers: play silently */ } }
  convert() { for (const [n, ch] of Object.entries(this.raw || {})) { const b = this.ctx.createBuffer(ch.length, ch[0].length, SR); ch.forEach((c, i) => b.copyToChannel(c, i)); this.buf[n] = b; delete this.raw[n]; if (n === 'hall') this.rev.buffer = this.fitted(ch); } this.settle(); }
  // A convolver only takes a buffer at the device's own rate, which is often 48 kHz.
  fitted(ch) { const c = this.ctx, k = SR / c.sampleRate, n = Math.floor(ch[0].length / k), b = c.createBuffer(ch.length, n, c.sampleRate); ch.forEach((s, i) => { const d = b.getChannelData(i); for (let j = 0; j < n; j++) { const x = j * k, a = Math.floor(x); d[j] = s[a] + ((s[a + 1] || 0) - s[a]) * (x - a); } }); return b; }
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.ctx = new C({ latencyHint: 'interactive' })), G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.release.value = 0.2; comp.connect(c.destination); this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 20000; this.tone.connect(comp);
    this.fxBus = G(this.s.sound, this.tone); this.crowdBus = G(0.8, this.fxBus); this.musicBus = G(0, comp); this.rev = c.createConvolver(); this.send = G(0.30, this.rev); this.rev.connect(G(0.8, this.fxBus)); this.convert(); if (c.state !== 'running') c.resume().catch(() => {}); this.volumes();
  }
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime; this.fxBus.gain.setTargetAtTime(this.s.sound, t, 0.05); this.musicBus.gain.setTargetAtTime(this.musicOn ? this.s.music * 0.55 : 0, t, this.musicOn ? 0.5 : 0.35); }
  pause(on) { if (!this.ctx) return; if (on) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {}); }

  play(name, { gain = 1, rate = 1, pan = 0, wet = 0.5, delay = 0, bus = null, at = null } = {}) {
    const b = this.buf[name]; if (!b || !this.ctx || this.ctx.state !== 'running') return null; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); let end = g; if (p) { p.pan.value = clamp(pan, -1, 1); g.connect(p); end = p; } end.connect(bus || this.fxBus); if (wet) { const w = c.createGain(); w.gain.value = wet; end.connect(w); w.connect(this.send); } s.start(at ?? c.currentTime + delay); return { s, g };
  }
  any(name, n, o) { return this.play(name + (1 + this.r.int(n)), { rate: this.r.range(0.95, 1.05), ...o }); }
  // near: 1 at the camera's end, 0 at the far end.
  hit(e, near, pan) { const loud = 0.40 + 0.6 * near, p = 0.55 + 0.5 * (e.power || 0.5); if (e.shot === 'slice' || e.shot === 'drop' || e.shot === 'dropvolley') this.any('slice', 2, { gain: loud * 0.62, pan }); else if (e.stroke === 'serve' || e.shot === 'smash' || e.shot === 'flat') this.any('smash', 2, { gain: loud * p * 0.95, pan }); else if (e.volley || e.shot === 'lob') this.any('soft', 2, { gain: loud * 0.7, pan }); else this.any('hit', 4, { gain: loud * p * 0.85, pan }); if (e.grade === 'late' || (e.stretch || 0) > 0.8) this.play('frame', { gain: loud * 0.35, pan }); if (e.golden) this.chord([72, 76, 79, 84], 0.5); }
  bounce(surface, near, pan, speed) { this.any('b-' + surface, 3, { gain: (0.20 + 0.45 * near) * clamp(speed / 18, 0.25, 1), pan, wet: 0.35 }); }
  foot(kind, near, pan, hard) { const g = 0.10 + 0.22 * near; if (kind === 'slide') this.any('slide', 2, { gain: g * 1.7, pan }); else if (kind === 'squeak') this.any('squeak', 5, { gain: g * 0.75, pan }); else this.any(hard ? 'step' : 'pad', 3, { gain: g, pan, wet: 0.2 }); }

  loop(name, gain, bus) { if (!this.buf[name]) return null; const o = this.play(name, { gain: 0, wet: 0, bus }); if (!o) return null; o.s.loop = true; o.g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.8); return o; }
  // Crowd and place. Called whenever something it depends on arrives.
  settle() {
    if (!this.ctx || this.ctx.state !== 'running') return; const want = {}; if (this.place) { want.murmur = [this.menu ? 0.05 : 0.15, this.crowdBus]; want.clap = [0, this.crowdBus]; if (this.place === 'sea') want.sea = [0.16, this.fxBus]; if (this.place === 'park' || this.place === 'garden') want.park = [0.05, this.fxBus]; if (this.place === 'city') want.city = [0.22, this.fxBus]; }
    for (const n in this.loops) if (!want[n]) { this.loops[n].s.stop(this.ctx.currentTime + 0.5); this.loops[n].g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); delete this.loops[n]; }
    for (const n in want) if (!this.loops[n]) { const l = this.loop(n, want[n][0], want[n][1]); if (l) this.loops[n] = l; }
  }
  scene(place, menu) { this.place = place; this.menu = menu; this.settle(); if (this.loops.murmur) this.loops.murmur.g.gain.setTargetAtTime(menu ? 0.05 : 0.15, this.ctx.currentTime, 0.6); }
  // k 0..1: from polite to wild.
  applaud(k, { cheer = k > 0.55, seconds = 1.6 + k * 3 } = {}) { if (!this.ctx) return; const l = this.loops.clap, t = this.ctx.currentTime; if (l) { l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0.10 + k * 0.62, t, 0.10); l.g.gain.setTargetAtTime(0, t + seconds, 0.7); } if (cheer) { this.play('cheer', { gain: 0.16 + k * 0.40, bus: this.crowdBus, rate: this.r.range(0.94, 1.06) }); if (k > 0.8) this.play('yeah', { gain: 0.3, delay: 0.35, bus: this.crowdBus }); } }
  gasp(k = 0.5) { this.play('ooh', { gain: 0.12 + k * 0.34, bus: this.crowdBus, rate: this.r.range(0.95, 1.08) }); }
  groan(k = 0.5) { this.play('aww', { gain: 0.12 + k * 0.28, bus: this.crowdBus, rate: this.r.range(0.95, 1.05) }); }
  hush(k) { if (this.loops.murmur && this.ctx) this.loops.murmur.g.gain.setTargetAtTime(0.15 * (1 - k), this.ctx.currentTime, 0.5); }
  slow(on) { if (this.ctx) this.tone.frequency.setTargetAtTime(on ? 900 : 20000, this.ctx.currentTime, on ? 0.10 : 0.16); }
  chord(notes, gain = 0.4, gap = 0.045) { notes.forEach((n, i) => this.play('vib' + n, { gain: gain * 0.6, delay: i * gap, wet: 0.8 })); }
  ui(kind) { if (kind === 'hop') this.any('b-hard', 3, { gain: 0.16, rate: 1.25, wet: 0.1 }); else if (kind === 'go') { this.any('hit', 4, { gain: 0.4, wet: 0.5 }); } else if (kind === 'back') this.any('soft', 2, { gain: 0.24, rate: 0.85 }); else if (kind === 'win') this.chord([72, 76, 79, 84, 88], 0.6, 0.09); else if (kind === 'lose') this.chord([72, 69, 65], 0.4, 0.16); else if (kind === 'good') this.chord([79, 84], 0.35, 0.05); }

  // The umpire uses the device's own voices, and only ones that work without a network.
  say(text) {
    if (!this.s.voice || !this.s.sound || !('speechSynthesis' in window) || !text) return; const S = speechSynthesis; if (!this.voice) { const l = S.getVoices().filter((v) => v.localService && /^en/i.test(v.lang)), good = (v) => (/en.GB/i.test(v.lang) ? 4 : 0) + (/Daniel|Serena|Kate|Oliver|Arthur|Martha/.test(v.name) ? 3 : 0) + (/premium|enhanced/i.test(v.name) ? 2 : 0) - (/Albert|Bad|Bahh|Bells|Boing|Bubbles|Cellos|Fred|Jester|Junior|Kathy|Organ|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley/.test(v.name) ? 9 : 0); l.sort((a, b) => good(b) - good(a)); this.voice = l[0] && good(l[0]) >= 0 ? l[0] : null; } if (!this.voice) return;
    S.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = this.voice; u.lang = this.voice.lang; u.rate = 1.02; u.pitch = 0.96; u.volume = Math.min(1, this.s.sound * 0.9); S.speak(u);
  }
  quiet() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

  music(on) { if (this.musicOn === on) return; this.musicOn = on; if (on) { this.beat = 0; this.next = 0; } this.volumes(); }
  update(dt) {
    if (!this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, r = this.r; if (!this.settled && this.ready) { this.settled = true; this.settle(); }
    if (this.place && this.ready && r.chance(dt * (this.place === 'sea' ? 0.07 : this.place === 'city' ? 0 : 0.35))) this.place === 'sea' ? this.play('gull1', { gain: 0.05, pan: r.range(-1, 1), rate: r.range(0.9, 1.1), wet: 1 }) : this.any('bird', 4, { gain: 0.045, pan: r.range(-1, 1), wet: 1 });
    if (!this.musicOn || !this.buf.vib88 || !this.s.music) return; if (!this.next || this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.1;
    const E = 60 / 126 / 2; // eighth notes; guitar plays the clave, bass the pulse
    while (this.next < c.currentTime + 0.18) {
      const i = this.beat % 16, bar = Math.floor(this.beat / 16) % CHORDS.length, h = CHORDS[bar], round = Math.floor(this.beat / 128), t = this.next + (i % 2 ? 0.012 : 0), P = (n, g, pan = 0, wet = 0.4) => this.play(n, { gain: g * r.range(0.9, 1.08), pan, wet, bus: this.musicBus, at: t });
      if (i % 4 === 0) P('bass' + h.b[i % 8 === 0 ? 0 : 1], 0.62, 0, 0.1); else if (i % 4 === 3) P('bass' + h.b[i % 8 === 3 ? 1 : 0], 0.36, 0, 0.1); P(i % 2 ? 'shaker1' : 'shaker2', i % 4 === 2 ? 0.22 : 0.13, 0.35, 0.1); if ([0, 3, 6, 10, 12].includes(i)) P('rim', 0.13, -0.3, 0.3);
      if ([0, 3, 6, 9, 11, 14].includes(i)) h.g.forEach((n, k) => this.play('gtr' + n, { gain: 0.20 * r.range(0.85, 1.1), pan: -0.18, wet: 0.35, bus: this.musicBus, at: t + k * 0.007 }));
      if (round % 3 !== 0 || bar > 3) { const seed = (bar * 31 + i * 17 + (round % 2) * 7) % 23; if ([0, 5, 7, 11, 13, 16, 19].includes(seed)) P('vib' + h.t[(seed + i) % h.t.length], 0.30, 0.22, 0.9); }
      this.beat++; this.next += E;
    }
  }
}
