// The places themselves: sea and headland, pine park, garden club, city at night.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, cos, cross, dot, exp, float, floor, fract, fwidth, hash, length, max, min, mix, normalWorld, normalize, positionGeometry, positionWorld, pow, reflect, saturate, sin, smoothstep, step, time, transformNormalToView, uv, vec2, vec3, vec4, uniform } from 'three/tsl';
import { Noise, lerp, smoothstep as sstep } from '../core/math.js';
import { Kit, surface } from './build.js';
import { noise } from './noise-texture.js';
import { hedge, trees } from './nature.js';

const N = new Noise(5), lin = (h) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); };

export function sea(sky, y, { deep = '#0a4a78', shallow = '#1fa9a6', from = 40 } = {}) {
  const m = new THREE.MeshBasicNodeMaterial(), P = positionWorld, d = length(P.sub(cameraPosition)), t = time;
  const n = (s, vx, vz) => noise(P.xz.mul(s).add(vec2(t.mul(vx), t.mul(vz)))).rg.sub(0.5);
  const slope = n(0.011, 0.004, 0.002).mul(0.9).add(n(0.045, -0.011, 0.007).mul(0.9)).add(n(0.17, 0.020, 0.024).mul(0.7)).add(n(0.61, -0.05, 0.03).mul(0.35)), far = exp(d.mul(-0.0035)).mul(0.75).add(0.25);
  m.colorNode = Fn(() => {
    const N2 = normalize(vec3(slope.x.mul(0.42).mul(far), 1, slope.y.mul(0.42).mul(far))), V = normalize(P.sub(cameraPosition)), R = reflect(V, N2).toVar(); R.y.assign(max(R.y, 0.02));
    const f = pow(float(1).sub(saturate(dot(V.negate(), N2))), 5.0).mul(0.62).add(0.03), near = exp(length(P.xz).sub(from).mul(-0.018)), body = mix(lin(deep), lin(shallow), saturate(near)).mul(noise(P.xz.mul(0.006)).r.mul(0.5).add(0.75));
    const refl = sky.base(normalize(R)), s = saturate(dot(normalize(R), sky.u.sun)), glint = pow(s, 380.0).mul(14.0).add(pow(s, 40.0).mul(0.42));
    const foam = smoothstep(0.71, 0.80, noise(P.xz.mul(0.034).add(t.mul(0.006))).g.add(near.mul(0.16)).add(slope.x.mul(0.12))).mul(smoothstep(0.35, 0.95, near)).mul(0.65);
    return mix(mix(body.mul(sky.u.sunCol.mul(0.55).add(0.25)), refl, f).add(sky.u.sunCol.mul(glint)), vec3(0.92, 0.95, 0.95), foam);
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), m); mesh.position.y = y; return mesh;
}

