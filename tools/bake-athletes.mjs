// Sculpts the players and writes assets/data/{body-m,body-f,<player>}.bin. Every garment and body part
// is a signed distance field, meshed, given occlusion and skinned to the skeleton.
//   node tools/bake-athletes.mjs [name …]     only those files
// File (gzip): Uint32 vertices n, Uint32 indices k, then byte planes, because neighbouring vertices differ little:
//   position (±2.2 m, 14 bit) as x, y, z differences, low bytes then high bytes; normal as two octahedral bytes,
//   differences; occlusion; part; four skin indices; four skin weights; index differences, low then high bytes.
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Noise, lerp, saturate, smoothstep } from '../src/core/math.js';
import { B, BIND, BODY, GRIP, HAND, PART } from '../src/athlete/skeleton.js';
import { LOOKS } from '../src/athlete/looks.js';
import { axis, ball, box, cap, ell, mesh, mirror, segT, smax, smin } from './sdf.mjs';

const N = new Noise(11), n3 = (x, y, z) => N.n3(x, y, z), len = Math.hypot, D = Math.SQRT1_2;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (x, y, z, d) => x * d[0] + y * d[1] + z * d[2];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// Distance to the nearest of a jittered lattice of points: the bumps of curls.
function cells(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let m = 9;
  for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const a = ix + i, b = iy + j, c = iz + k;
    m = Math.min(m, len(a + 0.5 + 0.4 * N.h(a, b, c) - x, b + 0.5 + 0.4 * N.h(a + 31, b, c) - y, c + 0.5 + 0.4 * N.h(a, b + 57, c) - z));
  }
  return m;
}

