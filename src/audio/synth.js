// Sound made from arithmetic: every effect is computed once into a buffer.
import { Rng, clamp, lerp, saturate, smoothstep } from '../core/math.js';
const TAU = Math.PI * 2;
export const SR = 44100;
const make = (sec, ch = 1) => Array.from({ length: ch }, () => new Float32Array(Math.ceil(sec * SR)));
// Two-pole band-pass over a buffer section, in place of a filter graph.
function band(freq, q) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const w = (TAU * freq) / SR, a = Math.sin(w) / (2 * q), a0 = 1 + a, b0 = a / a0, c1 = (-2 * Math.cos(w)) / a0, c2 = (1 - a) / a0; return (x) => { const y = b0 * x - b0 * x2 - c1 * y1 - c2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; }
const low = (f) => { let y = 0; const k = 1 - Math.exp((-TAU * f) / SR); return (x) => (y += (x - y) * k); };
const norm = (b, peak = 0.9) => { let m = 0; for (const c of b) for (const v of c) m = Math.max(m, Math.abs(v)); if (m) for (const c of b) for (let i = 0; i < c.length; i++) c[i] *= peak / m; return b; };

export function strike(seed, { power = 0.7, brush = 0, dull = 0 }) {
  const r = new Rng(seed), b = make(0.34), d = b[0], f0 = lerp(470, 590, r.next()) * (1 - dull * 0.35), parts = [[f0, 1, 0.034], [f0 * 1.52, 0.55, 0.024], [f0 * 2.31, 0.40, 0.016], [f0 * 3.9, 0.22, 0.008], [lerp(128, 160, r.next()), 0.75 * power, 0.050]], snap = band(1900 * (1 - dull * 0.5), 0.8), air = band(3100, 0.6);
  for (let i = 0; i < d.length; i++) { const t = i / SR; let v = 0; for (const [f, a, k] of parts) v += Math.sin(TAU * f * t * (1 + 0.05 * Math.exp(-t * 90))) * a * Math.exp(-t / k); const n = r.next() * 2 - 1; v += snap(n) * 5.5 * Math.exp(-t / 0.0042) * (0.6 + power * 0.6); v += air(n) * brush * 1.5 * smoothstep(0, 0.012, t) * Math.exp(-t / 0.038); d[i] = v * Math.min(1, t / 0.0004); }
  return norm(b);
}
export function bounce(seed, surface) {
  const r = new Rng(seed), b = make(0.2), d = b[0], p = { hard: [235, 0.024, 1500, 0.9], night: [225, 0.026, 1700, 1.0], clay: [172, 0.026, 850, 1.5], grass: [128, 0.030, 520, 0.8] }[surface], n1 = band(p[2], 0.7), f = p[0] * lerp(0.94, 1.06, r.next());
  for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = (Math.sin(TAU * f * t * (1 + 0.35 * Math.exp(-t * 130))) * Math.exp(-t / p[1]) + Math.sin(TAU * f * 2.7 * t) * 0.3 * Math.exp(-t / 0.009) + n1(r.next() * 2 - 1) * 3.0 * p[3] * Math.exp(-t / (surface === 'clay' ? 0.017 : 0.006))) * Math.min(1, t / 0.0006); }
  return norm(b);
}
export function thud(seed) { const r = new Rng(seed), b = make(0.5), d = b[0], n1 = band(420, 0.6), n2 = band(2400, 1.2); for (let i = 0; i < d.length; i++) { const t = i / SR, n = r.next() * 2 - 1; d[i] = Math.sin(TAU * 92 * t) * 0.7 * Math.exp(-t / 0.05) + n1(n) * 4 * Math.exp(-t / 0.045) + n2(n) * 0.9 * Math.exp(-t / 0.12) * (0.5 + 0.5 * Math.sin(TAU * 31 * t)); } return norm(b); }
export function tick(seed) { const r = new Rng(seed), b = make(0.22), d = b[0]; for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = Math.sin(TAU * 880 * t) * Math.exp(-t / 0.018) + Math.sin(TAU * 1410 * t) * 0.5 * Math.exp(-t / 0.012) + (r.next() - 0.5) * 0.9 * Math.exp(-t / 0.004); } return norm(b, 0.7); }
export function squeak(seed) { const r = new Rng(seed), len = lerp(0.05, 0.13, r.next()), b = make(len + 0.03), d = b[0], f0 = lerp(1500, 2500, r.next()), f1 = f0 * lerp(0.86, 1.22, r.next()); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, u = saturate(t / len), f = lerp(f0, f1, u) * (1 + 0.012 * Math.sin(TAU * 170 * t)); ph += f / SR; const e = Math.sin(Math.PI * Math.min(1, u)) ** 0.7; d[i] = ((ph % 1) * 2 - 1) * 0.25 * e + Math.sin(TAU * ph) * 0.6 * e + (r.next() - 0.5) * 0.12 * e; } return norm(b, 0.6); }
export function step(seed, soft) { const r = new Rng(seed), b = make(0.13), d = b[0], l = low(soft ? 420 : 900); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = l(r.next() * 2 - 1) * Math.exp(-t / 0.018) * 2 + Math.sin(TAU * lerp(95, 70, t * 8) * t) * 0.6 * Math.exp(-t / 0.026); } return norm(b, 0.7); }
export function slide(seed) { const r = new Rng(seed), b = make(0.55), d = b[0], a = band(1500, 0.5), c = band(4200, 0.5); for (let i = 0; i < d.length; i++) { const t = i / SR, n = r.next() * 2 - 1, e = smoothstep(0, 0.05, t) * Math.exp(-t / 0.17); d[i] = (a(n) * 1.5 + c(n) * (r.next() > 0.6 ? 1.6 : 0.3)) * e; } return norm(b, 0.7); }
export function swish(seed) { const r = new Rng(seed), b = make(0.26), d = b[0]; let y1 = 0, y2 = 0; for (let i = 0; i < d.length; i++) { const t = i / SR, u = t / 0.24, f = lerp(500, 1700, Math.sin(Math.PI * Math.min(1, u))), k = (TAU * f) / SR; const n = r.next() * 2 - 1; y1 += k * (n - y1 - y2 * 0.7); y2 += k * y1; d[i] = y1 * Math.sin(Math.PI * Math.min(1, u)) ** 2; } return norm(b, 0.6); }

