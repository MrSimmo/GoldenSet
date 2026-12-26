// Trees, hedges and flowers from leaf cards. Cards share a soft round normal, so a crown shades as one volume.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cos, dot, float, max, mix, normalize, positionLocal, positionWorld, pow, saturate, sin, smoothstep, texture, time, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl';
import { canvasTexture, Kit, still, surface } from './build.js';

export const wind = uniform(1), leafSun = { dir: uniform(new THREE.Vector3(0, 1, 0)), col: uniform(new THREE.Vector3(1, 1, 1)) };
const leafArt = (kind) => canvasTexture(256, 256, (c, w) => {
  c.clearRect(0, 0, w, w); const rnd = (() => { let s = kind.length * 97 + 5; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const n = kind === 'needle' ? 150 : kind === 'frond' ? 90 : 46;
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * w * (kind === 'needle' ? 0.30 : 0.36), x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, l = 160 + rnd() * 95;
    c.save(); c.translate(x, y); c.rotate(a + (rnd() - 0.5) * 1.6); c.fillStyle = c.strokeStyle = `rgb(${l},${l},${l})`;
    if (kind === 'needle') { c.lineWidth = 2.4; c.beginPath(); c.moveTo(-10, 0); c.lineTo(26 + rnd() * 12, (rnd() - 0.5) * 8); c.stroke(); }
    else if (kind === 'flower') { const r = 9 + rnd() * 7; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(Math.cos(k * 1.257) * r * 0.7, Math.sin(k * 1.257) * r * 0.7, r * 0.62, r * 0.46, k * 1.257, 0, 7); c.fill(); } }
    else { const L = 17 + rnd() * 12, W = kind === 'frond' ? 3.4 : 8 + rnd() * 4; c.beginPath(); c.moveTo(-L, 0); c.quadraticCurveTo(0, -W, L, 0); c.quadraticCurveTo(0, W, -L, 0); c.fill(); c.strokeStyle = `rgb(${l - 50},${l - 50},${l - 50})`; c.lineWidth = 1; c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.stroke(); }
    c.restore();
  }
  // Colour under the transparent parts, so the mip levels do not go dark at the edges.
  const im = c.getImageData(0, 0, w, w); for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] < 8) im.data[i] = im.data[i + 1] = im.data[i + 2] = 190; c.putImageData(im, 0, 0);
});
const art = {};
function leafMaterial(kind, dark, light) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.72 }), t = texture(art[kind] ||= leafArt(kind), uv()), info = attribute('leaf', 'vec4'); // centre height 0..1, hue, phase, depth in crown
  const lin = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); }, sway = sin(time.mul(1.25).add(info.z.mul(6.28)).add(positionWorld.x.mul(0.25))).mul(0.035).add(sin(time.mul(4.1).add(info.z.mul(20.0))).mul(0.010)).mul(wind);
  m.positionNode = still(positionLocal.add(vec3(sway, sway.mul(0.35), sway.mul(0.7)).mul(info.x.mul(0.8).add(0.35))));
  m.alphaTest = 0.42; m.opacityNode = t.a;
  const c = mix(lin(dark), lin(light), saturate(info.y.mul(0.65).add(t.r.sub(0.62).mul(1.1)))).mul(mix(0.34, 1.0, info.w)); m.colorNode = c;
  // Light coming through the leaves towards the eye.
  const v = normalize(positionWorld.sub(cameraPosition)), through = pow(saturate(dot(v, leafSun.dir)), 3.0);
  m.emissiveNode = c.mul(leafSun.col).mul(through.mul(0.9).add(0.07)).mul(info.w).mul(vec3(1.1, 1.0, 0.5)); return m;
}
// blobs: [x, y, z, rx, ry, rz][]; count: cards in all; size: card half-width.
export function foliage(blobs, { count, size, kind, dark, light, rng, flat = 0.25 }) {
  const pos = [], nor = [], uvs = [], leaf = [], idx = [], vol = blobs.map((b) => (b[3] * b[4] + b[4] * b[5] + b[3] * b[5])), sum = vol.reduce((a, b) => a + b, 0), lo = Math.min(...blobs.map((b) => b[1] - b[4])), hi = Math.max(...blobs.map((b) => b[1] + b[4])), n = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), c = new THREE.Vector3(); let v = 0;
  blobs.forEach((b, bi) => {
    const k = Math.max(3, Math.round((count * vol[bi]) / sum));
    for (let i = 0; i < k; i++) {
      const y = 1 - (2 * (i + 0.5)) / k, a = i * 2.39996 + rng.next() * 0.6, r = Math.sqrt(1 - y * y), d = 0.72 + 0.32 * Math.sqrt(rng.next()); n.set(Math.cos(a) * r, y, Math.sin(a) * r);
      c.set(b[0] + n.x * b[3] * d, b[1] + n.y * b[4] * d, b[2] + n.z * b[5] * d); const N = n.clone().divide(new THREE.Vector3(b[3], b[4], b[5])).normalize(); N.y += flat; N.normalize();
      u.set(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5).cross(N).normalize(); w.crossVectors(N, u).addScaledVector(N, (rng.next() - 0.5) * 0.9).normalize(); u.addScaledVector(N, (rng.next() - 0.5) * 0.9).normalize(); const s = size * (0.7 + rng.next() * 0.6), h = rng.next(), ph = rng.next(), deep = saturateN((d - 0.72) / 0.3) * 0.65 + 0.35;
      for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(c.x + (u.x * p + w.x * q) * s, c.y + (u.y * p + w.y * q) * s, c.z + (u.z * p + w.z * q) * s); nor.push(N.x, N.y, N.z); uvs.push((p + 1) / 2, (q + 1) / 2); leaf.push((c.y - lo) / (hi - lo + 0.01), h, ph, deep * (0.6 + 0.4 * saturateN((N.y + 0.8) / 1.4))); }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 4)); g.setIndex(idx);
  return { g, m: leafMaterial(kind, dark, light) };
}
const saturateN = (x) => Math.max(0, Math.min(1, x));