// ---------- body ----------
function bodyParts(type) {
  const f = type === 'f', o = BODY[type], j = BIND[type], hip = o.hip, sh = o.sh, A = j.armR, F = j.foreR, H = j.handR, T = j.thighR, K = j.shinR, an = j.footR;
  const U = [D, -D, 0];
  const s = f ? { ua: [0.040, 0.031], bi: 0.031, fa: [0.033, 0.0225], fb: 0.0315, delt: 0.049, th: [0.084, 0.053], quad: 0.056, knee: 0.046, calf: 0.040, shin: [0.041, 0.031] }
    : { ua: [0.048, 0.037], bi: 0.039, fa: [0.039, 0.027], fb: 0.038, delt: 0.060, th: [0.086, 0.056], quad: 0.062, knee: 0.051, calf: 0.045, shin: [0.045, 0.034] };

  const torso = (x, y, z) => {
    let d;
    if (f) {
      d = ell(x, y, z, 0, sh - 0.135, 0.006, 0.124, 0.170, 0.092);
      d = smin(d, ell(x, y, z, 0.050, sh - 0.152, -0.050, 0.060, 0.058, 0.052), 0.035);
      d = smin(d, ell(x, y, z, 0.055, sh - 0.14, 0.048, 0.062, 0.12, 0.042), 0.05);
      d = smin(d, ball(x, y, z, A[0] - 0.004, A[1], A[2], 0.048), 0.05);
      d = smin(d, cap(x, y, z, [0.012, sh + 0.062, 0.022], [A[0] - 0.02, sh + 0.018, 0.012], 0.036, 0.028), 0.045);
      d = smin(d, ell(x, y, z, 0, hip + 0.140, 0.002, 0.104, 0.14, 0.076), 0.075);
      d = smin(d, ell(x, y, z, 0, hip + 0.015, 0.006, 0.146, 0.11, 0.100), 0.075);
    } else {
      d = ell(x, y, z, 0, sh - 0.145, 0.006, 0.150, 0.192, 0.106);
      d = smin(d, ell(x, y, z, 0.066, sh - 0.112, -0.062, 0.074, 0.056, 0.044), 0.035);
      d = smin(d, ell(x, y, z, 0.074, sh - 0.15, 0.056, 0.078, 0.135, 0.050), 0.05);
      d = smin(d, ball(x, y, z, A[0], A[1], A[2], 0.057), 0.06);
      d = smin(d, cap(x, y, z, [0.014, sh + 0.075, 0.024], [A[0] - 0.02, sh + 0.022, 0.012], 0.046, 0.034), 0.05);
      d = smin(d, ell(x, y, z, 0, hip + 0.140, 0.002, 0.128, 0.15, 0.090), 0.08);
      d = smin(d, ell(x, y, z, 0, hip + 0.015, 0.006, 0.146, 0.11, 0.104), 0.07);
    }
    return smin(d, ball(x, y, z, 0.064, hip - 0.035, 0.048, f ? 0.086 : 0.080), 0.05);
  };
  const arm = (x, y, z) => {
    let d = cap(x, y, z, A, F, s.ua[0], s.ua[1]);
    d = smin(d, cap(x, y, z, add(add(A, U, 0.10), [0, 0, -0.013]), add(add(A, U, o.ua * 0.72), [0, 0, -0.012]), s.bi, s.bi * 0.82), 0.02);
    d = smin(d, cap(x, y, z, add(add(A, U, 0.07), [0.004, 0.004, 0.014]), add(add(A, U, o.ua * 0.62), [0, 0, 0.012]), s.bi, s.bi * 0.75), 0.02);
    d = smin(d, ball(x, y, z, A[0] + 0.012, A[1] - 0.006, A[2], s.delt), 0.03);
    d = smin(d, cap(x, y, z, F, H, s.fa[0], s.fa[1]), 0.03);
    d = smin(d, cap(x, y, z, add(add(F, U, 0.03), [0.006, 0.006, -0.006]), add(add(F, U, o.fa * 0.42), [0.003, 0.003, -0.003]), s.fb, s.fb * 0.84), 0.022);
    return d;
  };
  const leg = (x, y, z) => {
    let d = cap(x, y, z, T, K, s.th[0], s.th[1]);
    d = smin(d, cap(x, y, z, add(T, [0.004, -0.06, -0.026]), add(K, [0, 0.095, -0.016]), s.quad, s.quad * 0.74), 0.035);
    d = smin(d, cap(x, y, z, add(T, [0, -0.05, 0.026]), add(K, [0, 0.10, 0.014]), s.quad * 0.96, s.quad * 0.70), 0.035);
    d = smin(d, ball(x, y, z, K[0], K[1] + 0.004, K[2] - 0.002, s.knee * 0.97), 0.06);
    d = smin(d, ell(x, y, z, K[0], K[1] + 0.012, K[2] - 0.040, 0.025, 0.031, 0.017), 0.02);
    d = smin(d, cap(x, y, z, add(K, [0, -0.03, -0.004]), [an[0], an[1] + 0.03, an[2] - 0.004], s.shin[0], s.shin[1]), 0.05);
    d = smin(d, cap(x, y, z, add(K, [-0.010, -0.105, 0.022]), add(K, [-0.004, -0.21, 0.016]), s.calf * 0.94, s.calf * 0.66), 0.05);
    d = smin(d, cap(x, y, z, add(K, [0.010, -0.095, 0.020]), add(K, [0.007, -0.19, 0.014]), s.calf * 0.86, s.calf * 0.6), 0.05);
    return d;
  };
  const along = (x, y, z) => (x - A[0]) * D - (y - A[1]) * D;
  const armR = (x, y, z) => { const s = along(x, y, z); return len(x - A[0] - s * D, y - A[1] + s * D, z - A[2]); };

  // A cloth tube is dished at its opening so the limb seems to come out of it.
  const parts = [];
  const put = (id, fn, lo, hi, h, w, fine) => parts.push({ id, fn, lo, hi, h, w, fine });
  const fold = (x, y, z, k) => 0.0034 * k * n3(x * 13, y * 6, z * 13) + 0.0022 * k * n3(x * 27 + y * 16, y * 13, z * 27);

  // Bare arms, neck and (for the vest) shoulders.
  const armSkin = mirror((x, y, z) => { const d = arm(x, y, z), a = along(x, y, z); return smax(d, a - o.ua - o.fa - 0.006, 0.006); });
  const upperF = (x, y, z) => {
    let d = smin(torso(x, y, z), arm(x, y, z), 0.03);
    d = smin(d, cap(x, y, z, [0, sh - 0.01, 0.026], [0, sh + 0.13, 0.012], 0.050, 0.043), 0.035);
    d = smin(d, cap(x, y, z, [0.012, sh + 0.014, -0.036], [0.105, sh + 0.026, -0.010], 0.0085, 0.010), 0.030); // collarbone
    return d;
  };
  put('skin', f ? mirror((x, y, z) => {
    const d = upperF(x, y, z);
    return smax(smax(d, along(x, y, z) - o.ua - o.fa - 0.006, 0.006), Math.max(sh - 0.105 - y, y - sh - 0.115) - Math.max(0, along(x, y, z)) * 3, 0.004);
  }) : (x, y, z) => {
    const ax = Math.abs(x);
    let d = Math.max(armSkin(x, y, z), 0.075 - along(ax, y, z));
    let n = cap(x, y, z, [0, sh - 0.04, 0.026], [0, sh + 0.13, 0.012], 0.060, 0.052);
    n = smin(n, smax(torso(ax, y, z), len(x, (z + 0.004) * (z < 0 ? 0.86 : 1.05)) - 0.088, 0.01), 0.025);
    return Math.min(d, Math.max(n, y - sh - 0.115, sh - 0.09 - y));
  }, [-0.62, sh - 0.46, -0.13], [0.62, sh + 0.125, 0.13], f ? 0.0112 : 0.0118, 'upper');

  const collarR = f ? 0.066 : 0.071;
  // Opening at the neck. It has a floor, so it never cuts down into the body of the shirt.
  const neckHole = (x, y, z) => {
    const front = saturate(-z / 0.06), floorY = sh + (f ? 0.030 - 0.062 * front - 0.012 * saturate(z / 0.06) : -0.02 - 0.05 * front);
    return smax(len(x, (z + 0.004) * (z < 0 ? 0.86 : 1.05)) - collarR + (f ? 0.004 : 0), floorY - y, 0.02);
  };
  const hem = f ? hip + 0.055 : hip - 0.045;
  const shirt = mirror((x, y, z) => {
    let d = f ? (y > sh - 0.16 ? Math.min(torso(x, y, z), upperF(x, y, z)) : torso(x, y, z)) - 0.0085 : torso(x, y, z) - 0.0135;
    // Cloth hangs from the chest instead of following the waist.
    const rx = f ? 0.126 : 0.158, rz = f ? 0.096 : 0.122, k = len(x / rx, (z - 0.004) / rz);
    d = smin(d, smax((k - 1) * rz, y - (sh - 0.20), 0.05), 0.06);
    d = smax(d, -neckHole(x, y, z), 0.008);
    if (!f) {
      const a = along(x, y, z), r = armR(x, y, z);
      let sl = smax(r - lerp(0.070, 0.074, saturate(a / 0.17)), -0.02 - a, 0.03);
      sl = smax(sl, a - 0.172, 0.006);
      sl = smax(sl, -Math.max(r - 0.066 * saturate((a - 0.115) / 0.057), 0.115 - a), 0.004);
      d = smin(smax(d, Math.min(a - 0.06, x - 0.150, y - sh + 0.17), 0.03), sl, 0.045);
    } else {
      // Arm holes: a disc at the shoulder, never reaching the ribs in front or behind.
      d = smax(d, 0.082 - len(x - A[0] - 0.030, y - A[1] - 0.012, (z - A[2]) * 0.62), 0.012);
      d = smax(d, Math.min(along(x, y, z) + 0.012, x - 0.105, y - sh + 0.24), 0.010);
    }
    d = smax(d, hem - y + 0.006 * n3(x * 9, 0, z * 9), 0.008);
    const calm = smoothstep(sh + 0.02, sh - 0.10, y);
    return d + fold(x, y, z, 0.5 + 1.0 * calm * smoothstep(sh - 0.12, hip + 0.05, y));
  });
  put('shirt', shirt, [-0.36, hem - 0.03, -0.17], [0.36, sh + 0.10, 0.18], 0.0118, 'shirt');
  if (!f) put('trim', (x, y, z) => { // ribbed collar, lying on the shirt
    const r = len(x, (z + 0.004) * (z < 0 ? 0.86 : 1.05)) - collarR;
    return Math.max(smax(Math.abs(torso(Math.abs(x), y, z) - 0.0140) - 0.0030, Math.abs(r - 0.0055) - 0.0100, 0.004), sh - 0.10 - y) - 0.0022;
  }, [-0.12, sh - 0.08, -0.13], [0.12, sh + 0.12, 0.11], 0.0062, 'shirt');

  if (!f) {
    const hemY = hip - 0.265;
    put('shorts', mirror((x, y, z) => {
      let d = smin(ell(x, y, z, 0, hip + 0.03, 0.006, 0.152, 0.11, 0.112), ball(x, y, z, 0.064, hip - 0.035, 0.050, 0.090), 0.05) - 0.006;
      const t = saturate((hip - y) / 0.27), cx = T[0] + 0.012 + 0.012 * t, r = len(x - cx, (z - 0.002) * 0.93);
      d = smin(d, smax(r - lerp(0.096, 0.110, t), y - hip, 0.04), 0.028);
      d = smax(d, hemY + 0.02 * (x - cx) - y, 0.006);
      d = smax(d, -Math.max(r - 0.102 * saturate((hemY + 0.07 - y) / 0.07), y - hemY - 0.07), 0.004);
      d = smax(d, y - hip - 0.105, 0.01);
      return d + fold(x, y, z, 1.3);
    }), [-0.25, hemY - 0.03, -0.16], [0.25, hip + 0.13, 0.17], 0.0120, 'legs');
  } else {
    const top = hip + 0.115, hemY = hip - 0.185;
    put('shorts', (x, y, z) => { // pleated skirt
      const t = saturate((top - y) / (top - hemY)), th = Math.atan2(z, x), fl = t * t * 0.55 + t * 0.45;
      const rx = lerp(0.112, 0.226, fl), rz = lerp(0.086, 0.196, fl), k = len(x / rx, (z - 0.006) / rz);
      let d = (k - 1) * Math.min(rx, rz) * 0.86;
      d += (0.0105 * t + 0.001) * (Math.abs(((th / Math.PI) * 13) % 1 + (th < 0 ? 1 : 0) - 0.5) * 2 - 0.6);
      d = smin(d, smax(torso(Math.abs(x), y, z) - 0.010, hip - 0.07 - y, 0.05), 0.03);
      d = smax(d, hemY + 0.006 * Math.sin(th * 13) - y, 0.005);
      d = smax(d, -Math.max((k - 1) * rz * 0.86 + 0.019 - 0.02 * saturate((hemY + 0.04 - y) / 0.04) + saturate((y - hemY - 0.05) / 0.12) * 0.2, y - hemY - 0.17), 0.003);
      return smax(d, y - top, 0.008);
    }, [-0.28, hemY - 0.03, -0.26], [0.28, top + 0.03, 0.27], 0.0098, 'skirt');
    put('under', mirror((x, y, z) => { let d = smin(leg(x, y, z), ell(x, y, z, 0, hip - 0.045, 0.006, 0.120, 0.055, 0.086), 0.04) - 0.004; d = smax(d, hip - 0.215 - y, 0.004); return smax(d, y - hip + 0.108, 0.01); }), [-0.22, hip - 0.25, -0.15], [0.22, hip - 0.02, 0.16], 0.0130, 'legs');
  }
  const cut = f ? hip - 0.195 : hip - 0.215, sock = f ? 0.165 : 0.212;
  put('skin', mirror((x, y, z) => smax(smax(leg(x, y, z), y - cut, 0.004), sock - 0.02 - y, 0.004)), [-0.22, sock - 0.04, -0.13], [0.22, cut + 0.02, 0.14], 0.0118, 'legs');
  put('sock', mirror((x, y, z) => {
    let d = leg(x, y, z) - 0.0052 - 0.0012 * Math.sin(Math.atan2(z - an[2], x - an[0]) * 24) * smoothstep(sock - 0.09, sock - 0.05, y);
    d = smin(d, cap(x, y, z, [an[0], an[1] + 0.03, an[2]], [an[0], an[1] - 0.02, an[2] - 0.02], 0.037, 0.036), 0.03);
    d -= 0.0022 * smoothstep(0.012, 0.004, Math.abs(y - sock + 0.018));
    return smax(smax(d, y - sock, 0.004), 0.075 - y, 0.01);
  }), [-0.20, 0.05, -0.08], [0.20, sock + 0.02, 0.10], 0.0098, 'legs');

  // Shoes, longer than the foot: heel at +0.085, toe at -0.215.
  const cx0 = an[0] + 0.006, L = 1.0;
  const last = (x, z, g) => { // outline of the sole seen from above
    const u = saturate((0.085 - z) / 0.30), w = lerp(lerp(0.031, 0.036, smoothstep(0, 0.25, u)), 0.047, smoothstep(0.30, 0.72, u)) * (1 - 0.0 * u), c = cx0 + 0.005 * Math.sin(u * 3.0) - 0.004;
    return cap(x, 0, z, [c, 0, 0.085 - w * 0.95], [c - 0.002, 0, -0.215 + 0.040], w * 0 + 0.0, 0.0) - w - g;
  };
  put('shoe', mirror((x, y, z) => {
    const u = saturate((0.085 - z) / 0.30), topY = lerp(0.108, 0.058, smoothstep(0.36, 0.86, u)) - 0.012 * smoothstep(0.86, 1, u);
    let d = smax(last(x, z, -0.004) + Math.max(0, y - 0.03) * lerp(0.28, 0.62, u), y - topY, 0.030);
    d = smin(d, smax(cap(x, y, z, [an[0], 0.115, an[2] + 0.004], [an[0], 0.06, an[2] - 0.012], 0.044, 0.046), y - 0.118 - 0.10 * (z - 0.02), 0.012), 0.022);
    d = smax(d, -cap(x, y, z, [an[0], 0.160, an[2] + 0.004], [an[0], 0.108, an[2] - 0.002], 0.036, 0.024), 0.006); // opening
    d = smin(d, smax(cap(x, y, z, [cx0, 0.128, -0.030], [cx0, 0.066, -0.118], 0.021, 0.024), y - 0.140, 0.006), 0.008); // tongue
    d -= 0.0022 * smoothstep(0.004, 0.0, Math.abs(u - 0.80 - 0.25 * Math.abs(x - cx0)) - 0.002) * smoothstep(0.02, 0.03, y);
    return smax(d, 0.026 - y, 0.004);
  }), [-0.20, 0.01, -0.235], [0.20, 0.16, 0.115], 0.0086, 'legs');
  put('sole', mirror((x, y, z) => {
    const u = saturate((0.085 - z) / 0.30), lift = 0.014 * smoothstep(0.80, 1, u) + 0.006 * smoothstep(0.10, 0, u), top = lerp(0.036, 0.028, u) + lift;
    let d = smax(last(x, z, 0.003), Math.abs(y - (top + lift) / 2) - (top - lift) / 2, 0.007);
    d += 0.0022 * smoothstep(0.003, 0.0, Math.abs(y - 0.016 - lift)); // foxing line
    return d;
  }), [-0.20, -0.01, -0.235], [0.20, 0.06, 0.115], 0.0082, 'legs');
  put('lace', mirror((x, y, z) => {
    let d = 1; for (let i = 0; i < 5; i++) { const t = i / 4, zz = lerp(-0.040, -0.112, t), yy = lerp(0.129, 0.083, t); d = Math.min(d, cap(x, y, z, [cx0 - 0.021, yy - 0.004, zz], [cx0 + 0.021, yy - 0.004, zz - 0.004], 0.0036)); }
    return d - 0.0008;
  }), [-0.16, 0.06, -0.13], [0.16, 0.15, -0.02], 0.0056, 'legs');

  // Right hand closed on the racket handle; the left hand open and easy.
  const local = (x, y, z) => { const px = x - H[0], py = y - H[1], pz = z - H[2]; return [dot(px, py, pz, HAND.u), dot(px, py, pz, HAND.f), dot(px, py, pz, HAND.n)]; };
  const k = f ? 0.90 : 1, G = GRIP.dir, P = GRIP.at;
  put('skin', (x, y, z) => {
    const [u0, v0, w0] = local(x, y, z), u = u0 / k, v = v0 / k, w = w0 / k;
    // Position along the handle, and around it.
    const s = (u - P[0]) * G[0] + (v - P[1]) * G[1], qx = (u - P[0]) * G[1] - (v - P[1]) * G[0], qz = w - P[2];
    let d = box(u, v, w, 0.046, 0.002, 0.004, 0.044, 0.038, 0.016, 0.015);
    d = smin(d, cap(u, v, w, [-0.02, 0, 0.0], [0.03, 0, 0.002], 0.025, 0.027), 0.02);
    const a = Math.atan2(qz, qx), rr = len(qx, qz);
    for (let i = 0; i < 4; i++) {
      const c = -0.034 + i * 0.0205, R = 0.0262 - 0.0008 * Math.abs(i - 1.5), tube = 0.0098 - (i === 0 ? 0.0012 : 0);
      // Fingers run from the back of the hand round the far side to the palm.
      const lo = -2.35, hi = 1.75, ac = Math.max(lo, Math.min(hi, a)), dx = qx - Math.cos(ac) * R, dz = qz - Math.sin(ac) * R;
      let e = len(s - c, dx, dz) - tube * (1 + 0.10 * Math.cos((ac + 0.2) * 3.2));
      d = smin(d, e, 0.0048);
    }
    d = smin(d, cap(u, v, w, [0.020, 0.030, -0.004], [0.046, 0.046, -0.020], 0.0145, 0.0125), 0.012);
    d = smin(d, cap(u, v, w, [0.046, 0.046, -0.020], [0.074, 0.040, -0.046], 0.0118, 0.0098), 0.006);
    // The handle itself is a separate mesh: leave room for it.
    return smax(d, 0.0150 - rr, 0.002) * k;
  }, [H[0] - 0.05, H[1] - 0.17, -0.09], [H[0] + 0.15, H[1] + 0.07, 0.07], 0.0062, 'handR');
  const FING = [[-0.030, 0.90], [-0.010, 1.0], [0.011, 0.97], [0.031, 0.80]];
  put('skin', (x, y, z) => {
    const [u0, v0, w0] = local(-x, y, z), u = u0 / k, v = v0 / k, w = w0 / k;
    let d = box(u, v, w, 0.044, 0.002, 0.0, 0.043, 0.038, 0.0145, 0.0135);
    d = smin(d, cap(u, v, w, [-0.02, 0, 0.0], [0.03, 0, 0], 0.025, 0.026), 0.02);
    for (const [vf, l] of FING) { // fingers curl further towards the little finger
      const c = 0.55 - vf * 6, p0 = [0.084 + 0.004 * l, -vf, 0.001], p1 = add(p0, [Math.cos(c * 0.5) * 0.036 * l, -vf * 0.10, -Math.sin(c * 0.5) * 0.036 * l]), p2 = add(p1, [Math.cos(c * 1.3) * 0.025 * l, 0, -Math.sin(c * 1.3) * 0.025 * l]), p3 = add(p2, [Math.cos(c * 1.9) * 0.019 * l, 0, -Math.sin(c * 1.9) * 0.019 * l]);
      d = smin(d, Math.min(cap(u, v, w, p0, p1, 0.0100, 0.0088), cap(u, v, w, p1, p2, 0.0088, 0.0080), cap(u, v, w, p2, p3, 0.0080, 0.0068)), 0.006);
    }
    d = smin(d, cap(u, v, w, [0.016, 0.026, -0.006], [0.052, 0.052, -0.016], 0.0150, 0.0115), 0.012);
    d = smin(d, cap(u, v, w, [0.052, 0.052, -0.016], [0.082, 0.058, -0.028], 0.0110, 0.0088), 0.005);
    return d * k;
  }, [-H[0] - 0.20, H[1] - 0.20, -0.10], [-H[0] + 0.05, H[1] + 0.07, 0.07], 0.0062, 'handL');

  const wrist = (side) => (x, y, z) => { const a = along(side * x, y, z) - o.ua - o.fa, r = armR(side * x, y, z + 0.004); return smax(Math.abs(r - 0.0325 * k) - 0.0055, Math.abs(a + 0.052) - 0.034, 0.007) + 0.0008 * n3(x * 90, y * 90, z * 90); };
  put('band', wrist(1), [H[0] - 0.13, H[1] - 0.02, -0.06], [H[0] + 0.02, H[1] + 0.13, 0.07], 0.0062, 'arm');
  put('band', wrist(-1), [-H[0] - 0.02, H[1] - 0.02, -0.06], [-H[0] + 0.13, H[1] + 0.13, 0.07], 0.0062, 'arm');
  return parts;
}

