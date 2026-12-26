// One small tiling texture that feeds most surfaces: r soft fractal, g fine fractal, b cells, a white.
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { Rng } from '../core/math.js';
let tex = null;
export function noiseTexture() {
  if (tex) return tex;
  const N = 256, r = new Rng(77), data = new Uint8Array(N * N * 4);
  const lattice = (p) => { const g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = r.next(); return (x, y) => { const fx = (x / N) * p, fy = (y / N) * p, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (i, j) => g[(((j % p) + p) % p) * p + (((i % p) + p) % p)]; return (at(ix, iy) * (1 - a) + at(ix + 1, iy) * a) * (1 - b) + (at(ix, iy + 1) * (1 - a) + at(ix + 1, iy + 1) * a) * b; }; };
  const soft = [4, 8, 16, 32, 64].map(lattice), fine = [32, 64, 128, 256].map(lattice), C = 12, pts = []; for (let i = 0; i < C * C; i++) pts.push([r.next(), r.next()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let a = 0, b = 0, w = 0.5, m = 9; for (const f of soft) { a += f(x, y) * w; w *= 0.5; } w = 0.5; for (const f of fine) { b += f(x, y) * w; w *= 0.55; }
    const cx = (x / N) * C, cy = (y / N) * C, ix = Math.floor(cx), iy = Math.floor(cy);
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[((iy + j + C) % C) * C + ((ix + i + C) % C)]; m = Math.min(m, Math.hypot(ix + i + p[0] - cx, iy + j + p[1] - cy)); }
    const k = (y * N + x) * 4; data[k] = Math.min(255, a * 262); data[k + 1] = Math.min(255, b * 262); data[k + 2] = Math.min(255, m * 200); data[k + 3] = r.next() * 255;
  }
  tex = new THREE.DataTexture(data, N, N); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}
export const noise = (uv) => texture(noiseTexture(), uv);
