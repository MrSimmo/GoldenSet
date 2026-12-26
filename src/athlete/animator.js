// Brings a player to life from simulation state: planted footwork, authored strokes that are bent so the
// strings really meet the ball, limbs solved with two-bone IK, and hair that follows.
import * as THREE from 'three/webgpu';
import { clamp, damp, dampAngle, lerp, saturate, smoothstep, wrapAngle } from '../core/math.js';
import { B, BONES, GRIP, HAND } from './skeleton.js';
import { HEAD_AT, READY, STANCE, STROKES } from './strokes.js';

const V = (a) => (a ? new THREE.Vector3(...a) : new THREE.Vector3()), Q = () => new THREE.Quaternion(), RAD = Math.PI / 180;
const UP = V([0, 1, 0]), DOWN = V([0, -1, 0]), FWD = V([0, 0, -1]), BACK = V([0, 0, 1]), X = V([1, 0, 0]);
const t0 = V(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), m0 = new THREE.Matrix4(), q0 = Q(), q1 = Q(), q2 = Q(), e0 = new THREE.Euler(0, 0, 0, 'YXZ');

// Rotation that takes the frame (a, b) to (c, d); b and d are made square to a and c.
const fA = V(), fB = V(), fC = V(), mF = new THREE.Matrix4(), mT = new THREE.Matrix4();
function frame(out, a, b) { fA.copy(a).normalize(); fB.copy(b).addScaledVector(fA, -b.dot(fA)); if (fB.lengthSq() < 1e-6) fB.set(fA.y, fA.z, fA.x).addScaledVector(fA, -(fA.y * fA.x + fA.z * fA.y + fA.x * fA.z)); fB.normalize(); fC.crossVectors(fA, fB); return out.makeBasis(fA, fB, fC); }
function align(out, a, b, c, d) { frame(mF, a, b).transpose(); frame(mT, c, d).multiply(mF); return out.setFromRotationMatrix(mT); }

// The racket as the closed hand holds it in the bind pose.
const hu = V(HAND.u), hf = V(HAND.f), hn = V(HAND.n), gripShaft = V().addScaledVector(hu, GRIP.dir[0]).addScaledVector(hf, GRIP.dir[1]), gripFace = hn.clone().negate();
export const gripAt = V().addScaledVector(hu, GRIP.at[0]).addScaledVector(hf, GRIP.at[1]).addScaledVector(hn, GRIP.at[2]);
const sweetAt = gripAt.clone().addScaledVector(gripShaft, HEAD_AT); // middle of the strings from the wrist
export const gripQuat = align(Q(), UP, BACK, gripShaft, gripFace); // racket model (shaft +y, forehand face +z) in hand space

const FIELDS = ['hip', 'chest', 'lean', 'tilt', 'sink', 'push', 'lift'];
const NF = FIELDS.length, SIZE = NF + 3 + 4 + 3 + 1; // numbers, wrist, hand turn, free wrist, holding
function pack(k, flip) {
  const o = new Float32Array(SIZE); FIELDS.forEach((f, i) => { o[i] = k[f]; });
  o.set(k.r, NF);
  const face = V(k.m); if (flip) face.negate();
  align(q0, gripShaft, gripFace, V(k.s), face); o.set([q0.x, q0.y, q0.z, q0.w], NF + 3);
  o.set(k.l === 'on' ? [0, 0, 0] : k.l, NF + 7); o[NF + 10] = k.l === 'on' ? 1 : 0;
  return o;
}
const READY_POSE = pack(READY);
const LIB = Object.fromEntries(Object.entries(STROKES).map(([n, s]) => {
  const keys = s.keys.map((k) => ({ t: k.t, p: pack(k, s.flip) }));
  keys.push({ t: Math.max(s.out + 0.02, keys[keys.length - 1].t + 0.2), p: READY_POSE.slice() });
  for (let i = 0; i < keys.length; i++) {
    const a = keys[i].p, prev = i && keys[i - 1].p;
    // Same half of the quaternion sphere throughout, so interpolation takes the short way.
    if (prev && a[NF + 3] * prev[NF + 3] + a[NF + 4] * prev[NF + 4] + a[NF + 5] * prev[NF + 5] + a[NF + 6] * prev[NF + 6] < 0) for (let k = 3; k < 7; k++) a[NF + k] *= -1;
    if (a[NF + 10] && prev && !prev[NF + 10]) a.set(prev.subarray(NF + 7, NF + 10), NF + 7);
  }
  for (let i = keys.length - 2; i >= 0; i--) if (keys[i].p[NF + 10]) keys[i].p.set(keys[i + 1].p.subarray(NF + 7, NF + 10), NF + 7);
  return [n, { ...s, keys }];
}));
// Cubic through the keys, with real time spacing so fast phases stay fast.
function samplePose(name, t, out) {
  const k = LIB[name].keys; let i = 0;
  if (t <= k[0].t) { out.set(k[0].p); return out; }
  while (i < k.length - 2 && t > k[i + 1].t) i++;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)], h = c.t - b.t, u = saturate((t - b.t) / h), u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = 3 * u2 - 2 * u3, h11 = u3 - u2, w1 = c.t - a.t || 1, w2 = d.t - b.t || 1;
  for (let n = 0; n < SIZE; n++) { const mb = ((c.p[n] - a.p[n]) / w1) * h * 0.85, mc = ((d.p[n] - b.p[n]) / w2) * h * 0.85; out[n] = h00 * b.p[n] + h10 * mb + h01 * c.p[n] + h11 * mc; }
  return out;
}