// ---------- head ----------
function headParts(id) {
  const look = LOOKS[id], j = BIND[look.body], c = look.face, HC = [0, j.head[1] + 0.075, -0.004], fem = look.body === 'f';
  const at = (fn) => (x, y, z) => fn(x, y - HC[1], z - HC[2]);
  const jw = c.jaw * (fem ? 0.95 : 1), EY = [0.0318, 0.002, -0.0735], er = 0.0158 * Math.sqrt(c.eye);
  const cran = (x, y, z, g = 0) => ell(x, y, z, 0, 0.030, 0.014, 0.0775 + g, 0.0880 + g, 0.0965 + g);
  const face = (x, y, z) => {
    let d = cran(x, y, z);
    d = smin(d, ell(x, y, z, 0, -0.030, -0.022, 0.0640 * lerp(1, jw, 0.6), 0.078, 0.0665), 0.045);
    d = smin(d, ell(x, y, z, 0, -0.066, -0.030, 0.0500 * jw, 0.044, 0.0535), 0.035);
    d = smin(d, ball(x, y, z, 0.0450 * jw, -0.060, 0.000, 0.0235), 0.032);
    d = smin(d, ell(x, y, z, 0, -0.1010, -0.0630, 0.0225 * c.chin, 0.0170, 0.0170 * c.chin), 0.026);
    d = smin(d, ell(x, y, z, 0.0400, -0.0200, -0.0610, 0.0250 * c.cheek, 0.0180, 0.0210 * c.cheek), 0.024);
    d = smin(d, ell(x, y, z, 0.0270, 0.0240, -0.0800, 0.0290, 0.0085, 0.0120), 0.018);
    d = smax(d, -ell(x, y, z, EY[0], EY[1] - 0.001, -0.1010, 0.0215, 0.0150, 0.0205), 0.016);
    // Nose
    const nl = c.noseL, nw = c.noseW, tip = [0, -0.0300 * nl, -0.0930 - 0.0170 * nl];
    d = smin(d, cap(x, y, z, [0, 0.0140, -0.0830], tip, 0.0072, 0.0098), 0.012);
    d = smin(d, ell(x, y, z, 0, tip[1] - 0.0010, tip[2] + 0.0005, 0.0112 * nw, 0.0098, 0.0100), 0.008);
    d = smin(d, ell(x, y, z, 0.0112 * nw, tip[1] - 0.0045, tip[2] + 0.0125, 0.0078, 0.0070, 0.0100), 0.006);
    d = smax(d, -ell(x, y, z, 0.0062 * nw, tip[1] - 0.0120, tip[2] + 0.0075, 0.0030, 0.0040, 0.0046), 0.003);
    // Mouth
    d = smin(d, ell(x, y, z, 0, -0.0600, -0.0725, 0.0360, 0.0260, 0.0190), 0.022);
    const up = 0.0058 * saturate(x / 0.031) ** 1.7, lf = Math.sqrt(c.lips); // corners turn up
    d = smin(d, cap(x, y - up, z, [0.0045, -0.0556, -0.0925], [0.0285, -0.0608, -0.0775], 0.0045 * lf, 0.0024), 0.005);
    d = smin(d, cap(x, y - up, z, [0, -0.0682, -0.0905], [0.0245, -0.0640, -0.0790], 0.0058 * lf, 0.0026), 0.005);
    d = smax(d, -cap(x, y - up, z, [0, -0.0616, -0.0985], [0.0310, -0.0612, -0.0790], 0.0012, 0.0011), 0.0022);
    // Lids are part of the head; the eyeball sits in an almond-shaped opening.
    const lid = ball(x, y, z, EY[0], EY[1], EY[2], er + 0.0030);
    const lx = (x - EY[0]) / 0.0150, ly = y - EY[1] - 0.0014 * lx * (0.6 + c.tilt * 4);
    const open = ly > 0 ? ly / (0.0068 * c.eye) : -ly / (0.0058 * c.eye), alm = (len(lx, open) - 1) * 0.0062;
    d = smin(d, Math.max(lid, -(z + 0.0600) * -1), 0.0060);
    d = smax(d, -Math.max(alm, z + 0.0740), 0.0022);
    // Ears
    const ex = x - 0.0775, ey = y + 0.004, ez = z - 0.016, rz = ez * 0.96 - ey * 0.26, ry = ey * 0.96 + ez * 0.26;
    let e = ell(ex - 0.12 * rz, ry, rz, 0.003, 0, 0, 0.0085, 0.0310, 0.0185);
    e = smax(e, -ell(ex - 0.12 * rz, ry, rz, 0.0105, 0.004, -0.001, 0.0062, 0.0200, 0.0110), 0.004);
    d = smin(d, e, 0.007);
    // Neck, to just inside the collar.
    d = smin(d, cap(x, y, z, [0, -0.050, 0.020], [0, -0.165, 0.022], fem ? 0.0425 : 0.0515, fem ? 0.044 : 0.054), 0.030);
    d = smin(d, cap(x, y, z, [0.040, -0.055, 0.020], [0.020, -0.180, 0.000], 0.0110, 0.0080), 0.040);
    return smax(d, -0.168 - y, 0.004);
  };
  const faceM = mirror(face);
  const parts = [], put = (idp, fn, lo, hi, h, w, fine) => parts.push({ id: idp, fn: at(fn), lo: add(lo, HC), hi: add(hi, HC), h, w, fine: fine && fine.map((q, i) => (q ? [q[0] + HC[i], q[1] + HC[i], q[2]] : null)) });
  put('skin', faceM, [-0.105, -0.180, -0.135], [0.105, 0.135, 0.125], 0.0098, 'head', [[-0.050, 0.050, 0.0025], [-0.072, 0.014, 0.0024], [-0.125, -0.066, 0.0028]]);
  put('eye', mirror((x, y, z) => ball(x, y, z, EY[0], EY[1], EY[2], er)), [-0.052, -0.018, -0.094], [0.052, 0.022, -0.052], 0.0030, 'head');
  const front = (x, y) => { let z = -0.14; for (let i = 0; i < 40; i++) { const d = face(x, y, z); if (d < 0.0002) break; z += d * 0.8; } return z; };
  const bp = [[0.0130, 0.0238], [0.0270, 0.0288 + c.tilt * 0.010], [0.0405, 0.0282 + c.tilt * 0.016], [0.0520, 0.0205 + c.tilt * 0.016]].map(([x, y]) => [x, y, front(x, y) + 0.0002]);
  put('brow', mirror((x, y, z) => {
    const r = 0.0031 * c.brow; let d = cap(x, y, z, bp[0], bp[1], r * 0.9, r * 1.1); d = smin(d, cap(x, y, z, bp[1], bp[2], r * 1.1, r * 0.95), 0.003); d = smin(d, cap(x, y, z, bp[2], bp[3], r * 0.95, r * 0.35), 0.003);
    return d + 0.00022 * Math.sin((x * 0.8 - y) * 1500);
  }), [-0.060, 0.010, -0.110], [0.060, 0.045, -0.045], 0.0026, 'head');

  // ---------- hair ----------
  // Lowest point of the hair, from forehead to nape.
  const line = (x, z) => { const t = z; return t < -0.05 ? lerp(0.068, 0.036, smoothstep(-0.095, -0.05, t)) - 0.0 : t < 0.0 ? lerp(0.036, -0.012, smoothstep(-0.05, -0.012, t)) : lerp(-0.012, -0.080, smoothstep(0.0, 0.075, t)); };
  const ear = (x, y, z) => ell(x, y, z, 0.084, -0.006, 0.014, 0.020, 0.036, 0.024);
  const under = (fn, soft = 0.012, drop = 0) => mirror((x, y, z) => smax(smax(fn(x, y, z), line(x, z) - drop - y, soft), -ear(x, y, z), 0.008));
  const tail = (r0, r1, r2, r3, end, fn) => (x, y, z) => { const p = [j.hair1, j.hair2, j.hair3, end].map((q) => [q[0], q[1] - HC[1], q[2] - HC[2]]); let d = cap(x, y, z, p[0], p[1], r0, r1); d = smin(d, cap(x, y, z, p[1], p[2], r1, r2), 0.02); d = smin(d, cap(x, y, z, p[2], p[3], r2, r3), 0.02); return d + fn(x, y, z); };
  const grooves = (x, y, z, a, k) => a * Math.sin(Math.atan2(x, y + 0.02) * k + 2.2 * n3(x * 30, y * 30, z * 12)) ;
  const band = (y0, tilt, hgt, g) => (x, y, z) => { const yy = y - y0 - z * tilt; return smax(cran(x, y, z) - g - 0.0040, Math.abs(yy) - hgt, 0.004); };
  const brim = (y0) => (x, y, z) => { // a curved peak
    const yc = y - y0 + x * x * 3.4 + (z + 0.085) * -0.16, out = ell(x, 0, z, 0, 0, -0.092, 0.078, 1, 0.082);
    return smax(smax(Math.abs(yc) - 0.0044, out, 0.004), z + 0.070, 0.004);
  };
  const S = look.style, HB = [[-0.13, -0.17, -0.14], [0.13, 0.22, 0.17]];
  let hair, h = 0.0080, w = 'head', lo = HB[0], hi = HB[1];
  if (S === 'crop') hair = under((x, y, z) => cran(x, y, z, 0.011) - 0.007 * smoothstep(0.03, 0.09, y) - 0.0045 * n3(x * 34 + z * 20, y * 26, z * 34) - 0.0025 * Math.sin((z * 1.1 + x * 0.7) * 260 + 5 * n3(x * 20, y * 20, z * 20)));
  if (S === 'fade') hair = under((x, y, z) => cran(x, y, z, 0.0035) - 0.0105 * smoothstep(0.045, 0.072, y) - 0.0016 * n3(x * 120, y * 120, z * 120), 0.006);
  if (S === 'waves') hair = under((x, y, z) => cran(x, y, z, 0.014) - 0.010 * smoothstep(0.02, 0.10, y) - 0.0062 * Math.sin((z * 0.9 - y * 0.35) * 105 + 2.4 * n3(x * 16, y * 14, z * 14)) - grooves(x, y, z, 0.0016, 46) - 0.012 * smoothstep(0.03, 0.10, z) * smoothstep(0.02, -0.07, y), 0.014, 0.012);
  if (S === 'curls') hair = under((x, y, z) => cran(x, y, z, 0.026) - 0.010 * smoothstep(0.02, 0.10, y) + 0.017 * cells(x * 38, y * 38, z * 38) - 0.004, 0.016, 0.004);
  if (S === 'pony' || S === 'braid' || S === 'bun') {
    const scalp = under((x, y, z) => cran(x, y, z, 0.0085) + grooves(x, y, z, 0.0018, 40), 0.010);
    if (S === 'pony') { const end = [0, j.hair3[1] - 0.115, 0.150], t = tail(0.0225, 0.0330, 0.0270, 0.0050, end, (x, y, z) => 0.0030 * Math.sin(Math.atan2(x, z - 0.14) * 9 + 3 * n3(x * 20, y * 9, z * 20) + y * 14)); hair = (x, y, z) => smin(scalp(x, y, z), t(x, y, z), 0.012); }
    if (S === 'braid') { const end = [0, j.hair3[1] - 0.200, 0.152]; hair = (x, y, z) => { let d = scalp(x, y, z); const p = [j.hair1, j.hair2, j.hair3, end].map((q) => [q[0], q[1] - HC[1], q[2] - HC[2]]); const seg = z > 0.05 ? Math.min(cap(x, y, z, p[0], p[1], 0.0215), cap(x, y, z, p[1], p[2], 0.0215), cap(x, y, z, p[2], p[3], 0.0205, 0.0110)) : 1; const v = y / 0.021; return smin(d, seg + 0.0058 * Math.abs(Math.sin(Math.PI * (v + (x > 0 ? 0.5 : 0) + Math.abs(x) * 18))) - 0.002, 0.008); }; }
    if (S === 'bun') hair = (x, y, z) => { const bx = x, by = y - 0.088, bz = z - 0.106, r = len(bx, by, bz); return smin(scalp(x, y, z), r - 0.043 + 0.0030 * Math.sin(Math.atan2(by, bx) * 3 + r * 210 + bz * 120), 0.010); };
    w = S === 'bun' ? 'head' : 'tail'; lo = S === 'bun' ? HB[0] : [-0.13, -0.40, -0.14]; hi = [0.13, 0.22, 0.22];
  }
  if (S === 'puff') hair = (() => { const s = under((x, y, z) => cran(x, y, z, 0.0060) + 0.0045 * cells(x * 110, y * 110, z * 110) - 0.0016, 0.008); return (x, y, z) => smin(s(x, y, z), ell(x, y, z, 0, 0.142, 0.052, 0.086, 0.074, 0.080) + 0.0155 * cells(x * 46, y * 46, z * 46) - 0.004, 0.008); })();
  // A band presses the hair in and lets it swell above and below.
  if (look.wear === 'headband' || look.wear === 'visor') { const full = hair, t = look.wear === 'visor' ? -0.06 : -0.10; hair = (x, y, z) => full(x, y, z) + (S === 'waves' ? 0.016 : 0.004) * Math.exp(-(((y - 0.060 - z * t) / 0.016) ** 2)); }
  if (look.wear === 'cap') { const full = hair; hair = (x, y, z) => smax(full(x, y, z), smoothstep(-0.02, 0.0, y) * 0.02 + (y - 0.050 + z * 0.10), 0.006); }
  put('hair', hair, lo, hi, h, w);

  if (look.wear === 'headband') put('cap', (x, y, z) => band(0.060, -0.10, 0.0145, S === 'puff' ? 0.007 : S === 'waves' ? 0.013 : 0.0085)(x, y, z) + 0.0005 * n3(x * 90, y * 90, z * 90), [-0.12, 0.02, -0.12], [0.12, 0.11, 0.15], 0.0064, 'head');
  if (look.wear === 'visor') { const b = band(0.058, -0.06, 0.0165, 0.0095), p = brim(0.060); put('cap', (x, y, z) => smin(b(x, y, z), p(x, y, z), 0.006), [-0.12, 0.0, -0.20], [0.12, 0.11, 0.15], 0.0050, 'head'); }
  if (look.wear === 'cap') { const p = brim(0.054); put('cap', (x, y, z) => { let d = smax(cran(x, y, z, 0.0165), 0.044 - z * 0.12 - y, 0.004); d += 0.0010 * smoothstep(0.002, 0, Math.abs(x) - 0.001) ; d = Math.min(d, ball(x, y, z, 0, 0.1345, 0.014, 0.0065)); return smin(d, p(x, y, z), 0.007); }, [-0.12, 0.0, -0.20], [0.12, 0.16, 0.15], 0.0050, 'head'); }
  if (S === 'pony' || S === 'braid') put('cap', (x, y, z) => { const p = [0, j.hair1[1] - HC[1] - 0.016, 0.119]; return Math.abs(len(x, (y - p[1]) * 0.7, (z - p[2]) * 1.0) - 0.024) - 0.006 + 0.3 * Math.max(0, Math.abs(y - p[1]) - 0.010); }, [-0.05, 0.02, 0.06], [0.05, 0.13, 0.17], 0.0060, 'tail');
  return parts;
}

