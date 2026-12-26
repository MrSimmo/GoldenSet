// Practice: a ball machine at the far end instead of an opponent. Same physics and strokes as a match.
import { COURT, STEP } from './court.js';
import { Match } from './match.js';
import { solveShot } from './shots.js';

export const LESSON = [
  { id: 'hit', need: 3, shot: 'drive', feed: 0.9 }, { id: 'time', need: 3, shot: 'drive', grade: ['perfect', 'good'], feed: 0.9 }, { id: 'aim', need: 3, shot: 'drive', side: true, feed: 0.9 },
  { id: 'slice', need: 2, shot: 'slice', feed: 0.9 }, { id: 'lob', need: 2, shot: 'lob', feed: 0.9 }, { id: 'serve', need: 2, serve: true },
];
export class Drill extends Match {
  // kind: 'targets' | 'lesson'
  constructor(o) { super({ ...o, format: 'set', firstServer: 1 }); this.kind = o.kind; this.score2 = 0; this.combo = 0; this.time0 = 60; this.left = 60; this.stepIndex = 0; this.got = 0; this.feedAt = 0; this.targets = []; this.feeds = 0; }
  startPoint() {
    const h = this.players[0], m = this.players[1], L = this.lesson; h.reset(h.x || 0, h.z); if (!this.feeds) h.reset(0, COURT.L + 0.9); m.reset(0, -15.5);
    if (L && L.serve) { this.score.server = 0; this.score.points = [0, 0]; super.startPoint(false); m.reset(0, -15.5); return; }
    this.serve = { by: 1, second: true, sx: 1, from: 0 }; this.phase = 'live'; this.rally = 5; this.lastHitter = -1; this.bounces = 0; this.touchedNet = false; this.result = null; this.feedAt = this.tick + 70; Object.assign(this.ball, { x: 0, y: 0.8, z: -11.7, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }); this.waiting = true;
    if (this.kind === 'targets' && !this.targets.length) this.newTargets();
  }
  get lesson() { return this.kind === 'lesson' ? LESSON[this.stepIndex] : null; }
  newTargets() { const r = this.rng; this.targets = [0, 1].map((i) => ({ x: (i ? 1 : -1) * r.range(0.9, 3.1), z: -r.range(6.8, 10.6), r: 1.15 })); if (r.chance(0.4)) this.targets[0].z = -r.range(2.4, 4.6); this.emit('targets', { list: this.targets }); }
  step() {
    if (this.kind === 'targets' && this.phase !== 'idle') { this.left -= STEP; if (this.left <= 0) { this.phase = 'idle'; this.emit('done', { score: this.score2 }); return; } }
    if (this.waiting) {
      this.tick++; for (const p of this.players) { if (p.i === 0) { this.controllers[0].update(this, p); this.input(p); p.want = null; p.held = !!p.cmd.shot; if (p.held) p.want = p.cmd.shot; } this.move(p); }
      if (this.tick >= this.feedAt) { this.waiting = false; this.feed(); } return;
    }
    super.step();
  }
  feed() {
    const r = this.rng, hard = this.kind === 'targets' ? Math.min(1, this.feeds / 22) : 0, x = r.range(-1, 1) * (0.9 + 2.2 * hard); this.feeds++; Object.assign(this.ball, { x: 0, y: 0.8, z: -11.7 });
    const v = solveShot(this.ball, { x, z: r.range(7.2, 9.4) }, { speed: 13 + 6 * hard, spin: 170, clear: 0.7 }); Object.assign(this.ball, v); this.rally = 5; this.lastHitter = 1; this.lastHitTick = this.tick; this.bounces = 0; this.path.run(this.ball, this.surface, this.tick); const p = this.players[0]; p.plan = null; p.auto = null; if (p.held) p.pressTick = this.tick; else p.want = null;
    this.emit('feed', { x: 0, z: -11.7, land: this.path.bounce });
  }
  bounce(b, vy) {
    const mine = this.phase === 'live' && this.lastHitter === 0 && this.bounces === 0, hit = this.players[0].lastStroke; super.bounce(b, vy); if (!mine) return;
    const good = !this.result || !(this.result.reason === 'out' || this.result.reason === 'net' || this.result.fault);
    if (this.kind === 'targets') {
      const t = good && this.targets.find((q) => Math.hypot(q.x - b.x, q.z - b.z) < q.r); let gain = 0;
      if (t) { this.combo++; gain = (Math.hypot(t.x - b.x, t.z - b.z) < 0.45 ? 100 : 50) * Math.min(5, this.combo); this.score2 += gain; this.targets = []; this.newTargets(); } else { this.combo = 0; if (good) { gain = 10; this.score2 += 10; } }
      this.emit('scored', { gain, combo: this.combo, target: !!t, x: b.x, z: b.z });
    } else {
      const L = this.lesson; if (!L) return; const ok = good && (L.serve ? hit.stroke === 'serve' : (L.shot === 'drive' ? ['drive', 'flat', 'volley', 'smash'].includes(hit.shot) : L.shot === 'slice' ? ['slice', 'drop', 'dropvolley'].includes(hit.shot) : hit.shot === L.shot) && (!L.grade || L.grade.includes(hit.grade)) && (!L.side || Math.abs(b.x) > 1.6));
      if (ok) this.got++; this.emit('lesson', { ok, step: this.stepIndex, got: this.got, need: L.need }); if (this.got >= L.need) { this.got = 0; this.stepIndex++; if (!this.lesson) { this.phase = 'idle'; this.emit('done', {}); } else this.emit('step', { step: this.stepIndex }); }
    }
    if (this.phase === 'live') { this.phase = 'over'; this.result = { winner: 0, reason: 'winner', rally: 1, where: { x: b.x, z: b.z, by: -1 } }; }
  }
  award(w, reason, where = null) { this.phase = 'over'; this.result = { winner: w, reason, where, happened: [], rally: 1 }; if (w === 1 && this.lastHitter === 1) { this.combo = 0; this.emit('missed'); } }
  next() { this.startPoint(); return true; }
}