// Between-point moods, as offsets in time. Same fields as strokes.
const MOODS = {
  idle: (t) => ({ ...READY, lean: 4, sink: 0.015 + 0.004 * Math.sin(t * 2.1), r: [0.24, 0.90, -0.16], s: [-0.10, -0.62, -0.78], m: [0.95, 0.1, 0], l: [-0.25, 0.86, -0.06], hip: 6 * Math.sin(t * 0.5), chest: 9 * Math.sin(t * 0.5 + 0.4) }),
  bounce: (t) => ({ ...READY, hip: -48, chest: -58, lean: 22, sink: 0.05, r: [0.20, 0.96, -0.30], s: [0.18, 0.10, -0.97], m: [0.95, 0.1, 0], l: [-0.10, 0.88 + 0.05 * Math.cos(t * 9.2), -0.40] }),
  pump: (t) => { const k = Math.exp(-t * 0.9), b = Math.sin(t * 13) * k; return { ...READY, hip: 16, chest: 26, lean: 14 - 6 * b, tilt: -4, sink: 0.12 + 0.03 * b, r: [0.34, 0.96, -0.10], s: [0.25, -0.35, -0.90], m: [0.9, 0.2, 0], l: [-0.24, 1.22 + 0.09 * b, -0.36] }; },
  roar: (t) => { const k = smoothstep(0, 0.35, t), s = Math.sin(t * 7) * 0.03; return { ...READY, hip: 0, chest: 4 * Math.sin(t * 3), lean: -12 * k, sink: 0.02 + s, r: [0.42, lerp(1.0, 1.98, k) + s, -0.12], s: [0.15, 0.95, -0.1], m: [0.3, 0, -0.95], l: [-0.44, lerp(1.0, 1.96, k) - s, -0.12] }; },
  slump: (t) => ({ ...READY, hip: 4, chest: 8 * Math.sin(t * 0.8), lean: 27, sink: 0.05, r: [0.30, 0.84, -0.14], s: [0.05, -0.88, -0.46], m: [0.95, 0.1, 0], l: [-0.20, 1.00, -0.02] }),
  shrug: (t) => { const k = Math.sin(Math.min(1, t / 0.9) * Math.PI); return { ...READY, lean: -2, sink: 0.02, hip: 0, chest: 10 * Math.sin(t), r: [0.44, 0.96 + 0.10 * k, -0.16], s: [0.55, 0.10, -0.82], m: [0.2, 0.95, 0], l: [-0.46, 0.96 + 0.12 * k, -0.18] }; },
  wave: (t) => ({ ...READY, lean: 0, sink: 0.01, hip: 14 * Math.sin(t * 0.7), chest: 22 * Math.sin(t * 0.7), r: [0.30, 0.92, -0.14], s: [0.0, -0.5, -0.86], m: [0.95, 0.1, 0], l: [-0.34 + 0.09 * Math.sin(t * 7), 1.90, -0.10] }),
  hold: (t) => ({ ...READY, lean: -2, tilt: 2, sink: 0.012 + 0.004 * Math.sin(t * 1.7), hip: 12, chest: 7 + 2 * Math.sin(t * 0.8), r: [0.33, 1.02, -0.20], s: [0.40, 0.91, 0.06], m: [0.25, -0.05, -0.96], l: [-0.27, 0.99, -0.03] }),
};