// ---------- skinning ----------
function weigh(kind, type, p) {
  const o = BODY[type], j = BIND[type], R = p[0] >= 0, sd = R ? 'R' : 'L', x = Math.abs(p[0]), y = p[1], z = p[2], w = {};
  const put = (n, v) => { if (v > 0.004) w[n] = (w[n] || 0) + v; };
  const A = j.armR, a = (x - A[0]) * D - (y - A[1]) * D; // along the arm
  const trunk = (v) => { // hips, spine and chest share the torso by height
    const c = smoothstep(o.hip + 0.17, o.hip + 0.33, y), h = smoothstep(o.hip + 0.17, o.hip + 0.03, y);
    const n = smoothstep(o.sh + 0.035, o.sh + 0.10, y) * smoothstep(0.10, 0.05, x); put('neck', v * n); v *= 1 - n;
    put('chest', v * c); put('hips', v * h); put('spine', v * (1 - c - h));
  };
  const limb = (v) => {
    const fo = smoothstep(-0.05, 0.05, a - o.ua), tw = smoothstep(0.10, 0.80, a / o.ua);
    put('arm' + sd, v * (1 - fo) * (1 - tw)); put('armT' + sd, v * (1 - fo) * tw);
    const ft = smoothstep(0.20, 0.85, (a - o.ua) / o.fa); put('fore' + sd, v * fo * (1 - ft)); put('foreT' + sd, v * fo * ft);
  };
  const leg = (v, s) => { const sh = smoothstep(0.055, -0.055, y - j.shinR[1]), ft = smoothstep(0.150, 0.100, y), to = smoothstep(-0.085, -0.140, z) * ft; put('thigh' + s, v * (1 - sh)); put('shin' + s, v * sh * (1 - ft)); put('foot' + s, v * ft * (1 - to)); put('toe' + s, v * to); };
  if (kind === 'upper' || kind === 'shirt') {
    const off = len(x - A[0] - a * D, y - A[1] + a * D, z - A[2]), arm = smoothstep(-0.055, 0.055, a) * smoothstep(0.125, 0.085, off) * smoothstep(o.sh - 0.30, o.sh - 0.20, y + Math.max(0, x - A[0])) * (kind === 'shirt' && type === 'f' ? 0.18 : 1), cl = (1 - arm) * (kind === 'shirt' && type === 'f' ? 0.55 : 0.75) * smoothstep(0.045, 0.125, x) * smoothstep(o.sh - 0.13, o.sh - 0.01, y);
    limb(arm); put('clav' + sd, cl); trunk(1 - arm - cl);
  } else if (kind === 'arm') limb(1);
  else if (kind === 'legs' || kind === 'skirt') {
    const top = kind === 'skirt' ? 0.86 * smoothstep(o.hip + 0.06, o.hip - 0.12, y) : smoothstep(o.hip + 0.035, o.hip - 0.105, y), half = 0.5 + 0.5 * smoothstep(0, kind === 'skirt' ? 0.10 : 0.035, x);
    put('hips', 1 - top); leg(top * half, sd); leg(top * (1 - half), R ? 'L' : 'R');
  } else if (kind === 'handR' || kind === 'handL') put(kind, 1);
  else if (kind === 'head' || kind === 'tail') {
    const n = smoothstep(j.head[1] + 0.012, j.head[1] - 0.040, y) * (z < 0.06 ? 1 : 0), t = kind === 'tail' ? smoothstep(0.085, 0.125, z) : 0;
    put('neck', n); const hd = 1 - n;
    if (t) { const b = smoothstep(j.hair1[1] + 0.01, j.hair2[1], y), c = smoothstep(j.hair2[1] + 0.02, j.hair3[1], y); put('head', hd * (1 - t)); put('hair1', hd * t * (1 - b)); put('hair2', hd * t * b * (1 - c)); put('hair3', hd * t * b * c); } else put('head', hd);
  }
  const r = Object.entries(w).sort((q, s) => s[1] - q[1]).slice(0, 4), t = r.reduce((q, s) => q + s[1], 0) || 1;
  return r.map(([n, v]) => [B[n], v / t]);
}