// Land as rings round the court: height(x, z) decides everything.
export function land(height, { grass = '#6d7a3c', dry = '#a08e54', rock = '#c4ab86', from = 34, to = 900, rings = 64, spokes = 220 } = {}) {
  const pos = [], idx = []; for (let j = 0; j <= rings; j++) { const r = from * (to / from) ** (j / rings); for (let i = 0; i <= spokes; i++) { const a = (i / spokes) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, height(x, z, r), z); } }
  for (let j = 0; j < rings; j++) for (let i = 0; i < spokes; i++) { const a = j * (spokes + 1) + i, b = a + spokes + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), P = positionWorld, a = noise(P.xz.mul(0.021)), b = noise(P.xz.mul(0.13)), c = noise(vec2(P.x.add(P.z).mul(0.05), P.y.mul(0.22))), steep = smoothstep(0.86, 0.62, normalWorld.y.add(b.g.mul(0.22)).sub(0.10));
  m.colorNode = mix(mix(lin(grass), lin(dry), smoothstep(0.35, 0.65, a.r.add(b.r.mul(0.3)).sub(0.12))).mul(b.g.mul(0.5).add(0.72)), lin(rock).mul(c.r.mul(0.7).add(0.55)), steep); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
}
// White houses with tiled roofs; windows are drawn by the shader from the wall's own coordinates.
function village(spots, rng, { wall = ['#f4ecdd', '#f8f3e8', '#ecd9bd', '#f2d9c4'], roof = '#b4593a' } = {}) {
  const k = new Kit(); for (const [x, y, z, ry, s] of spots) { const w = (5 + rng.next() * 5) * s, d = (5 + rng.next() * 4) * s, h = (4 + rng.int(3) * 2.6) * s; k.box(x, y + h / 2 - 2, z, w, h + 4, d, rng.pick(wall), ry); const g = new THREE.CylinderGeometry(0.001, 0.72, 1, 4, 1).rotateY(Math.PI / 4); g.scale(w * 1.04, 1.5 * s, d * 1.04); k.geo(g, roof, new THREE.Matrix4().makeRotationY(ry).setPosition(x, y + h + 0.75 * s, z)); if (rng.chance(0.5)) k.box(x + 1.4 * s, y + h + 1.2 * s, z, 0.7 * s, 1.6 * s, 0.7 * s, '#e8dcc8', ry); }
  const m = surface({ rough: 0.9, scale: 0.06, wear: 0.16 }), c = m.colorNode, P = positionWorld, q = vec2(P.x.add(P.z).mul(0.42), P.y.mul(0.38)), f = fract(q), win = step(abs(f.x.sub(0.5)), 0.17).mul(step(abs(f.y.sub(0.5)), 0.27)).mul(step(abs(normalWorld.y), 0.3)).mul(step(0.35, hash(floor(q.x).add(floor(q.y).mul(57)).add(500))));
  m.colorNode = mix(c, vec3(0.10, 0.14, 0.18), win.mul(0.85)); return k.mesh(m, { cast: false });
}