export class Animator {
  constructor(athlete, racket, { left = false } = {}) {
    this.a = athlete; this.bones = athlete.bones; this.bind = Object.fromEntries(Object.entries(athlete.bind).map(([k, v]) => [k, V(v)])); this.racket = racket;
    this.mirror = left ? -1 : 1; this.scale = athlete.scale;
    athlete.root.scale.set(this.scale * this.mirror, this.scale, this.scale);
    athlete.root.add(racket);
    const L = (p, q) => this.bind[p].distanceTo(this.bind[q]);
    this.len = { ua: L('armR', 'foreR'), fa: L('foreR', 'handR'), th: L('thighR', 'shinR'), sh: L('shinR', 'footR') };
    this.hipH = this.bind.hips.y; this.k = this.bind.armR.y / 1.452; // how this body compares with the one the poses were written for
    this.pose = READY_POSE.slice(); this.tmp = new Float32Array(SIZE); this.zero = new Float32Array(SIZE); this.base = READY_POSE.slice();
    this.feet = [0, 1].map((i) => ({ x: 0, z: 0, yaw: 0, fx: 0, fz: 0, fyaw: 0, y: 0, pitch: 0, t: 1, dur: 0.2, side: i ? 1 : -1, tx: 0, tz: 0, tyaw: 0 }));
    this.phase = 0; this.w = 0; this.hipYaw = 0; this.lean = V(); this.lv = V(); this.gaze = V(); this.headYaw = 0; this.headPitch = 0; this.hop = 1; this.time = Math.random() * 10; this.blink = 2; this.moving = 0;
    this.hair = [1, 2, 3].map(() => ({ p: V(), v: V(), init: false })); this.off = V(); this.mood = null; this.moodT = 0; this.q = Object.fromEntries(BONES.map((n) => [n, Q()])); this.p = Object.fromEntries(BONES.map((n) => [n, V()]));
    this.steps = []; this.stroke = null; this.sweet = V(); this.moodW = 0;
  }
  place(x, z, yaw) { for (const f of this.feet) { f.x = x + f.side * 0.2 * Math.cos(yaw); f.z = z - f.side * 0.2 * Math.sin(yaw); f.yaw = yaw; f.t = 1; f.y = 0; } this.w = 0; this.stroke = null; this.lv.set(0, 0, 0); this.lean.set(0, 0, 0); for (const h of this.hair) h.init = false; this.mood = null; this.off.set(0, 0, 0); this.hipYaw = 0; }
  split() { if (this.hop >= 1) this.hop = 0; }
  // stroke: { name, tc: seconds from now to contact, at: [x,y,z] contact in world space }
  setMood(name) { if (this.mood !== name) { this.mood = name; this.moodT = 0; } }

  // s: { x, z, vx, vz, yaw } in world space. ball: world position to watch. Returns nothing; writes bones.
  update(dt, s, stroke, ball) {
    const S = this.scale, M = this.mirror, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw); this.time += dt; this.moodT += dt; this.steps.length = 0;
    const toLocal = (out, x, y, z) => { const dx = x - s.x, dz = z - s.z; return out.set(((dx * cy - dz * sy) / S) * M, y / S, (dx * sy + dz * cy) / S); };
    const vel = t0.set((s.vx * cy - s.vz * sy) * M, 0, s.vx * sy + s.vz * cy).divideScalar(S), speed = vel.length();
    const acc = t1.copy(vel).sub(this.lv).divideScalar(Math.max(dt, 1e-3)); this.lv.copy(vel);
    this.lean.x = damp(this.lean.x, clamp(acc.x * 0.012 + vel.x * 0.018, -0.24, 0.24), 9, dt); this.lean.z = damp(this.lean.z, clamp(acc.z * 0.012 + vel.z * 0.020, -0.24, 0.24), 9, dt);
    this.moving = damp(this.moving, smoothstep(0.35, 1.6, speed), 12, dt);

    // Base pose: ready, a mood, or running with the arms.
    const base = this.base, mv = this.moving, run = smoothstep(2.2, 4.8, speed);
    let ready = READY_POSE; if (this.mood && MOODS[this.mood]) ready = pack(MOODS[this.mood](this.moodT));
    { let d = 0; for (let k = 3; k < 7; k++) d += base[NF + k] * ready[NF + k]; if (d < 0) for (let k = 3; k < 7; k++) ready[NF + k] *= -1; }
    const rate = 1 - Math.exp(-(this.mood ? 9 : 13) * dt); for (let i = 0; i < SIZE; i++) base[i] += (ready[i] - base[i]) * rate;
    const P = this.pose; P.set(base);
    if (!this.mood) P[4] += 0.012 * Math.sin(this.time * 5.2) * (1 - mv);
    const pump = Math.sin(this.phase * Math.PI * 2), fwd = saturate(-vel.z / 3) * run + run * 0.5;
    if (run > 0.01) {
      const k = run * 0.85; P[0] *= 1 - k; P[1] = lerp(P[1], this.hipYaw / RAD * 0.45 + pump * 12, k); P[2] = lerp(P[2], 15, k);
      const c = Math.cos(this.hipYaw * 0.6), n = Math.sin(this.hipYaw * 0.6), swing = pump * 0.15;
      P[NF] = lerp(P[NF], 0.30 * c - 0.16 * n, k); P[NF + 1] = lerp(P[NF + 1], 1.08 + 0.05 * pump, k); P[NF + 2] = lerp(P[NF + 2], -0.16 - 0.30 * n + swing, k);
      P[NF + 7] = lerp(P[NF + 7] || -0.2, -0.31 * c, k); P[NF + 8] = lerp(P[NF + 8] || 1, 1.08 - 0.06 * pump, k); P[NF + 9] = lerp(P[NF + 9] || -0.3, -0.12 + 0.30 * n * 0.5 - swing * 1.4, k); P[NF + 10] = lerp(P[NF + 10], 0, saturate(k * 1.5));
    }