// ---------- jobs ----------
const FILES = ['body-m', 'body-f', ...Object.keys(LOOKS)];
const partsOf = (name) => (name.startsWith('body-') ? bodyParts(name.slice(5)) : headParts(name));
const typeOf = (name) => (name.startsWith('body-') ? name.slice(5) : LOOKS[name].body);

function bakePart(name, index) {
  const parts = partsOf(name), p = parts[index], fine = p.fine || [null, null, null];
  const m = mesh(p.fn, ...[0, 1, 2].map((q) => axis(p.lo[q], p.hi[q], p.h, fine[q])));
  // Occlusion from everything in the same file, so collars, sleeves and lids get soft contact shadows.
  const inBox = (q, x, y, z) => { for (let i = 0; i < 3; i++) { const v = i === 0 ? x : i === 1 ? y : z; if (v < q.lo[i] - 0.10 || v > q.hi[i] + 0.10) return false; } return true; };
  const n = m.P.length, out = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), ao: new Uint8Array(n), si: new Uint8Array(n * 4), sw: new Uint8Array(n * 4), idx: Uint32Array.from(m.I), part: PART[p.id], n };
  for (let i = 0; i < n; i++) {
    const P = m.P[i], Q = m.N[i]; let occ = 0;
    for (const [h, k] of [[0.006, 0.30], [0.016, 0.30], [0.038, 0.32], [0.085, 0.30]]) {
      const x = P[0] + Q[0] * h, y = P[1] + Q[1] * h, z = P[2] + Q[2] * h; let d = 1;
      for (const q of parts) if (inBox(q, x, y, z)) d = Math.min(d, q.fn(x, y, z));
      occ += k * saturate(1 - d / h);
    }
    out.pos.set(P, i * 3); out.nor.set(Q, i * 3); out.ao[i] = Math.round(255 * saturate(1 - occ * 0.85));
    const w = weigh(p.w, typeOf(name), P), q = w.map((v) => Math.round(v[1] * 255)); q[0] += 255 - q.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++) { out.si[i * 4 + k] = w[k] ? w[k][0] : 0; out.sw[i * 4 + k] = w[k] ? q[k] : 0; }
  }
  return out;
}

