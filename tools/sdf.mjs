// Signed distance helpers and a surface-nets mesher for the bake tools.
import { clamp, lerp, saturate } from '../src/core/math.js';
const len = Math.hypot;
export const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const px = x - cx, py = y - cy, pz = z - cz;
  const k0 = len(px / rx, py / ry, pz / rz), k1 = len(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
export const ball = (x, y, z, cx, cy, cz, r) => len(x - cx, y - cy, z - cz) - r;
// Capsule whose radius goes from ra to rb. `segT` keeps the position along it.
export let segT = 0;
export const cap = (x, y, z, a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = segT = saturate((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return len(px - bx * t, py - by * t, pz - bz * t) - lerp(ra, rb, t);
};
export const box = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const mirror = (f) => (x, y, z) => f(Math.abs(x), y, z);

// Axis positions with a finer pitch inside [a, b].
export function axis(lo, hi, h, fine = null) {
  const out = [lo];
  while (out[out.length - 1] < hi) {
    const p = out[out.length - 1];
    let s = h;
    if (fine) { const [a, b, hf] = fine, d = p < a ? a - p : p > b ? p - b : 0; s = Math.min(h, hf + d * 0.22); }
    out.push(p + s);
  }
  return Float64Array.from(out);
}

// Naive surface nets on a tensor grid, then vertices are pulled onto the true surface.
export function mesh(f, X, Y, Z) {
  const nx = X.length, ny = Y.length, nz = Z.length, F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  // Skip blocks that are clearly inside or outside.
  const S = 5;
  for (let k0 = 0; k0 < nz; k0 += S) for (let j0 = 0; j0 < ny; j0 += S) for (let i0 = 0; i0 < nx; i0 += S) {
    const k1 = Math.min(nz, k0 + S), j1 = Math.min(ny, j0 + S), i1 = Math.min(nx, i0 + S);
    const cx = (X[i0] + X[i1 - 1]) / 2, cy = (Y[j0] + Y[j1 - 1]) / 2, cz = (Z[k0] + Z[k1 - 1]) / 2;
    const r = len(X[i1 - 1] - X[i0], Y[j1 - 1] - Y[j0], Z[k1 - 1] - Z[k0]) / 2, c = f(cx, cy, cz);
    const skip = Math.abs(c) > r * 1.9 + 0.012;
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) F[at(i, j, k)] = skip ? c : f(X[i], Y[j], Z[k]);
  }
  const V = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [], H = [];
  const C = []; for (let c = 0; c < 8; c++) C.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const E = []; for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) { const x = a ^ b; if (x === 1 || x === 2 || x === 4) E.push([a, b]); }
  const g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { g[c] = F[at(i + C[c][0], j + C[c][1], k + C[c][2])]; if (g[c] < 0) neg++; }
    if (!neg || neg === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if (g[a] < 0 !== g[b] < 0) { const t = g[a] / (g[a] - g[b]); x += lerp(C[a][0], C[b][0], t); y += lerp(C[a][1], C[b][1], t); z += lerp(C[a][2], C[b][2], t); n++; }
    V[at(i, j, k)] = P.length;
    P.push([lerp(X[i], X[i + 1], x / n), lerp(Y[j], Y[j + 1], y / n), lerp(Z[k], Z[k + 1], z / n)]);
    H.push(Math.min(X[i + 1] - X[i], Y[j + 1] - Y[j], Z[k + 1] - Z[k]));
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[at(i, j, k)] < 0;
    if (s !== F[at(i + 1, j, k)] < 0) quad(V[at(i, j - 1, k - 1)], V[at(i, j, k - 1)], V[at(i, j, k)], V[at(i, j - 1, k)], !s);
    if (s !== F[at(i, j + 1, k)] < 0) quad(V[at(i - 1, j, k - 1)], V[at(i - 1, j, k)], V[at(i, j, k)], V[at(i, j, k - 1)], !s);
    if (s !== F[at(i, j, k + 1)] < 0) quad(V[at(i - 1, j - 1, k)], V[at(i, j - 1, k)], V[at(i, j, k)], V[at(i - 1, j, k)], !s);
  }
  const grad = (p, e) => { const gx = f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), gy = f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), gz = f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e), l = len(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l]; };
  P.forEach((p, i) => { const h = H[i]; for (let it = 0; it < 2; it++) { const d = clamp(f(...p), -h * 0.5, h * 0.5), n = grad(p, h * 0.25); for (let q = 0; q < 3; q++) p[q] -= n[q] * d * 0.8; } });
  return { P, I, N: P.map((p, i) => grad(p, H[i] * 0.4)) };
}