    // Stroke pose on top.
    let stance = STANCE.ready, tc = 9; const off = this.off; let reachW = 0;
    if (stroke) {
      const lib = LIB[stroke.name]; tc = stroke.tc; const tau = -tc;
      if (this.stroke !== stroke.id) { this.stroke = stroke.id; this.strokeRate = clamp(1.6 / Math.max(0.12, tc), 5.5, 16); }
      const fade = 1 - smoothstep(lib.out - 0.22, lib.out + 0.06, tau);
      // However late the swing began, it is fully in charge by contact.
      this.w = tau > 0 ? 1 : Math.max(damp(this.w, 1, this.strokeRate, dt), smoothstep(-0.17, -0.015, tau)); const w = Math.min(this.w, fade) * (tau > lib.out + 0.06 ? 0 : 1);
      if (tau > lib.out) this.w = 0;
      stance = w > 0.15 && tau < 0.30 ? STANCE[lib.stance] : STANCE.ready;
      const T = samplePose(stroke.name, tau, this.tmp), at = toLocal(t2, ...stroke.at);
      // The keys were written for a ball at `lib.at`. Follow higher and lower ones, then shift the swing
      // by whatever is left, so that at contact the strings are exactly on the ball.
      const dy = clamp(at.y - lib.at[1] * this.k, -0.75, 0.75), fit = (K) => { K[NF] *= this.k; K[NF + 1] = K[NF + 1] * this.k + dy * K[6] * 0.86; K[NF + 2] *= this.k; K[NF + 7] *= this.k; K[NF + 8] *= this.k; K[NF + 9] *= this.k; };
      const Z = samplePose(stroke.name, 0, this.zero); fit(Z); fit(T);
      if (stroke.name !== 'serve' && stroke.name !== 'smash') T[4] += clamp(-dy * 0.34, -0.10, 0.22) * smoothstep(-0.5, -0.1, tau) * (1 - smoothstep(0.1, 0.4, tau));
      q0.set(Z[NF + 3], Z[NF + 4], Z[NF + 5], Z[NF + 6]).normalize(); const head = t3.copy(sweetAt).applyQuaternion(q0).add(t4.set(Z[NF], Z[NF + 1], Z[NF + 2]));
      reachW = Math.exp(-((tau / (tau < 0 ? 0.24 : 0.15)) ** 2)); off.copy(at).sub(head); if (off.length() > 1.2) off.setLength(1.2);
      let d = 0; for (let k = 3; k < 7; k++) d += P[NF + k] * T[NF + k]; if (d < 0) for (let k = 3; k < 7; k++) T[NF + k] *= -1;
      for (let i = 0; i < SIZE; i++) P[i] += (T[i] - P[i]) * w;
      this.sw = w;
    } else { this.w = 0; this.sw = 0; this.stroke = null; this.off.multiplyScalar(Math.exp(-10 * dt)); }
    const W = reachW * this.sw;

    this.footwork(dt, s, vel, speed, stance, stroke && LIB[stroke.name].plant && tc > 0.10);