if (!isMainThread) { parentPort.on('message', ([name, i]) => { const r = bakePart(name, i); parentPort.postMessage([name, i, r]); }); } else {
  const want = process.argv.length > 2 ? process.argv.slice(2) : FILES, jobs = [], done = {};
  for (const f of want) { done[f] = []; partsOf(f).forEach((p, i) => jobs.push([f, i, (p.hi[0] - p.lo[0]) * (p.hi[1] - p.lo[1]) * (p.hi[2] - p.lo[2]) / p.h ** 3 * (p.fine ? 9 : 1)])); }
  jobs.sort((a, b) => b[2] - a[2]);
  await new Promise((ok, no) => {
    let left = jobs.length;
    for (let i = 0; i < Math.min(jobs.length, Math.max(2, availableParallelism() - 3)); i++) {
      const w = new Worker(new URL(import.meta.url)), feed = () => { const q = jobs.shift(); if (q) w.postMessage(q); else w.terminate(); };
      w.on('error', no); w.on('message', ([f, k, r]) => { done[f][k] = r; feed(); if (!--left) ok(); }); feed();
    }
  });
  for (const f of want) {
    const list = done[f], n = list.reduce((a, r) => a + r.n, 0), ni = list.reduce((a, r) => a + r.idx.length, 0);
    if (n > 65535) throw new Error(`${f}: ${n} vertices do not fit a 16-bit index`);
    const buf = Buffer.alloc(8 + n * 6 + n * 2 + n * 2 + n * 8 + ni * 2); let at = 8; buf.writeUInt32LE(n, 0); buf.writeUInt32LE(ni, 4);
    const all = (key, w) => { const o = new Float64Array(n * w); let k = 0; for (const r of list) { o.set(r[key], k); k += r[key].length; } return o; }, pos = all('pos', 3), nor = all('nor', 3), si = all('si', 4), sw = all('sw', 4);
    const zig = (v) => (v < 0 ? -v * 2 - 1 : v * 2), wide = (vals) => { vals.forEach((v, i) => { buf[at + i] = v & 255; buf[at + vals.length + i] = v >> 8; }); at += vals.length * 2; };
    for (let c = 0; c < 3; c++) { let last = 0; wide(Array.from({ length: n }, (_, i) => { const q = Math.round((pos[i * 3 + c] / 2.2) * 8191), d = zig(q - last); last = q; return d; })); }
    for (let c = 0; c < 2; c++) { let last = 0; for (let i = 0; i < n; i++) { let [x, y, z] = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]; const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]; const q = Math.round((c ? y : x) * 127); buf[at++] = (q - last) & 255; last = q; } }
    for (const r of list) { buf.set(r.ao, at); at += r.n; } for (const r of list) { buf.fill(r.part, at, at + r.n); at += r.n; }
    for (const src of [si, sw]) for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) buf[at++] = src[i * 4 + c];
    { let base = 0, last = 0; const v = []; for (const r of list) { for (const i of r.idx) { const q = i + base; v.push(zig(q - last) & 65535); if (Math.abs(q - last) > 32767) throw new Error(f + ': index jump too large'); last = q; } base += r.n; } wide(v); }
    const gz = gzipSync(buf, { level: 9 }); writeFileSync(new URL(`../assets/data/${f}.bin`, import.meta.url), gz);
    console.log(f.padEnd(8), String(n).padStart(6), 'vertices', String(ni / 3).padStart(6), 'triangles', (gz.length / 1024).toFixed(0) + ' KB');
  }
}
