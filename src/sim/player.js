// One athlete's body in the simulation: running, choosing where to meet the ball, and timing.
import { clamp, saturate, lerp } from '../core/math.js';
import { COURT, STEP } from './court.js';

// How far beyond a comfortable stance a player can still lunge and touch the ball.
export const LUNGE = 0.85;
const ACCEL = 12.5;
// The timing ring closes this long before contact, which hides input and display lag.
export const LEAD = 0.1;
export const TOSS = 0.95;

export const GRADES = {
  perfect: { q: 1, label: 'Perfect' }, good: { q: 0.84, label: 'Good' }, steady: { q: 0.7, label: '' },
  early: { q: 0.6, label: 'Early' }, late: { q: 0.56, label: 'Late' },
};
// err: seconds from the ideal release, negative when early. window: half-width of "perfect".
export function gradeOf(err, window) {
  const a = Math.abs(err);
  if (a <= window) return 'perfect';
  if (a <= window * 2.5) return 'good';
  if (err < -0.3) return 'steady'; // A tap: the swing times itself, safe but plain.
  return err < 0 ? 'early' : 'late';
}

const travel = (d, v) => { const ramp = (v * v) / (2 * ACCEL); return d < ramp ? Math.sqrt((2 * d) / ACCEL) : v / ACCEL + (d - ramp) / v; };

export class Player {
  constructor(index, spec) {
    this.i = index; this.side = index === 0 ? 1 : -1;
    this.right = this.side; // +1 when the player's right is +x
    this.spec = spec; this.hand = spec.left ? -1 : 1;
    const s = spec.stats;
    this.vmax = lerp(4.5, 5.9, s.speed);
    this.focus = 0; this.golden = false;
    this.cmd = { mx: 0, mz: 0, shot: null, ax: 0, ay: 0.3, golden: false };
    this.reset(0, this.side * 13);
  }
  reset(x, z) {
    this.x = x; this.z = z; this.vx = this.vz = 0;
    this.want = null; this.held = false; this.prevShot = null; this.pressTick = -1; this.releaseTick = -1;
    this.plan = null; this.auto = null; this.hitTick = -999; this.lastStroke = null; this.sliding = false; this.golden = false;
    this.cmd.shot = null; this.cmd.mx = this.cmd.mz = 0;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }

  // Accelerates towards a wanted velocity, braking only as hard as the surface allows.
  drive(wx, wz, surface, dt = STEP) {
    const dx = wx - this.vx, dz = wz - this.vz, d = Math.hypot(dx, dz);
    const braking = wx * this.vx + wz * this.vz < this.vx * this.vx + this.vz * this.vz - 0.5;
    const a = (braking ? surface.stop : ACCEL) * dt, k = d > a ? a / d : 1;
    this.sliding = braking && surface.stop < 15 && this.speed > 2.2 && d > 1.5;
    this.vx += dx * k; this.vz += dz * k;
    this.x = clamp(this.x + this.vx * dt, -8.6, 8.6);
    const z = this.z + this.vz * dt, near = 0.9;
    this.z = this.side * clamp(z * this.side, near, 17.4);
  }
  runTo(tx, tz, surface, cap = 1) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 0.015) return this.drive(0, 0, surface);
    const v = Math.min(this.vmax * surface.run * cap, Math.sqrt(2 * surface.stop * 0.8 * d), d / STEP);
    this.drive((dx / d) * v, (dz / d) * v, surface);
  }

  // Best place and moment to meet the ball on `path`. Returns null if nothing is reachable.
  // leave: balls that will land out are left alone. box: a serve, which has to bounce first.
  findContact(path, tick, { serve = false, minLead = 0.2, volley = true } = {}) {
    let best = null;
    const v = this.vmax * 0.97, first = Math.max(tick + Math.ceil(minLead / STEP), path.start + 1);
    for (let t = first; t < path.start + path.n; t += 2) {
      const i = (t - path.start - 1) * 4, x = path.d[i], y = path.d[i + 1], z = path.d[i + 2] * this.side, b = path.d[i + 3];
      if (z < 0.35 || b > 1 || y < 0.1 || y > 2.95 || z > 17) continue;
      if (b === 0 && (serve || !volley)) continue;
      const time = (t - tick) * STEP, vy = path.vy[i / 4];
      for (const stroke of y > 2.05 ? ['smash'] : ['fore', 'back']) {
        const lat = stroke === 'fore' ? 0.80 : stroke === 'back' ? -0.68 : 0.22;
        const fwd = b === 0 ? 0.55 : stroke === 'smash' ? 0.35 : 0.42;
        const rx = x - this.right * this.hand * lat, rz = this.side * (z + fwd);
        const d = Math.hypot(rx - this.x, rz - this.z);
        const spare = time - travel(Math.max(0, d - 0.12), v);
        const miss = spare < 0 ? Math.min(d, -spare * v) : 0;
        if (miss > LUNGE * 0.92) continue;
        let c = miss * 2.6 + time * 0.55 + d * 0.10;
        if (stroke === 'smash') c += 0.15 + Math.abs(y - 2.5) * 0.8 + (b === 1 ? 0.2 : 0);
        else c += Math.abs(y - (b === 0 ? 1.25 : 0.95)) * 0.95 + Math.max(0, y - 1.5) * 1.3 + Math.max(0, 0.4 - y) * 1.5;
        if (stroke === 'back') c += 0.12;
        // Volleys belong near the net. From the baseline it is better to let the ball bounce.
        if (b === 0) c += stroke === 'smash' ? Math.max(0, z - 9) * 0.3 : Math.max(0, z - 5.5) * 0.55;
        else if (vy > 0) c += 0.05;
        if (z > COURT.L + 2.6) c += (z - COURT.L - 2.6) * 0.25;
        if (!best || c < best.cost) best = { tick: t, x, y, z: path.d[i + 2], rx, rz, stroke, bounces: b, miss, cost: c };
      }
    }
    return best;
  }

  planned(tick) { return !!this.plan && tick <= this.plan.tick; }
  // 0..1 wind-up so far.
  charge(tick, from) { return saturate(((tick - Math.max(this.pressTick, from)) * STEP) / 0.7); }
}
