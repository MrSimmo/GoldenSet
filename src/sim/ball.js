// Tennis ball flight: gravity, drag, Magnus lift, net, and a bounce that trades spin for speed.
import { ARENA, BALL_R as R, COURT, STEP, netHeight } from './court.js';

const G = 9.81;
const K = 0.0356;     // 0.5 * air density * cross-section / mass
const CD = 0.53;
const HOLLOW = 0.55;  // moment of inertia / (m r²) for a felt-covered shell

export const makeBall = () => ({ x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 });
export const copyBall = (to, b) => { for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz']) to[k] = b[k]; return to; };
export const speedOf = (b) => Math.hypot(b.vx, b.vy, b.vz);

// Free flight for one step, ignoring everything the ball could hit.
export function fly(b, dt = STEP) {
  const v = speedOf(b), w = Math.hypot(b.wx, b.wy, b.wz);
  let ax = 0, ay = -G, az = 0;
  if (v > 0.01) {
    const d = K * CD * v;
    ax -= d * b.vx; ay -= d * b.vy; az -= d * b.vz;
    if (w > 1) {
      const cl = (R * w) / (2 * R * w + v), m = (K * cl * v) / w;
      ax += m * (b.wy * b.vz - b.wz * b.vy);
      ay += m * (b.wz * b.vx - b.wx * b.vz);
      az += m * (b.wx * b.vy - b.wy * b.vx);
    }
  }
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const decay = 1 - 0.09 * dt;
  b.wx *= decay; b.wy *= decay; b.wz *= decay;
}

// Advances the ball one step. Returns null, or what it touched: 'bounce' | 'cord' | 'net' | 'wall'.
export function stepBall(b, surface, dt = STEP) {
  const ox = b.x, oy = b.y, oz = b.z;
  fly(b, dt);
  let hit = null;

  if ((oz > 0) !== (b.z > 0) && oz !== b.z) {
    const f = oz / (oz - b.z), nx = ox + (b.x - ox) * f, ny = oy + (b.y - oy) * f, top = netHeight(nx);
    if (Math.abs(nx) < COURT.POST && ny < top + R * 0.8) {
      const s = Math.sign(oz) || 1;
      if (ny > top - 0.045) {
        // Net cord: the tape robs pace and lifts the ball over.
        const k = Math.min(1, Math.max(0, (top + R * 0.8 - ny) / 0.07));
        b.vz *= 0.72 - 0.5 * k; b.vx *= 0.8 - 0.3 * k; b.vy = Math.max(b.vy * 0.2, 0) + 0.3 + 1.25 * k;
        b.wx *= 0.3; b.wy *= 0.3; b.wz *= 0.3;
        b.y = Math.max(b.y, top + R);
        hit = 'cord';
      } else {
        b.z = s * 0.05; b.x = nx; b.y = ny;
        b.vz = s * Math.min(1.1, Math.abs(b.vz) * 0.055); b.vx *= 0.12; b.vy *= 0.12;
        b.wx = b.wy = b.wz = 0;
        hit = 'net';
      }
    }
  }

  if (b.y < R && b.vy < 0) {
    const vy = -b.vy;
    b.y = R + (R - b.y) * surface.e;
    b.vy = vy < 0.35 ? 0 : vy * surface.e;
    // Velocity of the felt against the court, and the friction that opposes it.
    const cx = b.vx + b.wz * R, cz = b.vz - b.wx * R, c = Math.hypot(cx, cz);
    if (c > 1e-4) {
      const j = Math.min((c * HOLLOW) / (1 + HOLLOW), surface.mu * (1 + surface.e) * vy) / c;
      const jx = -cx * j, jz = -cz * j;
      b.vx += jx; b.vz += jz;
      b.wx -= jz / (HOLLOW * R); b.wz += jx / (HOLLOW * R);
    }
    hit = 'bounce';
  }
  if (b.y <= R + 0.002 && Math.abs(b.vy) < 0.02) { b.vx *= 1 - 1.1 * dt; b.vz *= 1 - 1.1 * dt; b.y = R; b.vy = 0; if (hit === 'bounce') hit = null; }

  if (Math.abs(b.x) > ARENA.X) { b.x = Math.sign(b.x) * ARENA.X; b.vx *= -0.35; b.vz *= 0.6; b.vy *= 0.6; hit = hit || 'wall'; }
  if (Math.abs(b.z) > ARENA.Z) { b.z = Math.sign(b.z) * ARENA.Z; b.vz *= -0.35; b.vx *= 0.6; b.vy *= 0.6; hit = hit || 'wall'; }
  return hit;
}

// Plays the ball forward with exactly the steps the match will take, so predictions are never wrong.
// Samples are every step: x, y, z, bounces.
export class Path {
  constructor(max = 480) { this.max = max; this.d = new Float32Array(max * 4); this.vy = new Float32Array(max); this.n = 0; this.start = 0; this.bounce = null; this.bounce2 = null; this.net = null; this._b = makeBall(); }
  run(ball, surface, tick, stopAt = 2) {
    const b = copyBall(this._b, ball);
    this.start = tick; this.bounce = this.bounce2 = this.net = null; this.n = 0;
    let bounces = 0;
    for (let i = 0; i < this.max; i++) {
      const hit = stepBall(b, surface);
      if (hit === 'net' || hit === 'cord') this.net = this.net || { type: hit, tick: tick + i + 1, x: b.x, y: b.y };
      if (hit === 'bounce') { bounces++; const e = { tick: tick + i + 1, x: b.x, z: b.z }; if (bounces === 1) this.bounce = e; else if (bounces === 2) this.bounce2 = e; }
      this.d[i * 4] = b.x; this.d[i * 4 + 1] = b.y; this.d[i * 4 + 2] = b.z; this.d[i * 4 + 3] = bounces; this.vy[i] = b.vy;
      this.n = i + 1;
      if (bounces >= stopAt) break;
    }
    return this;
  }
  at(tick, out = {}) {
    const i = Math.max(0, Math.min(this.n - 1, tick - this.start - 1)) * 4;
    out.x = this.d[i]; out.y = this.d[i + 1]; out.z = this.d[i + 2]; out.bounces = this.d[i + 3];
    return out;
  }
}
