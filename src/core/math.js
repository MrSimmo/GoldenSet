// Small numeric helpers shared by the simulation, the view and the bake tools.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const saturate = (x) => clamp(x, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = saturate((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Frame-rate independent approach: `rate` is how quickly the gap closes, per second.
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const wrapAngle = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));

// Seeded generator, so matches and scenery can be reproduced.
export class Rng {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(n) { return Math.floor(this.next() * n); }
  pick(list) { return list[this.int(list.length)]; }
  chance(p) { return this.next() < p; }
  gauss() { // Clipped at 2.5 deviations: no freak results.
    const u = Math.max(1e-9, this.next()), v = this.next();
    return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v), -2.5, 2.5);
  }
}

// Value noise for scenery and bakes.
export class Noise {
  constructor(seed = 1) {
    const r = new Rng(seed);
    this.p = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) this.p[i] = r.next() * 2 - 1;
  }
  h(x, y, z = 0) { return this.p[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 65535]; }
  n2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(this.h(ix, iy), this.h(ix + 1, iy), u), lerp(this.h(ix, iy + 1), this.h(ix + 1, iy + 1), u), v);
  }
  n3(x, y, z) {
    const iz = Math.floor(z), fz = z - iz, w = fz * fz * (3 - 2 * fz);
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const s = (k) => lerp(lerp(this.h(ix, iy, k), this.h(ix + 1, iy, k), u), lerp(this.h(ix, iy + 1, k), this.h(ix + 1, iy + 1, k), u), v);
    return lerp(s(iz), s(iz + 1), w);
  }
  fbm2(x, y, oct = 4) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * this.n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s; }
}
