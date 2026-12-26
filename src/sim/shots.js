// Turns "hit it there, like this" into a launch velocity.
import { clamp, lerp, saturate } from '../core/math.js';
import { BALL_R, COURT, STEP, netHeight } from './court.js';
import { fly, makeBall } from './ball.js';

// speed: mean ground speed in m/s from no power to full power. spin: topspin in rad/s (negative is backspin).
// clear: height wanted over the net. side: sidespin, towards the hitter's racket side when positive.
export const SHOTS = {
  drive: { name: 'Drive', speed: [16.5, 25.5], spin: [215, 300], clear: 0.42 },
  flat: { name: 'Flat drive', speed: [25, 30.5], spin: [90, 90], clear: 0.16 },
  slice: { name: 'Slice', speed: [15.5, 19.5], spin: [-190, -240], clear: 0.22 },
  lob: { name: 'Lob', speed: [7.6, 9.4], spin: [60, 170], clear: 2.6 },
  drop: { name: 'Drop shot', speed: [7.6, 9], spin: [-210, -260], clear: 0.24 },
  volley: { name: 'Volley', speed: [15, 23], spin: [-60, -40], clear: 0.14 },
  dropvolley: { name: 'Drop volley', speed: [6.5, 7.5], spin: [-120, -150], clear: 0.2 },
  smash: { name: 'Smash', speed: [27, 36], spin: [40, 60], clear: 0.12 },
  serveFlat: { name: 'Flat serve', speed: [33, 47], spin: [70, 60], clear: 0.08 },
  serveSlice: { name: 'Slice serve', speed: [29, 38], spin: [60, 90], side: 300, clear: 0.12 },
  serveKick: { name: 'Kick serve', speed: [25, 31.5], spin: [330, 400], side: -150, clear: 0.34 },
};

// Where an aim of (-1..1 across, -1..1 short to deep) lands, on the half with z sign `side`.
// `right` is +1 if the hitter's right is +x.
export function aimPoint(shot, ax, ay, side, right, out = {}) {
  const d = (clamp(ay, -1, 1) + 1) / 2;
  let depth, wide;
  if (shot === 'drop' || shot === 'dropvolley') { depth = lerp(1.9, 3.0, d); wide = 3.3; }
  else if (shot === 'lob') { depth = lerp(9.4, 11.1, d); wide = 3.2; }
  else if (shot === 'smash' || shot === 'volley') { depth = lerp(5.2, 10.7, d); wide = 3.65; }
  else { depth = lerp(6.4, 11.05, d); wide = 3.72; }
  out.x = clamp(ax, -1, 1) * wide * right;
  out.z = side * depth;
  return out;
}
export function aimServe(ax, ay, side, sx, right, out = {}) {
  // Across the box from the centre line to the tramline, whichever way the hitter sees it.
  const u = (clamp(ax, -1, 1) * right * sx + 1) / 2;
  out.x = sx * lerp(0.28, COURT.W - 0.3, u);
  out.z = side * lerp(4.6, COURT.SERVICE - 0.32, (clamp(ay, -1, 1) + 1) / 2);
  return out;
}

const probe = makeBall();
const NET = { y: 0, crossed: false };
function flight(from, vx, vy, vz, wx, wy, wz, limit) {
  Object.assign(probe, { x: from.x, y: from.y, z: from.z, vx, vy, vz, wx, wy, wz });
  NET.crossed = false;
  for (let i = 1; i <= limit; i++) {
    const oz = probe.z, oy = probe.y, ox = probe.x, vyOld = probe.vy;
    fly(probe);
    if (!NET.crossed && oz > 0 !== probe.z > 0) { const f = oz / (oz - probe.z); NET.crossed = true; NET.y = oy + (probe.y - oy) * f - netHeight(ox + (probe.x - ox) * f); }
    if (probe.y <= BALL_R && vyOld < 0) {
      const f = (oy - BALL_R) / Math.max(1e-6, oy - probe.y);
      return { x: ox + (probe.x - ox) * f, z: oz + (probe.z - oz) * f, t: (i - 1 + f) * STEP };
    }
  }
  return { x: probe.x, z: probe.z, t: limit * STEP };
}

// Finds the launch that lands on `target`. `speed` is mean ground speed; it is lowered until the
// ball clears the net by `clear`. Returns { vx, vy, vz, wx, wy, wz, T, speed }.
export function solveShot(from, target, { speed, spin = 0, side = 0, clear = 0.2 }) {
  const dx = target.x - from.x, dz = target.z - from.z, dist = Math.hypot(dx, dz) || 1;
  const ux = dx / dist, uz = dz / dist;
  // Topspin axis is up × direction; sidespin is about the vertical.
  const wx = uz * spin, wz = -ux * spin, wy = side;
  let T = dist / speed, r = null;
  for (let pass = 0; pass < 26; pass++) {
    let vx = dx / T, vz = dz / T, vy = (BALL_R - from.y) / T + 0.5 * 9.81 * T;
    for (let k = 0; k < 9; k++) {
      const f = flight(from, vx, vy, vz, wx, wy, wz, Math.ceil((T * 2.2 + 0.5) / STEP));
      const ex = target.x - f.x, ez = target.z - f.z, et = T - f.t;
      if (Math.abs(ex) + Math.abs(ez) < 0.02 && Math.abs(et) < 0.004) break;
      vx += (ex / T) * 0.95; vz += (ez / T) * 0.95; vy += et * 5.2;
    }
    r = { vx, vy, vz, wx, wy, wz, T, speed: Math.hypot(vx, vy, vz) };
    if (!NET.crossed || NET.y >= clear) break;
    T *= 1.055;
  }
  return r;
}

// How a hit turns out. q: 0..1 quality of contact. Errors are angles, so depth, net and width
// mistakes all come from the same cause, as they do with a real racket.
export function disturb(v, q, rng, scale, pull = 0) {
  const m = (1 - q) * (1 - q), sv = (0.0062 + 0.088 * m) * scale, sh = (0.010 + 0.13 * m) * scale;
  // Some mishits come off the frame low and find the net.
  const dump = rng.chance((1 - q) * 0.22) ? rng.range(0.03, 0.12) * Math.min(1, scale) : 0;
  const up = rng.gauss() * sv - dump, turn = rng.gauss() * sh + pull;
  const h = Math.hypot(v.vx, v.vz), s = Math.hypot(h, v.vy);
  const a = Math.atan2(v.vy, h) + up, b = Math.atan2(v.vz, v.vx) + turn;
  v.vx = Math.cos(b) * Math.cos(a) * s; v.vz = Math.sin(b) * Math.cos(a) * s; v.vy = Math.sin(a) * s;
  return v;
}

export function shotParams(shot, power, pace = 1) {
  const s = SHOTS[shot], p = saturate(power);
  return { speed: lerp(s.speed[0], s.speed[1], p) * pace, spin: lerp(s.spin[0], s.spin[1], p), side: s.side || 0, clear: s.clear };
}