// Applause is just very many people clapping, each with their own hands, pace and seat.
export function applause(seconds, people, seed) {
  const r = new Rng(seed), b = make(seconds, 2), claps = Array.from({ length: 14 }, () => { const f = lerp(850, 2700, r.next() ** 1.3), q = lerp(0.9, 2.2, r.next()), g = band(f, q), n = Math.floor(0.030 * SR), a = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; a[i] = g(r.next() * 2 - 1) * Math.exp(-t / lerp(0.004, 0.009, q / 2.2)); } return a; });
  for (let p = 0; p < people; p++) { const c = claps[r.int(claps.length)], per = lerp(0.19, 0.34, r.next()), pan = r.next(), g = lerp(0.12, 1, r.next() ** 3); for (let t = r.next() * per; t < seconds; t += per * lerp(0.9, 1.1, r.next())) { const o = Math.floor(t * SR), v = g * lerp(0.7, 1, r.next()); for (let i = 0; i < c.length; i++) { const k = (o + i) % b[0].length; b[0][k] += c[i] * v * (1 - pan * 0.8); b[1][k] += c[i] * v * (0.2 + pan * 0.8); } } }
  return norm(b, 0.8);
}
// Many voices on one vowel: pitch glides from f0 to f1.
export function voices(seconds, n, seed, { f0, f1, vowel, rough = 0, attack = 0.08, spread = 0.35 }) {
  const r = new Rng(seed), b = make(seconds, 2), F = { oo: [[320, 6, 1], [820, 7, 0.35], [2300, 9, 0.05]], ah: [[720, 5, 1], [1150, 7, 0.7], [2600, 9, 0.18]], eh: [[560, 5, 1], [1750, 8, 0.5], [2500, 9, 0.2]] }[vowel];
  for (let p = 0; p < n; p++) { const base = lerp(0.62, 1.55, r.next()), st = r.next() * spread, len = seconds - spread, pan = r.next(), g = lerp(0.3, 1, r.next()), fl = F.map(([f, q]) => band(f * lerp(0.9, 1.12, r.next()), q)), vib = lerp(4, 6.5, r.next()), bend = lerp(0.9, 1.1, r.next()); let ph = r.next();
    for (let i = Math.floor(st * SR); i < b[0].length; i++) { const t = i / SR - st, u = t / len; if (u >= 1) break; const f = lerp(f0, f1 * bend, u) * base * (1 + 0.012 * Math.sin(TAU * vib * t)); ph += f / SR; const s = ((ph % 1) * 2 - 1) * (1 - rough) + (r.next() * 2 - 1) * (0.15 + rough); let v = 0; for (let k = 0; k < 3; k++) v += fl[k](s) * F[k][2]; v *= Math.min(1, t / attack) * (1 - u) ** 1.2 * g; b[0][i] += v * (1 - pan * 0.7); b[1][i] += v * (0.3 + pan * 0.7); } }
  return norm(b, 0.8);
}
// A loop of people talking quietly: syllables of filtered noise and hum.
export function murmur(seconds, n, seed) {
  const r = new Rng(seed), b = make(seconds, 2), L = b[0].length;
  for (let p = 0; p < n; p++) { const pan = r.next(), pitch = lerp(95, 230, r.next()), f1 = band(lerp(350, 720, r.next()), 3), f2 = band(lerp(1000, 1900, r.next()), 4), g = lerp(0.2, 1, r.next() ** 2); let ph = 0, env = 0, tgt = 0, wait = 0, pit = pitch; for (let i = 0; i < L; i++) { if (--wait < 0) { wait = Math.floor(lerp(0.06, 0.22, r.next()) * SR); tgt = r.next() < 0.68 ? r.next() : 0; pit = pitch * lerp(0.85, 1.25, r.next()); } env += (tgt - env) * 0.0012; ph += pit / SR; const s = ((ph % 1) * 2 - 1) * 0.8 + (r.next() - 0.5) * 0.4, v = (f1(s) + f2(s) * 0.4) * env * g, fade = Math.min(1, i / 9000, (L - i) / 9000); b[0][i] += v * fade * (1 - pan * 0.8); b[1][i] += v * fade * (0.2 + pan * 0.8); } }
  return norm(b, 0.6);
}
export function waves(seconds, seed) { const r = new Rng(seed), b = make(seconds, 2), L = b[0].length; for (let c = 0; c < 2; c++) { const l1 = low(420), l2 = low(2400); for (let i = 0; i < L; i++) { const u = i / L, w = 0.5 + 0.5 * Math.sin(TAU * (u * 2 + c * 0.06)), w2 = 0.5 + 0.5 * Math.sin(TAU * (u * 3 + 0.3 + c * 0.1)), n = r.next() * 2 - 1; b[c][i] = l1(n) * (0.9 + w * 1.4) + (l2(n) - l1(0) * 0) * 0.28 * w * w * w2; } } return loopable(norm(b, 0.6)); }
export function hush(seconds, seed, tone) { const r = new Rng(seed), b = make(seconds, 2); for (const c of b) { const a = low(tone), d = low(tone * 0.3); for (let i = 0; i < c.length; i++) { const n = r.next() * 2 - 1; c[i] = a(n) * (0.75 + 0.25 * Math.sin((TAU * i) / c.length)) + d(n) * 1.5; } } return loopable(norm(b, 0.5)); }
function loopable(b) { const n = Math.floor(0.4 * SR); for (const c of b) for (let i = 0; i < n; i++) { const u = i / n; c[i] = c[i] * u + c[c.length - n + i] * (1 - u); } return b.map((c) => c.subarray(0, c.length - n)); }
export function chirp(seed, kind) { const r = new Rng(seed), notes = kind === 'gull' ? 3 : 2 + r.int(4), b = make(kind === 'gull' ? 1.5 : 0.9), d = b[0]; for (let k = 0; k < notes; k++) { const st = k * (kind === 'gull' ? 0.36 : lerp(0.09, 0.16, r.next())), len = kind === 'gull' ? 0.30 : lerp(0.04, 0.10, r.next()), f0 = kind === 'gull' ? 1350 - k * 60 : lerp(2600, 4600, r.next()), f1 = kind === 'gull' ? 860 : f0 * lerp(0.7, 1.35, r.next()); let ph = 0; for (let i = 0; i < len * SR; i++) { const u = i / (len * SR), o = Math.floor(st * SR) + i; if (o >= d.length) break; ph += lerp(f0, f1, u ** 0.7) / SR; const e = Math.sin(Math.PI * u) ** 0.8; d[o] += (Math.sin(TAU * ph) + (kind === 'gull' ? 0.5 * Math.sin(TAU * ph * 2) + 0.25 * Math.sin(TAU * ph * 3) : 0)) * e; } } return norm(b, 0.6); }