const SPECIES = {
  pine: { kind: 'needle', dark: '#2a4a22', light: '#86a34e', trunk: '#6b4630', make: (r) => { const h = 8 + r.next() * 3, b = [], lx = (r.next() - 0.5) * 2.4, lz = (r.next() - 0.5) * 1.6; for (let i = 0; i < 13; i++) { const a = i * 2.4 + r.next() * 0.5, d = i ? 0.9 + r.next() * 2.5 : 0; b.push([lx + Math.cos(a) * d, h + 1.0 - d * d * 0.10 + r.next() * 0.7, lz + Math.sin(a) * d, 1.5 + r.next() * 0.8, 0.72 + r.next() * 0.4, 1.5 + r.next() * 0.8]); } const k1 = [lx * 0.25, h * 0.36, lz * 0.2], k2 = [lx * 0.7, h * 0.70, lz * 0.8]; return { b, limbs: [[[0, 0, 0], k1, 0.27, 0.21], [k1, k2, 0.21, 0.15], [k2, [lx, h + 0.6, lz], 0.13, 0.05], ...b.slice(1, 6).map((q, i) => [i % 2 ? k2 : [(k1[0] + k2[0]) / 2, (k1[1] + k2[1]) / 2 + 0.6, (k1[2] + k2[2]) / 2], [q[0], q[1] - 0.5, q[2]], 0.075, 0.03])] }; }, count: 1500, size: 0.40, flat: 0.5 },
  cypress: { kind: 'needle', dark: '#1d3a22', light: '#557a44', trunk: '#54402e', make: (r) => { const h = 7 + r.next() * 4, b = []; for (let i = 0; i < 7; i++) { const t = i / 6; b.push([(r.next() - 0.5) * 0.12, 0.9 + t * h, (r.next() - 0.5) * 0.12, 0.78 * Math.sin(0.5 + t * 2.35) + 0.12, h / 8.5, 0.78 * Math.sin(0.5 + t * 2.35) + 0.12]); } return { b, limbs: [[[0, 0, 0], [0, 1.4, 0], 0.16, 0.14]] }; }, count: 520, size: 0.34, flat: 0.1 },
  oak: { kind: 'leaf', dark: '#21401c', light: '#7a9c3c', trunk: '#4e3d2c', make: (r) => { const h = 5 + r.next() * 1.5, b = []; for (let i = 0; i < 13; i++) { const a = i * 2.4, d = i ? 1.3 + r.next() * 2.3 : 0, y = h + 2.6 - d * 0.55 + (r.next() - 0.35) * 2.2; b.push([Math.cos(a) * d, y, Math.sin(a) * d, 1.7 + r.next() * 0.9, 1.35 + r.next() * 0.6, 1.7 + r.next() * 0.9]); } return { b, limbs: [[[0, 0, 0], [0.1, h * 0.55, 0], 0.42, 0.30], ...b.slice(0, 8).map((q) => [[0.1, h * 0.5, 0], [q[0] * 0.8, q[1] - 0.4, q[2] * 0.8], 0.18, 0.05])] }; }, count: 1250, size: 0.44, flat: 0.3 },
  olive: { kind: 'frond', dark: '#4a5a3e', light: '#a5b58a', trunk: '#6d5f50', make: (r) => { const h = 2.2, b = []; for (let i = 0; i < 8; i++) { const a = i * 2.4, d = i ? 0.7 + r.next() * 0.9 : 0; b.push([Math.cos(a) * d, h + 0.9 - d * 0.3 + (r.next() - 0.3) * 0.8, Math.sin(a) * d, 0.9 + r.next() * 0.4, 0.7 + r.next() * 0.3, 0.9 + r.next() * 0.4]); } return { b, limbs: [[[0, 0, 0], [0.15, h * 0.7, 0.05], 0.20, 0.13], ...b.slice(0, 5).map((q) => [[0.15, h * 0.65, 0.05], [q[0] * 0.8, q[1] - 0.2, q[2] * 0.8], 0.08, 0.03])] }; }, count: 520, size: 0.30, flat: 0.3 },
};
const instanceAll = (g, m, spots, shadow) => { const mesh = new THREE.InstancedMesh(g, m, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); spots.forEach((s, i) => mesh.setMatrixAt(i, M.compose(new THREE.Vector3(s[0], s[1], s[2]), q.setFromAxisAngle(Y, s[3]), new THREE.Vector3(s[4], s[4] * (s[5] || 1), s[4])))); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.computeBoundingSphere(); return mesh; };
// spots: [x, y, z, turn, scale][]. Two or three different trees of each kind are enough to hide the repeats.
export function trees(kind, spots, { rng, density = 1, variants = 3, shadow = true } = {}) {
  const s = SPECIES[kind], group = new THREE.Group();
  for (let k = 0; k < Math.min(variants, spots.length); k++) {
    const mine = spots.filter((_, i) => i % variants === k), t = s.make(rng), f = foliage(t.b, { ...s, count: Math.round(s.count * density), size: s.size / Math.sqrt(density), rng }), kit = new Kit(); for (const [a, b, r0, r1] of t.limbs) kit.rod(a, b, r0, s.trunk, 9, r1);
    const bark = kit.mesh(surface({ rough: 0.95, scale: 0.9, wear: 0.5 })); group.add(instanceAll(bark.geometry, bark.material, mine, shadow), instanceAll(f.g, f.m, mine, shadow));
  }
  return group;
}
// A clipped hedge or a bank of flowers along a box.
export function hedge(x, y, z, sx, sy, sz, { rng, kind = 'leaf', dark = '#1b3a1c', light = '#5f8a3a', size = 0.16, density = 26, loose = 0.06 } = {}) {
  const pos = [], nor = [], uvs = [], leaf = [], idx = []; let v = 0; const faces = [[0, 1, sx, sz, 1], [1, 1, sy, sz, 0], [1, -1, sy, sz, 0], [2, 1, sx, sy, 2], [2, -1, sx, sy, 2]], u = new THREE.Vector3(), w = new THREE.Vector3(), N = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [t, s, a, b] of faces) { const n = Math.round(a * b * density); for (let i = 0; i < n; i++) { const p = rng.next() - 0.5, q = rng.next() - 0.5, o = 0.5 * s; if (t === 0) { c.set(p * sx, sy / 2, q * sz); N.set(0, 1, 0); } else if (t === 1) { c.set(o * sx, p * sy, q * sz); N.set(s, 0.35, 0); } else { c.set(p * sx, q * sy, o * sz); N.set(0, 0.35, s); } c.addScaledVector(N, (rng.next() - 0.6) * loose * 2); N.x += (rng.next() - 0.5) * 0.7; N.y += (rng.next() - 0.5) * 0.7; N.z += (rng.next() - 0.5) * 0.7; N.normalize();
    u.set(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5).cross(N).normalize(); w.crossVectors(N, u).addScaledVector(N, (rng.next() - 0.5) * 0.8).normalize(); const k = size * (0.7 + rng.next() * 0.6), h = rng.next(), ph = rng.next(), hy = saturateN((c.y + sy / 2) / sy); for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + c.x + (u.x * e + w.x * f) * k, y + sy / 2 + c.y + (u.y * e + w.y * f) * k, z + c.z + (u.z * e + w.z * f) * k); nor.push(N.x, N.y, N.z); uvs.push((e + 1) / 2, (f + 1) / 2); leaf.push(0.1, h, ph, 0.45 + 0.55 * hy); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, leafMaterial(kind, dark, light)); m.castShadow = true; m.receiveShadow = true; const core = new Kit().box(x, y + sy / 2, z, sx * 0.97, sy * 0.97, sz * 0.94, dark).mesh(surface({ rough: 0.95 })), out = new THREE.Group(); out.add(core, m); return out;
}