    // ---- body ----
    const q = this.q, p = this.p, bd = this.bind;
    let hopY = 0; if (this.hop < 1) { this.hop = Math.min(1, this.hop + dt / 0.34); hopY = Math.sin(this.hop * Math.PI) * 0.085 - Math.sin(saturate(this.hop * 2.4) * Math.PI) * 0.02; }
    const wantYaw = this.sw > 0.05 ? P[0] * RAD : 0, runYaw = speed > 1.8 ? clamp(Math.atan2(-vel.x, -vel.z), -1.25, 1.25) * run * (vel.z > 1.5 ? -0.3 : 1) : 0;
    this.hipYaw = dampAngle(this.hipYaw, lerp(runYaw, wantYaw, this.sw), lerp(11, 40, this.sw), dt);
    const hy = this.hipYaw + (1 - this.sw) * P[0] * RAD * (this.mood ? 1 : 0), reach = t4.copy(off).multiplyScalar(W);
    const bob = mv * (Math.cos(this.phase * Math.PI * 4) * 0.026 * (0.4 + run)) - run * 0.03;
    const hips = p.hips.set(reach.x * 0.42 - this.lean.x * 0.10, this.hipH - P[4] * this.k + bob + hopY - Math.min(0.24, Math.hypot(reach.x, reach.z) * 0.26), P[5] * this.k + reach.z * 0.42);
    // Serves and smashes leave the ground by whatever the arm alone cannot reach.
    let jump = 0; if (stroke && (stroke.name === 'serve' || stroke.name === 'smash') && W > 0.01) { const high = this.pose[NF + 1] + off.y, shoulder = this.hipH - P[4] * this.k + (bd.armR.y - bd.hips.y) + 0.05; jump = clamp(high - shoulder - (this.len.ua + this.len.fa) * 0.74, 0, 0.55) * W; }
    // Never stretch the legs past their length.
    for (const f of this.feet) { toLocal(t2, f.x, 0, f.z); const dx = t2.x - hips.x - f.side * 0.09, dz = t2.z - hips.z, flat = dx * dx + dz * dz, L = (this.len.th + this.len.sh) * 0.995; if (f.t >= 1 && flat < L * L) { const top = Math.sqrt(L * L - flat) + 0.088 + (this.hipH - bd.thighR.y) + (f.pitch < 0 ? 0.08 : 0.055); hips.y = Math.min(hips.y, Math.max(top, 0.5)); } }
    hips.y += jump; hopY += jump;
    e0.set(-(P[2] * 0.35 * RAD) - this.lean.z * -0.55, hy, -P[3] * 0.4 * RAD - this.lean.x * 0.5 + pump * mv * 0.05); q.hips.setFromEuler(e0);
    const chestYaw = lerp(P[1] * RAD, P[1] * RAD, 1); e0.set(-(P[2] * RAD) + this.lean.z * 0.75 + clamp(reach.z * 0.55, -0.4, 0.4) - Math.max(0, -reach.y) * 0.4 + 0.008 * Math.sin(this.time * 1.9), chestYaw, -P[3] * RAD - this.lean.x * 0.75 - clamp(reach.x * 0.50, -0.45, 0.45)); q.chest.setFromEuler(e0);
    q.spine.copy(q.hips).slerp(q.chest, 0.5);
    const child = (n, par, from = par) => p[n].copy(bd[n]).sub(bd[par]).applyQuaternion(q[from]).add(p[par]);
    child('spine', 'hips'); child('chest', 'spine'); child('neck', 'chest');
    // Eyes and head follow the ball.
    const look = ball ? toLocal(t2, ball.x, ball.y, ball.z) : t2.set(0, 1.4, -8); look.sub(t3.copy(p.neck).add(t1.set(0, 0.14, 0)));
    const yaw = Math.atan2(-look.x, -look.z), pit = Math.atan2(look.y, Math.hypot(look.x, look.z)), chestY = P[1] * RAD, contact = Math.exp(-((tc / 0.12) ** 2)) * this.sw;
    this.headYaw = dampAngle(this.headYaw, chestY + clamp(wrapAngle(yaw - chestY), -1.25, 1.25), 14, dt); this.headPitch = damp(this.headPitch, clamp(pit - contact * 0.12, -0.75, 0.9) + (this.mood === 'slump' ? -0.45 : 0), 12, dt);
    e0.set(this.headPitch * 0.85, this.headYaw, -this.lean.x * 0.3); q.head.setFromEuler(e0); q.neck.copy(q.chest).slerp(q.head, 0.5); child('head', 'neck');
    const u = this.a.material.userData.u; this.gaze.set(clamp(wrapAngle(this.headYaw - yaw), -0.5, 0.5), clamp(pit - this.headPitch * 0.85, -0.35, 0.35), 0); u.gaze.value.set(-this.gaze.x * -1, this.gaze.y);
    this.blink -= dt; if (this.blink < 0) this.blink = 1.6 + Math.random() * 3.4; u.blink.value = this.blink < 0.13 && tc > 0.2 ? Math.sin((this.blink / 0.13) * Math.PI) : 0;

    // ---- arms ----
    const rw = t2.set(P[NF], P[NF + 1], P[NF + 2]); if (!stroke || this.sw < 0.99) rw.multiplyScalar(lerp(this.k, 1, this.sw));
    // Hands move with the hips when the pose is not tied to a ball.
    rw.y += (hopY + bob * 0.6) * (1 - this.sw); rw.add(reach);
    q.handR.set(P[NF + 3], P[NF + 4], P[NF + 5], P[NF + 6]).normalize();
    const wish = VW.copy(rw); this.arm('R', rw);
    // Near contact, whatever the arm cannot reach is made up by leaning the whole upper body in.
    if (W > 0.05) { const short = wish.clone().sub(p.handR); if (short.lengthSq() > 1e-4) { short.multiplyScalar(W); if (short.length() > 0.42) short.setLength(0.42); for (const n of ['hips', 'spine', 'chest', 'neck', 'head']) p[n].add(short); this.arm('R', wish); } }
    const onR = P[NF + 10], shaft = t3.copy(gripShaft).applyQuaternion(q.handR);
    const lw = t4.set(P[NF + 7], P[NF + 8], P[NF + 9]); if (!stroke || this.sw < 0.99) lw.multiplyScalar(lerp(this.k, 1, this.sw)); lw.y += (hopY + bob * 0.6) * (1 - this.sw);
    if (onR > 0.01) { // second hand on the grip for backhands, at the throat when waiting
      const gripPt = t1.copy(gripAt).applyQuaternion(q.handR).add(p.handR).addScaledVector(shaft, stroke && this.sw > 0.3 && LIB[stroke.name].flip && stroke.name === 'back' ? 0.105 : 0.24);
      const palm = t0.copy(gripFace).applyQuaternion(q.handR); if (!(stroke && LIB[stroke.name].flip)) palm.negate();
      // The left palm faces the other side of the racket from the right one.
      gripPt.addScaledVector(palm, stroke && this.sw > 0.3 ? -0.045 : 0.05).addScaledVector(shaft, -0.03); lw.lerp(gripPt, onR);
    }
    this.arm('L', lw, onR, shaft);