// ---- instruments ----
export function pluck(midi, seconds = 1.6, bright = 0.5) { // nylon string
  const f = 440 * 2 ** ((midi - 69) / 12), b = make(seconds), d = b[0], n = Math.floor(SR / f - 0.5), frac = SR / f - 0.5 - n, line = new Float32Array(n + 1), r = new Rng(midi * 7 + 1); let prev = 0; for (let i = 0; i <= n; i++) { const x = r.next() * 2 - 1; prev += (x - prev) * lerp(0.25, 0.8, bright); line[i] = prev; } let k = 0, lp = 0; const damp = lerp(0.9925, 0.9975, saturate((76 - midi) / 40));
  for (let i = 0; i < d.length; i++) { const a = line[k], c = line[(k + 1) % (n + 1)], s = a * (1 - frac) + c * frac; lp += (s - lp) * 0.62; line[k] = lp * damp + s * 0.0; d[i] = s; k = (k + 1) % (n + 1); } for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] *= Math.min(1, t / 0.0015) * Math.min(1, (seconds - t) / 0.08); } return norm(b, 0.8);
}
export function vibes(midi, seconds = 2.2) { const f = 440 * 2 ** ((midi - 69) / 12), b = make(seconds), d = b[0]; for (let i = 0; i < d.length; i++) { const t = i / SR, tr = 1 - 0.22 * (0.5 + 0.5 * Math.sin(TAU * 5.2 * t)); d[i] = (Math.sin(TAU * f * t) * Math.exp(-t / 0.75) + Math.sin(TAU * f * 3.98 * t) * 0.20 * Math.exp(-t / 0.14) + Math.sin(TAU * f * 9.6 * t) * 0.05 * Math.exp(-t / 0.03)) * tr * Math.min(1, t / 0.002) * Math.min(1, (seconds - t) / 0.1); } return norm(b, 0.7); }
export function bass(midi) { const f = 440 * 2 ** ((midi - 69) / 12), b = make(0.9), d = b[0]; for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2 * t) * Math.exp(-t / 0.15) + 0.12 * Math.sin(TAU * f * 3 * t) * Math.exp(-t / 0.07)) * Math.exp(-t / 0.42) * Math.min(1, t / 0.006) * Math.min(1, (0.9 - t) / 0.05); } return norm(b, 0.8); }
export function shaker(seed, long) { const r = new Rng(seed), b = make(0.09), d = b[0], h = band(7200, 0.8); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = h(r.next() * 2 - 1) * smoothstep(0, long ? 0.022 : 0.008, t) * Math.exp(-t / (long ? 0.030 : 0.014)); } return norm(b, 0.5); }
export function rim(seed) { const r = new Rng(seed), b = make(0.08), d = b[0]; for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = (Math.sin(TAU * 1720 * t) + 0.6 * Math.sin(TAU * 840 * t)) * Math.exp(-t / 0.010) + (r.next() - 0.5) * 0.5 * Math.exp(-t / 0.003); } return norm(b, 0.6); }
export function hall(seconds, seed) { const r = new Rng(seed), b = make(seconds, 2); for (const c of b) { const l = low(3800); for (let i = 0; i < c.length; i++) { const t = i / SR; c[i] = l(r.next() * 2 - 1) * Math.exp(-t / (seconds * 0.22)) * (t < 0.012 ? t / 0.012 : 1); } } return norm(b, 0.5); }
export { clamp };
