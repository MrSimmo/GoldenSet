// Keeps the frame rate up by lowering render resolution. Some devices cap the frame rate (battery saver,
// 50 Hz screens); there a step that does not help is undone and the cap becomes the target.
const FLOOR = 0.55;
export class Governor {
  constructor(gfx) { this.gfx = gfx; this.target = 53; this.ceiling = 1; this.trial = null; this.reset(); }
  reset() { this.sum = 0; this.n = 0; this.good = 0; }
  sample(dt, active) {
    if (!active || dt > 0.25) { this.reset(); return; } // tab switches and loads are not slow frames
    this.sum += dt; this.n++; if (this.sum < 1.2) return; const fps = (this.fps = this.n / this.sum), g = this.gfx, s = g.dynamicScale; this.sum = 0; this.n = 0;
    if (this.trial) { if (fps > this.trial.fps * 1.05) this.trial = null; else if (++this.trial.misses >= 2) { this.target = Math.min(this.target, fps * 0.9); this.ceiling = this.trial.scale; g.setDynamicScale(this.trial.scale); this.trial = null; return; } }
    if (fps < this.target) { this.good = 0; if (s > FLOOR) { this.trial ||= { fps, scale: s, misses: 0 }; g.setDynamicScale(Math.max(FLOOR, s - (fps < 38 ? 0.16 : 0.08))); } } else if (++this.good > 10 && s < this.ceiling - 0.04) { this.good = 0; g.setDynamicScale(Math.min(this.ceiling, s + 0.05)); }
  }
}