    // ---- legs ----
    for (const f of this.feet) this.leg(f, toLocal, s.yaw, cy, sy, hopY);
    this.tail(dt, s, cy, sy, S);

    for (let i = 0; i < BONES.length; i++) { const b = this.bones[i], n = BONES[i]; b.position.copy(p[n]); b.quaternion.copy(q[n]); }
    this.racket.position.copy(gripAt).applyQuaternion(q.handR).add(p.handR); this.racket.quaternion.copy(q.handR).multiply(gripQuat);
    this.a.root.position.set(s.x, 0, s.z); this.a.root.rotation.y = s.yaw;
    this.sweet.copy(sweetAt).applyQuaternion(q.handR).add(p.handR);
  }

  footwork(dt, s, vel, speed, stance, planted) {
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), M = this.mirror, S = this.scale, run = smoothstep(2.0, 4.5, speed);
    const T = lerp(0.52, 0.44, saturate(speed / 6)), duty = lerp(0.60, 0.36, saturate(speed / 6)), going = speed > 0.55 && !planted;
    if (going) this.phase = (this.phase + dt / T) % 1;
    const wide = lerp(1, 0.55, run * saturate(Math.abs(vel.z) / (Math.abs(vel.x) + 0.1))), heading = run * clamp(Math.atan2(-vel.x, -vel.z), -1.2, 1.2) * (vel.z > 1.5 ? 0 : 1);
    this.feet.forEach((f, i) => {
      const st = f.side > 0 ? stance.R : stance.L;
      const home = (ahead) => { // where this foot belongs, `ahead` seconds from now
        const hx = st[0] * wide * M * S, hz = st[1] * S; return [s.x + hx * cy + hz * sy + s.vx * ahead, s.z - hx * sy + hz * cy + s.vz * ahead];
      }, yaw = s.yaw + (st[2] * RAD * (1 - run) + heading) * M;
      if (going) {
        const ph = (this.phase + i * 0.5) % 1;
        if (ph < duty) { if (f.t < 1) { f.t = 1; f.x = f.tx; f.z = f.tz; f.yaw = f.tyaw; this.steps.push({ x: f.x, z: f.z, speed, side: f.side, yaw: f.yaw }); } f.y = 0; f.pitch = -0.55 * smoothstep(0.55, 1, ph / duty) * (0.35 + run); return; }
        const u = (ph - duty) / (1 - duty), left = (1 - u) * (1 - duty) * T;
        if (f.t >= 1) { f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; }
        f.t = Math.min(0.999, u); const [hx, hz] = home(left + duty * T * 0.5); f.tx = hx; f.tz = hz; f.tyaw = yaw;
        const e = smoothstep(0, 1, u); f.x = lerp(f.fx, hx, e); f.z = lerp(f.fz, hz, e); f.yaw = f.fyaw + wrapAngle(yaw - f.fyaw) * e;
        f.y = Math.sin(u * Math.PI) * lerp(0.05, 0.20, run) + Math.sin(Math.min(1, u * 1.8) * Math.PI) * 0.10 * run; f.pitch = lerp(-0.9, 0.32, smoothstep(0.1, 0.85, u)) * (0.3 + 0.7 * run);
        return;
      }
      // Standing: step only when a foot is out of place, one at a time.
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / f.dur); const [hx, hz] = home(0); if (f.t < 0.7) { f.tx = hx; f.tz = hz; f.tyaw = yaw; }
        const e = smoothstep(0, 1, f.t); f.x = lerp(f.fx, f.tx, e); f.z = lerp(f.fz, f.tz, e); f.yaw = f.fyaw + wrapAngle(f.tyaw - f.fyaw) * e; f.y = Math.sin(f.t * Math.PI) * 0.055; f.pitch = Math.sin(f.t * Math.PI) * -0.25;
        if (f.t >= 1) this.steps.push({ x: f.x, z: f.z, speed: 0.5, side: f.side, yaw: f.yaw });
        return;
      }
      f.y = damp(f.y, 0, 20, dt); f.pitch = damp(f.pitch, 0, 14, dt);
      const [hx, hz] = home(0), gap = Math.hypot(hx - f.x, hz - f.z), other = this.feet[1 - i];
      if ((gap > 0.10 || Math.abs(wrapAngle(yaw - f.yaw)) > 0.45) && (other.t >= 1 || other.t > 0.75) && !planted) { f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.tx = hx; f.tz = hz; f.tyaw = yaw; f.t = 0; f.dur = clamp(0.13 + gap * 0.12, 0.13, 0.26); }
    });
    // Through a serve the back foot comes up onto its toe and swings into the court.
    if (planted) for (const f of this.feet) { if (f.t < 1) f.t = 1; f.y = damp(f.y, 0, 15, dt); f.pitch = damp(f.pitch, this.pose[4] < 0 ? -0.8 : f.side > 0 ? -0.35 : -0.08, 12, dt); }
  }

  leg(f, toLocal, yaw, cy, sy, hopY) {
    const R = f.side > 0, n = R ? 'R' : 'L', q = this.q, p = this.p, bd = this.bind, side = f.side;
    const hip = p['thigh' + n].copy(bd['thigh' + n]).sub(bd.hips).applyQuaternion(q.hips).add(p.hips);
    const fy = wrapAngle(f.yaw - yaw) * this.mirror, pitch = f.pitch, foot = toLocal(t0, f.x, 0, f.z); foot.y = f.y + hopY;
    // Pitch about the ball of the foot, so a raised heel keeps the toe down.
    e0.set(pitch, fy, 0); const fq = q['foot' + n].setFromEuler(e0), ball = t1.set(0, 0.03, -0.136), ank = t3.set(0, 0.088, 0);
    if (pitch < 0) { ank.sub(ball).applyQuaternion(fq); e0.set(0, fy, 0); ball.applyEuler(e0); ank.add(ball); } else ank.applyQuaternion(fq);
    ank.add(foot); e0.set(pitch < 0 ? 0 : pitch, fy, 0); const tq = q['toe' + n].setFromEuler(e0);
    const { th, sh } = this.len, d = t2.copy(ank).sub(hip); let L = d.length(); const max = (th + sh) * 0.999; if (L > max) { ank.copy(hip).addScaledVector(d, max / L); L = max; }
    d.normalize(); const knee = t4.set(-Math.sin(fy) * 0.8 + side * 0.18 - Math.sin(this.hipYaw) * 0.4, 0.1, -Math.cos(fy) * 0.8 - Math.cos(this.hipYaw) * 0.4); knee.addScaledVector(d, -knee.dot(d)).normalize();
    const ca = clamp((th * th + L * L - sh * sh) / (2 * th * L), -1, 1), a = Math.acos(ca), kp = p['shin' + n].copy(hip).addScaledVector(d, Math.cos(a) * th).addScaledVector(knee, Math.sin(a) * th);
    knee.negate(); align(q['thigh' + n], DOWN, BACK, t1.copy(kp).sub(hip), knee); align(q['shin' + n], DOWN, BACK, t1.copy(ank).sub(kp), knee);
    p['foot' + n].copy(ank); p['toe' + n].copy(bd['toe' + n]).sub(bd['foot' + n]).applyQuaternion(fq).add(ank);
  }

  arm(n, wrist, on = 0, shaft = null) {
    const R = n === 'R', side = R ? 1 : -1, q = this.q, p = this.p, bd = this.bind, { ua, fa } = this.len, w = wrist === t2 || wrist === t4 ? wrist : t2.copy(wrist);
    const clav = p['clav' + n].copy(bd['clav' + n]).sub(bd.chest).applyQuaternion(q.chest).add(p.chest);
    const sh = V0.copy(bd['arm' + n]).sub(bd['clav' + n]).applyQuaternion(q.chest).add(clav);
    // The shoulder girdle rises and rolls forward to help the arm reach.
    const to = V1.copy(w).sub(sh), far = to.length(), local = V2.copy(to).applyQuaternion(q1.copy(q.chest).invert()).divideScalar(far || 1), over = saturate((far - (ua + fa) * 0.80) / 0.25);
    e0.set(0, clamp(-local.z, -0.3, 1) * side * 0.38 * (0.4 + over), side * (saturate(local.y + 0.15) * 0.55 + 0.06)); q['clav' + n].copy(q.chest).multiply(q1.setFromEuler(e0));
    p['arm' + n].copy(bd['arm' + n]).sub(bd['clav' + n]).applyQuaternion(q['clav' + n]).add(clav); sh.copy(p['arm' + n]);
    const d = to.copy(w).sub(sh); let L = d.length(); const max = (ua + fa) * 0.998, min = Math.abs(ua - fa) + 0.05;
    if (L > max) { w.copy(sh).addScaledVector(d, max / L); L = max; } else if (L < min) L = min; d.normalize();
    // Elbows hang down and out; when the hand is high they point out to the side.
    const high = saturate(local.y * 1.3 + 0.2), pole = V3.set(side * lerp(0.45, 0.95, high), lerp(-0.85, -0.30, high), lerp(0.42, 0.45, high)).applyQuaternion(q.chest); pole.addScaledVector(d, -pole.dot(d)).normalize();
    const a = Math.acos(clamp((ua * ua + L * L - fa * fa) / (2 * ua * L), -1, 1)), el = p['fore' + n].copy(sh).addScaledVector(d, Math.cos(a) * ua).addScaledVector(pole, Math.sin(a) * ua);
    p['armT' + n].copy(sh); p['hand' + n].copy(w);
    const bu = R ? hu : BU_L, up = V4.copy(el).sub(sh).normalize(), lo = V5.copy(w).sub(el).normalize(); pole.negate();
    align(q['armT' + n], bu, FWD, up, pole); align(q['fore' + n], bu, FWD, lo, pole);
    q['arm' + n].setFromUnitVectors(V6.copy(bu).applyQuaternion(q['clav' + n]), up).multiply(q['clav' + n]);
    const hq = q['hand' + n];
    if (!R) { // free hand: in line with the forearm, turned to the racket when it holds it
      hq.copy(q.foreL); if (on > 0.02) { const palm = V6.copy(gripFace).applyQuaternion(q.handR).negate(); if (this.sw > 0.3) palm.negate(); align(q2, BU_L, BN_L, V7.copy(lo).addScaledVector(shaft, 0.35).normalize(), palm); hq.slerp(q2, on); }
    }
    // Spread the wrist's turn along the forearm.
    const ft = q['foreT' + n], rel = q1.copy(q['fore' + n]).invert().multiply(hq), pr = rel.x * bu.x + rel.y * bu.y + rel.z * bu.z, tw = q2.set(bu.x * pr, bu.y * pr, bu.z * pr, rel.w); if (tw.lengthSq() < 1e-6) tw.identity(); tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
    ft.copy(q['fore' + n]).multiply(q0.identity().slerp(tw, 0.6)); p['foreT' + n].copy(el).addScaledVector(lo, fa * 0.45);
  }

  // Ponytail or braid: three weights on strings, in world space so running and turning throw them about.
  tail(dt, s, cy, sy, S) {
    const q = this.q, p = this.p, bd = this.bind, names = ['hair1', 'hair2', 'hair3'], M = this.mirror, step = Math.min(dt, 1 / 30);
    const world = (v) => v.set(s.x + (v.x * M * cy + v.z * sy) * S, v.y * S, s.z + (-v.x * M * sy + v.z * cy) * S), local = (v) => { const dx = v.x - s.x, dz = v.z - s.z; return v.set(((dx * cy - dz * sy) / S) * M, v.y / S, (dx * sy + dz * cy) / S); };
    p.hair1.copy(bd.hair1).sub(bd.head).applyQuaternion(q.head).add(p.head);
    let prevP = p.hair1; const ends = [bd.hair2, bd.hair3, END3.copy(bd.hair3).add(t0.set(0, -0.13, 0))];
    for (let i = 0; i < 3; i++) {
      const h = this.hair[i], a = i ? names[i] : 'hair1', restDir = t1.copy(ends[i]).sub(bd[names[i]]), len = restDir.length(), rest = t2.copy(restDir).applyQuaternion(i ? q[names[i - 1]] : q.head).add(prevP);
      if (!h.init) { h.p.copy(rest); world(h.p); h.v.set(0, 0, 0); h.init = true; }
      world(rest); h.v.addScaledVector(t3.copy(rest).sub(h.p), (i ? 60 : 110) * step); h.v.y -= 7 * step; h.v.multiplyScalar(Math.exp(-5.5 * step)); h.p.addScaledVector(h.v, step);
      const e = local(t3.copy(h.p)), dir = e.sub(prevP).normalize();
      // Keep it off the back of the neck.
      if (dir.z < 0.08) { dir.z = 0.08; dir.normalize(); }
      q[a].setFromUnitVectors(t4.copy(restDir).normalize().applyQuaternion(q.head), dir).multiply(q.head);
      const end = t0.copy(prevP).addScaledVector(dir, len); if (i < 2) p[names[i + 1]].copy(end); h.p.copy(end); world(h.p); prevP = i < 2 ? p[names[i + 1]] : end;
    }
  }
}
const VW = V(), V0 = V(), V1 = V(), V2 = V(), V3 = V(), V4 = V(), V5 = V(), V6 = V(), V7 = V(), END3 = V(), BU_L = V([-HAND.u[0], HAND.u[1], 0]), BN_L = V([HAND.n[0], -HAND.n[1], 0]);
export { B };
