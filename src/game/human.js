// Turns the player's input into the same commands the computer uses, with help in getting to the ball.
import { COURT, STEP } from '../sim/court.js';
import { homeSpot } from '../sim/ai.js';

export class Human {
  constructor(input, { autorun = true } = {}) { this.input = input; this.autorun = autorun; this.seen = -1; this.read = 0; }
  update(m, p) {
    const s = this.input, c = p.cmd, own = Math.hypot(s.mx, s.my) > 0.12;
    c.shot = s.shot; c.ax = s.ax; c.ay = s.ay; c.golden = s.golden; c.mx = own ? s.mx * p.right : 0; c.mz = own ? -s.my * p.side : 0;
    if (m.phase === 'ready') { c.mx = s.mx * p.right * 0.02; return; }
    if (own || !this.autorun || m.phase !== 'live' || p.plan) return;
    if (m.lastHitTick !== this.seen) { this.seen = m.lastHitTick; this.read = m.tick + Math.round(0.16 / STEP); }
    let x, z, cap = 0.95;
    if (m.incoming(p)) {
      if (m.tick < this.read) return; if (m.tick % 6 === 0 || !p.auto) p.auto = p.findContact(m.path, m.tick, { serve: m.rally === 1, minLead: 0.05 }) || p.auto;
      if (p.auto) { x = p.auto.rx; z = p.auto.rz; } else { const b = m.path.at(m.tick + 70); x = b.x; z = p.side * Math.max(2, Math.abs(b.z)); }
    } else { const near = Math.abs(p.z) < 6, h = homeSpot(p, m.path.bounce ? m.path.bounce.x : m.ball.x, near ? 3.6 : COURT.L + 0.9); x = h.x; z = h.z; cap = 0.75; }
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < 0.05) return; const v = cap * Math.min(1, d / 0.7); c.mx = (dx / d) * v; c.mz = (dz / d) * v;
  }
}