export const SCENERY = {
  cove({ sky, tier, rng }) {
    const g = new THREE.Group(), SEA = -13;
    // Sea lies beyond the far end and to the left; the headland and village rise behind the near end.
    const height = (x, z, r) => {
      const a = Math.atan2(x, -z), coast = sstep(1.05, 1.9, Math.abs(a + 0.25)), plateau = r < 46 ? 1 : 0, n = N.fbm2(x * 0.010 + 3, z * 0.010, 5), hill = coast * (sstep(44, 230, r) * (70 + 60 * n) + sstep(200, 620, r) * 90 * (0.7 + n)) - (1 - coast) * sstep(36, 58, r) * 40;
      const isle = Math.exp(-(((x + 330) / 95) ** 2) - (((z + 560) / 60) ** 2)) * (72 + 40 * n) + Math.exp(-(((x - 250) / 130) ** 2) - (((z + 720) / 70) ** 2)) * (95 + 50 * n) + Math.exp(-(((x - 20) / 45) ** 2) - (((z + 780) / 40) ** 2)) * 46;
      return (r < 36 ? -0.35 : -0.35 + hill + n * 5 * sstep(36, 60, r) * (1 - plateau * 0.5)) + (coast < 0.5 ? isle : 0);
    };
    g.add(land(height, { grass: '#5f7038', dry: '#b09a5c', rock: '#d0b48c', rings: tier.order > 1 ? 90 : 56, spokes: tier.order > 1 ? 300 : 180 }), sea(sky, SEA));
    const spots = []; for (let i = 0; i < 2600 && spots.length < 230; i++) { const a = 1.5 + rng.next() * 3.2, r = 66 + rng.next() ** 1.4 * 210, x = Math.sin(a) * r, z = -Math.cos(a) * r, y = height(x, z, r); if (y > 2 && y < 95 && spots.every((s) => Math.hypot(s[0] - x, s[2] - z) > 9)) spots.push([x, y, z, rng.next() * 3.14, 0.85 + rng.next() * 0.5]); } g.add(village(spots, rng));
    const t = (list) => list.map(([x, z, s]) => [x, height(x, z, Math.hypot(x, z)) - 0.2, z, rng.next() * 6.28, s]);
    g.add(trees('pine', t([[-15.5, -23.5, 0.82], [15.8, -24.5, 0.95], [-21, -19, 0.9], [22, -17, 0.8], [18, 22, 0.9], [-17, 24, 1], [25, 12, 1.05], [28, 25, 1.1], [-8, 33, 1.0], [12, 34, 1.1]]), { rng, density: tier.order > 1 ? 1 : 0.6 }));
    const cy = []; for (let i = 0; i < 44; i++) { const a = 1.6 + rng.next() * 2.9, r = 38 + rng.next() * 95; cy.push([Math.sin(a) * r, -Math.cos(a) * r, 0.9 + rng.next() * 0.6]); } g.add(trees('cypress', t(cy), { rng, shadow: false, density: 0.8 }));
    // Terrace wall, planters of bougainvillea, and boats.
    const k = new Kit(); for (const [x, z, sx, sz] of [[0, -27.2, 46, 0.5], [-26.5, -2, 0.5, 50]]) k.box(x, 0.45, z, sx, 1.6, sz, '#f3eadb'); k.box(0, -0.42, 0, 56, 0.5, 58, '#d9c3a0'); g.add(k.mesh(surface({ rough: 0.9, scale: 0.2 })));
    for (const [x, z, sx, sz] of [[-12.8, -20.3, 4.2, 1.1], [12.8, -20.3, 4.2, 1.1], [-12.9, 20.3, 4.0, 1.1], [12.9, 20.3, 4.0, 1.1]]) g.add(hedge(x, 0, z, sx, 1.15, sz, { rng, kind: 'flower', dark: '#5c1440', light: '#f0509a', size: 0.15, density: 34 * (tier.order > 1 ? 1 : 0.6), loose: 0.16 }));
    const b = new Kit(); for (const [x, z, s, r] of [[-120, -210, 1, 0.4], [60, -330, 1.4, 2.0], [-40, -420, 1.3, 1.1], [150, -260, 1.1, 0.2], [-230, -330, 1.5, 0.9]]) { b.geo(new THREE.SphereGeometry(1, 10, 6).scale(1.1 * s, 1.0 * s, 4.6 * s), '#fbf8f0', new THREE.Matrix4().makeRotationY(r).setPosition(x, SEA + 0.4, z)); const sail = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1.2, -3), new THREE.Vector3(0, 13, 0.4), new THREE.Vector3(0.4, 1.2, 4.2)].map((p) => p.multiplyScalar(s))); sail.computeVertexNormals(); b.geo(sail, '#fffaf0', new THREE.Matrix4().makeRotationY(r).setPosition(x, SEA, z)); } g.add(b.mesh(surface({ rough: 0.8, wear: 0.03, side: THREE.DoubleSide }), { cast: false }));
    return g;
  },

  // A sunken park court among umbrella pines, stone terraces and columns.
  pineta({ sky, tier, rng }) {
    const g = new THREE.Group(), height = (x, z, r) => -0.35 + sstep(30, 90, r) * 7 + N.fbm2(x * 0.02, z * 0.02, 4) * 5 * sstep(34, 80, r) + sstep(150, 600, r) * 95 * (0.75 + N.fbm2(x * 0.004 + 9, z * 0.004, 4));
    g.add(land(height, { grass: '#6f7f3e', dry: '#b19a5e', rock: '#bda383', rings: 52, spokes: 180 }));
    const spots = [], y = (x, z) => height(x, z, Math.hypot(x, z)) - 0.2, ring = (n, r0, r1, s0, s1) => { for (let i = 0; i < n; i++) { const a = (i + rng.next() * 0.7) / n * 6.283, r = r0 + rng.next() * (r1 - r0), x = Math.sin(a) * r * 0.86, z = Math.cos(a) * r; spots.push([x, y(x, z), z, rng.next() * 6.28, s0 + rng.next() * (s1 - s0)]); } };
    ring(20, 32, 36, 0.62, 0.78); ring(24, 44, 60, 0.70, 0.95); ring(30, 68, 130, 0.9, 1.3); g.add(trees('pine', spots, { rng, density: tier.order > 1 ? 1 : 0.55, variants: 4 }));
    const cy = []; for (let i = 0; i < 26; i++) { const a = rng.next() * 6.283, r = 60 + rng.next() * 90, x = Math.sin(a) * r, z = Math.cos(a) * r; cy.push([x, y(x, z), z, 0, 1 + rng.next() * 0.7]); } g.add(trees('cypress', cy, { rng, shadow: false, density: 0.7 }));
    const k = new Kit(); k.box(0, -0.42, 0, 62, 0.5, 66, '#cdb694'); // paving
    for (const sg of [-1, 1]) for (let i = -4; i <= 4; i++) { // a colonnade behind each end stand
      const x = i * 4.1, z = sg * 28.6; if (Math.abs(x) < 9) continue; k.rod([x, 0, z], [x, 4.4, z], 0.34, '#e6d8bd', 14, 0.28); k.box(x, 0.12, z, 0.95, 0.35, 0.95, '#d9c8aa'); k.box(x, 4.5, z, 0.86, 0.26, 0.86, '#d9c8aa'); }
    for (const sg of [-1, 1]) for (const o of [-13.0, 13.0]) k.box(o, 4.85, sg * 28.6, 9.6, 0.5, 0.95, '#e6d8bd');
    for (const [x, z] of [[-12.6, -20.6], [12.6, -20.6], [-12.6, 20.6], [12.6, 20.6]]) { k.box(x, 0.45, z, 1.5, 0.9, 1.5, '#d9c8aa'); k.geo(new THREE.LatheGeometry([[0.02, 0], [0.42, 0.02], [0.30, 0.18], [0.62, 0.70], [0.66, 0.95], [0.80, 1.05], [0.74, 1.10], [0.02, 1.02]].map((p) => new THREE.Vector2(...p)), 20), '#c0643c', new THREE.Matrix4().makeTranslation(x, 0.9, z)); }
    g.add(k.mesh(surface({ rough: 0.9, scale: 0.3, wear: 0.34 })));
    g.add(trees('olive', [[-12.6, 1.8, -20.6, 0, 0.55], [12.6, 1.8, -20.6, 1, 0.6], [-12.6, 1.8, 20.6, 2, 0.6], [12.6, 1.8, 20.6, 3, 0.55]], { rng, variants: 2 }));
    return g;
  },

  // A garden club in high summer: hedges, oaks, a white pavilion.
  lawn({ sky, tier, rng }) {
    const g = new THREE.Group(), height = (x, z, r) => -0.06 + N.fbm2(x * 0.012, z * 0.012, 3) * 3 * sstep(40, 90, r) + sstep(140, 700, r) * 42 * (0.8 + N.fbm2(x * 0.003 + 4, z * 0.003, 4));
    g.add(land(height, { grass: '#4f7a2c', dry: '#7f9440', rock: '#8a8a5a', rings: 48, spokes: 160, from: 9 }));
    const d = tier.order > 1 ? 1 : 0.55, H = (x, z, sx, sz, h = 1.7) => g.add(hedge(x, 0, z, sx, h, sz, { rng, density: 24 * d, size: 0.17 / Math.sqrt(d) }));
    H(-13.4, -20.6, 6.0, 1.3); H(13.4, -20.6, 6.0, 1.3); H(-13.4, 20.6, 6.0, 1.3); H(13.4, 20.6, 6.0, 1.3); H(0, -29.4, 60, 1.6, 2.3); H(0, 29.4, 60, 1.6, 2.3);
    for (const [x, z, sx, sz] of [[-13.4, -19.5, 5.6, 0.7], [13.4, -19.5, 5.6, 0.7], [-13.4, 19.5, 5.6, 0.7], [13.4, 19.5, 5.6, 0.7]]) g.add(hedge(x, 0, z, sx, 0.55, sz, { rng, kind: 'flower', dark: '#5b2a86', light: '#d9a6f2', size: 0.13, density: 46 * d, loose: 0.14 }));
    const spots = [], add = (x, z, s) => spots.push([x, height(x, z, Math.hypot(x, z)) - 0.1, z, rng.next() * 6.28, s]); for (const [x, z, s] of [[-19, -31, 1.25], [-9.5, -36, 1.15], [8, -39, 1.3], [21, -32, 1.2], [-28, -18, 1.2], [29, -15, 1.3], [-20, 32, 1.2], [6, 37, 1.3], [20, 34, 1.2], [-8, 40, 1.25], [30, 14, 1.2], [-30, 12, 1.2]]) add(x, z, s);
    for (let i = 0; i < 70; i++) { const a = rng.next() * 6.283, r = 62 + rng.next() * 170; add(Math.sin(a) * r, Math.cos(a) * r, 1.2 + rng.next() * 1.1); } g.add(trees('oak', spots, { rng, density: d, variants: 4 }));
    // Pavilion with a veranda, clock and striped awnings.
    const k = new Kit(), W = '#f6f3ea', G = '#1f5a3c', R = '#7d8790'; for (const sg of [-1, 1]) { const z = sg * 45, x = sg * -25; k.box(x, 2.6, z, 22, 5.2, 8, W); k.box(x, 0.35, z - sg * 5.4, 23, 0.7, 3.2, '#d8d0bd'); for (let i = -5; i <= 5; i++) { k.rod([x + i * 2.1, 0.7, z - sg * 6.6], [x + i * 2.1, 3.5, z - sg * 6.6], 0.09, W); if (i < 5) { k.box(x + (i + 0.5) * 2.1, 2.1, z - sg * 4.02, 1.2, 2.3, 0.06, '#26343c'); k.box(x + (i + 0.5) * 2.1, 3.3, z - sg * 4.05, 1.4, 0.10, 0.10, G); } } k.box(x, 3.62, z - sg * 5.4, 23.4, 0.18, 3.6, G, 0, sg * 0.10); const rf = new THREE.CylinderGeometry(0.30, 0.72, 1, 4, 1).rotateY(Math.PI / 4); rf.scale(23.5, 3.2, 10); k.geo(rf, R, new THREE.Matrix4().makeTranslation(x, 6.8, z)); k.box(x, 8.8, z, 2.6, 2.6, 2.6, W); const tp = new THREE.CylinderGeometry(0.02, 0.72, 1, 4, 1).rotateY(Math.PI / 4); tp.scale(3.2, 1.8, 3.2); k.geo(tp, G, new THREE.Matrix4().makeTranslation(x, 11, z)); k.geo(new THREE.CylinderGeometry(0.8, 0.8, 0.1, 24).rotateX(Math.PI / 2), '#fdfcf5', new THREE.Matrix4().makeTranslation(x, 8.9, z - sg * 1.35)); k.box(x, 9.15, z - sg * 1.42, 0.07, 0.6, 0.04, '#111'); k.box(x + 0.18, 8.9, z - sg * 1.42, 0.42, 0.07, 0.04, '#111'); }
    g.add(k.mesh(surface({ rough: 0.8, scale: 0.12, wear: 0.10 })));
    return g;
  },

  // A rooftop court with the city all round it, after rain.
  skyline({ sky, tier, rng, world }) {
    const g = new THREE.Group(), k = new Kit(); k.box(0, -0.42, 0, 58, 0.5, 64, '#20222c'); k.box(0, -30, 0, 60, 58, 66, '#191b25');
    for (const [x, z, sx, sz] of [[0, -31.6, 58, 0.3], [0, 31.6, 58, 0.3], [-28.6, 0, 0.3, 63], [28.6, 0, 0.3, 63]]) k.box(x, 0.55, z, sx, 1.5, sz, '#2b2e3c');
    for (const [x, z] of [[-22, -27], [22, -27.5], [-22, 27], [23, 27]]) { k.box(x, 0.9, z, 4.2, 2.2, 3.2, '#3a3f4e'); k.box(x, 2.1, z, 3.0, 0.3, 2.4, '#4a5064'); } // plant rooms
    for (const sg of [-1, 1]) { const x = sg * 24, z = sg * -20; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.rod([x + a * 1.2, 0, z + b * 1.2], [x + a, 4, z + b], 0.09, '#3b3a3a'); k.rod([x, 4, z], [x, 7.4, z], 1.7, '#5a4334', 20); k.rod([x, 7.4, z], [x, 8.7, z], 1.85, '#3c3f46', 20, 0.05); } // water towers
    g.add(k.mesh(surface({ rough: 0.55, wear: 0.3 })));
    // Towers: windows are lit by a hash of their own place in the grid.
    const n = 460, geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.3 }), P = positionWorld, nm = abs(normalWorld), across = nm.x.greaterThan(0.5).select(P.z, P.x), id = attribute('tint', 'vec3');
    const cell = vec2(across.div(id.y.mul(0.7).add(1.15)), P.y.div(2.3)), f = fract(cell), c = floor(cell), on = hash(c.x.add(c.y.mul(157)).add(id.x.mul(9973)).add(4000)), fade = fwidth(cell.x).add(fwidth(cell.y)), pane = mix(step(abs(f.x.sub(0.5)), 0.34).mul(step(abs(f.y.sub(0.5)), 0.30)), float(0.40), saturate(fade.mul(1.4)));
    const warmth = hash(c.x.mul(3.1).add(c.y.mul(71)).add(id.x.mul(77)).add(900)), lit = step(mix(0.45, 0.80, id.z), on).mul(pane).mul(step(nm.y, 0.5)), tone = mix(vec3(1.0, 0.66, 0.32), vec3(0.62, 0.80, 1.0), step(0.72, warmth)), crown = smoothstep(0.985, 1.0, uv().y).mul(step(nm.y, 0.5)).mul(step(0.70, id.x));
    m.colorNode = mix(vec3(0.018, 0.022, 0.036), vec3(0.05, 0.05, 0.075), id.y); m.emissiveNode = tone.mul(lit).mul(on.mul(1.5).add(0.25)).add(mix(vec3(0.1, 0.9, 1.0), vec3(1.0, 0.15, 0.55), step(0.85, id.x)).mul(crown).mul(2.6)); const tint = new Float32Array(n * 3), towers = new THREE.InstancedMesh(geo, m, n), M = new THREE.Matrix4(); let i = 0;
    while (i < n) { const a = rng.next() * 6.283, r = 105 + rng.next() ** 1.4 * 640, w = 14 + rng.next() * 18, h = (10 + rng.next() ** 2.6 * 190) * Math.min(1, 0.22 + (r - 105) / 210) * (0.75 + 0.5 * N.n2(Math.sin(a) * 2 + 5, Math.cos(a) * 2)); M.makeScale(w, h + 62, 12 + rng.next() * 20).setPosition(Math.round(Math.sin(a) * r / 6) * 6, -62, Math.round(Math.cos(a) * r / 6) * 6); towers.setMatrixAt(i, M); tint.set([rng.next(), rng.next(), rng.next()], i * 3); i++; }
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3)); towers.computeBoundingSphere(); towers.castShadow = false; g.add(towers);
    const street = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial()); street.material.colorNode = vec3(1.0, 0.55, 0.22).mul(pow(noise(P.xz.mul(0.02)).r, 3.0)).mul(max(step(0.86, fract(P.x.div(48))), step(0.86, fract(P.z.div(48))))).mul(0.8).add(vec3(0.006, 0.007, 0.014)); street.position.y = -61; g.add(street);
    // Floodlight masts, with haze lit by the lamps. Its strength goes in opacity, not colour, which keeps
    // it out of the normals that ambient occlusion reads.
    const mast = new Kit(), lamp = new THREE.MeshBasicNodeMaterial({ fog: false }), glow = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); lamp.colorNode = vec3(9.0, 9.6, 11.0); { const q = uv(), v = normalize(cameraPosition.sub(P)), rim = pow(abs(dot(normalize(normalWorld), v)), 1.8); glow.colorNode = vec3(0.60, 0.72, 1.0); glow.opacityNode = rim.mul(pow(q.y, 2.2)).mul(noise(P.xz.mul(0.03).add(time.mul(0.004))).r.mul(0.7).add(0.5)).mul(0.17); }
    for (const [x, z] of [[-14.5, -13], [14.5, -13], [-14.5, 13], [14.5, 13]]) { const top = new THREE.Vector3(x, 14.2, z), aim = new THREE.Vector3(x * 0.12, 0, z * 0.42), d = aim.clone().sub(top), l = d.length(); mast.rod([x, 0, z], [x, 14.2, z], 0.16, '#3a3f52', 10, 0.10); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()), hold = new THREE.Group(); hold.position.copy(top); hold.quaternion.copy(q);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const p = new THREE.Mesh(new THREE.CircleGeometry(0.20, 16), lamp); p.position.set((a - 1.5) * 0.52, (b - 0.5) * 0.52, 0.09); hold.add(p); } const fr = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.15, 0.14), new THREE.MeshStandardNodeMaterial({ color: '#2a2e3d', roughness: 0.5 })); hold.add(fr); g.add(hold);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 7.2, l, 36, 1, true).translate(0, -l / 2, 0), glow); cone.position.copy(top); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()); cone.renderOrder = 5; cone.userData.noReflect = true; g.add(cone); }
    g.add(mast.mesh(surface({ rough: 0.4, metal: 0.6, wear: 0.05 })));
    return g;
  },
};
