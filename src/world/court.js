// The playing surface with its painted lines, the marks left on it, and the net.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraPosition, dot, float, floor, fract, fwidth, instanceIndex, length, max, min, mix, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, pow, reflector, saturate, sin, cos, smoothstep, step, time, uniform, uv, vec2, vec3, vec4, normalMap, transformNormalToView, exp, screenUV, uniformArray, int } from 'three/tsl';
import { ARENA, COURT, netHeight } from '../sim/court.js';
import { still } from './build.js';
import { noise } from './noise-texture.js';

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
// How much of a pixel a painted band covers, so lines never crawl or alias far away.
const band = (d, half) => { const w = fwidth(d).mul(0.75).add(1e-4); return saturate(half.sub(abs(d)).div(w).add(0.5)).mul(min(float(1), half.div(w).mul(2.0).add(0.15))); };
const stripe = (d, half) => band(d, float(half));

export function linesMask(p) {
  const x = p.x, z = abs(p.y), { L, W, DW, SERVICE } = COURT, h = 0.025;
  const within = (v, lim) => step(abs(v), lim);
  // Lines are measured to their outside edge.
  const base = stripe(z.sub(L - 0.05), 0.05).mul(within(x, DW)), side = stripe(abs(x).sub(W - h), h).mul(step(z, L)), tram = stripe(abs(x).sub(DW - h), h).mul(step(z, L));
  const serv = stripe(z.sub(SERVICE - h), h).mul(within(x, W)), mid = stripe(x, h).mul(step(z, SERVICE)), tick = stripe(x, h).mul(step(L - 0.15, z)).mul(step(z, L));
  return max(max(max(base, side), max(tram, serv)), max(mid, tick));
}

export function courtMaterial(kind, colors, tier, night) {
  const inner = uniform(lin(colors.inner)), outer = uniform(lin(colors.outer)), m = new THREE.MeshStandardNodeMaterial(), p = positionWorld.xz, detail = tier.detail;
  const n1 = noise(p.mul(0.045)), n2 = noise(p.mul(0.31)), n3 = noise(p.mul(2.3)), grain = noise(p.mul(11.0)), near = smoothstep(26.0, 6.0, length(positionWorld.sub(cameraPosition)));
  const inside = step(abs(p.x), COURT.DW).mul(step(abs(p.y), COURT.L)), line = linesMask(p), base = abs(abs(p.y).sub(COURT.L + 0.35));
  // Where feet spend the match: behind the baselines, and a little on the service lines.
  const worn = exp(base.mul(base).mul(-0.45)).mul(exp(p.x.mul(p.x).mul(-0.055)));
  let col, rough = float(0.8), bump = null;
  if (kind === 'hard') {
    col = mix(outer, inner, inside); col = col.mul(n1.r.mul(0.34).add(0.83)).mul(n2.r.mul(0.20).add(0.90)).mul(n3.g.mul(0.14).add(0.93)).mul(grain.g.mul(0.42).mul(near).add(float(1).sub(near.mul(0.21))));
    const scuff = noise(vec2(p.x.mul(0.6), p.y.mul(3.1))).g; col = col.mul(float(1).sub(worn.mul(smoothstep(0.55, 0.85, scuff)).mul(0.16)));
    col = mix(col, vec3(0.86, 0.86, 0.82).mul(grain.g.mul(0.12).add(0.93)), line.mul(float(0.96).sub(worn.mul(n3.g).mul(0.35))));
    rough = float(0.50).add(grain.g.mul(0.22)).sub(n1.r.mul(0.12)).add(line.mul(0.1)); bump = grain.g;
  } else if (kind === 'clay') {
    // Brushed in long arcs, darker where it is damp.
    const arc = noise(vec2(length(p.add(vec2(0, 40.0))).mul(1.6), p.x.mul(0.02))).g, damp = smoothstep(0.42, 0.72, n1.r);
    col = mix(outer, inner, saturate(inside.mul(0.6).add(0.4))).mul(arc.mul(0.16).add(0.92)).mul(mix(1.06, 0.84, damp)).mul(grain.g.mul(near).mul(0.36).add(float(1).sub(near.mul(0.18)))).mul(n3.b.mul(0.10).add(0.95));
    col = mix(col, col.mul(1.13), worn.mul(n2.r));
    col = mix(col, mix(vec3(0.84, 0.82, 0.76), col, smoothstep(0.35, 0.95, n3.r.add(n2.g.mul(0.4)).add(worn.mul(0.25))).mul(0.55)), line);
    rough = float(0.94).sub(damp.mul(0.10)); bump = grain.g.add(n3.b.mul(0.5));
  } else if (kind === 'grass') {
    // Mown in alternate directions: each stripe is lighter when it leans away from the eye.
    const away = normalize(positionWorld.sub(cameraPosition)), way = step(0.5, fract(p.x.div(2.742).add(0.25))).mul(2.0).sub(1.0), lean = away.z.mul(way), blade = noise(vec2(p.x.mul(9.0), p.y.mul(3.2))).g;
    col = mix(outer, inner, inside.mul(0.5).add(0.5)).mul(lean.mul(0.20).add(1.0)).mul(n2.r.mul(0.30).add(0.85)).mul(blade.mul(0.75).mul(near).add(float(1).sub(near.mul(0.37)))).mul(n1.g.mul(0.18).add(0.91));
    const bare = saturate(worn.mul(1.35).mul(smoothstep(0.30, 0.62, n2.r.mul(0.6).add(n3.r.mul(0.5)))));
    col = mix(col, vec3(0.42, 0.33, 0.17).mul(blade.mul(0.4).add(0.75)), bare.mul(0.62));
    col = mix(col, vec3(0.80, 0.81, 0.76).mul(blade.mul(0.35).add(0.72)), line.mul(0.90)); rough = float(0.88); bump = blade;
  } else {
    // Night: polished acrylic after rain, with thin water where the floor dips.
    const wet = smoothstep(0.40, 0.66, n1.r.mul(0.7).add(n2.r.mul(0.3)));
    col = mix(outer, inner, inside).mul(n2.r.mul(0.12).add(0.94)).mul(mix(1.0, 0.62, wet)); col = mix(col, vec3(0.80, 0.82, 0.88), line.mul(0.96));
    rough = mix(float(0.34).add(grain.g.mul(0.12)), 0.07, wet); m.userData.wet = wet; bump = grain.g.mul(wet.oneMinus());
    if (tier.reflect > 0) {
      const r = reflector({ resolutionScale: tier.reflect, generateMipmaps: true, bounces: false }); r.target.rotateX(-Math.PI / 2); m.userData.reflector = r;
      r.uvNode = r.uvNode.add(vec2(n3.g.sub(0.5), grain.g.sub(0.5)).mul(mix(0.030, 0.004, wet)));
      const view = normalize(cameraPosition.sub(positionWorld)), fres = pow(float(1).sub(saturate(view.y)), 4.0).mul(0.72).add(0.06);
      m.emissiveNode = r.level(mix(3.2, 0.6, wet)).rgb.mul(fres).mul(mix(0.55, 1.0, wet)).mul(line.mul(-0.4).add(1.0));
    }
  }
  m.colorNode = col; m.roughnessNode = saturate(rough); m.metalnessNode = float(0);
  if (detail > 0 && bump) { // tilt the normal by the slope of the grain, close to the camera only
    const k = near.mul(kind === 'clay' ? 0.55 : kind === 'grass' ? 0.9 : 0.35), g = noise(p.mul(11.0).add(vec2(0.004, 0))).g, h = noise(p.mul(11.0).add(vec2(0, 0.004))).g;
    m.normalNode = transformNormalToView(normalize(vec3(grain.g.sub(g).mul(k), 1, grain.g.sub(h).mul(k))));
  }
  m.userData.colors = { inner, outer };
  return m;
}

// Ball marks, footprints and slides: a ring of flat stains that fade as new ones come.
export class Marks {
  constructor(kind, tier) {
    this.kind = kind; this.max = kind === 'clay' ? 420 : 160; this.i = 0;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); g.instanceCount = this.max;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('place', this.a); g.setAttribute('look', this.b);
    this.now = uniform(0);
    // place: x, z, turn, birth. look: width, length, kind (0 ball, 1 foot, 2 slide), strength.
    const pl = attribute('place', 'vec4'), lk = attribute('look', 'vec4'), P = positionGeometry, s = sin(pl.z), c = cos(pl.z), x = P.x.mul(lk.x), z = P.z.mul(lk.y), m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.positionNode = still(vec3(x.mul(c).add(z.mul(s)).add(pl.x), 0.004, z.mul(c).sub(x.mul(s)).add(pl.y)));
    const q = P.xz.mul(2.0), r = length(q), nn = noise(positionWorld.xz.mul(1.9)).g, ball = smoothstep(1.0, 0.72, r).mul(smoothstep(0.25, 0.85, r).mul(0.5).add(0.5));
    const foot = smoothstep(1.0, 0.86, length(vec2(q.x.mul(1.12), q.y))).mul(step(0.32, fract(q.y.mul(4.2)))).mul(step(0.10, abs(q.y.add(0.22)))), slide = smoothstep(1.0, 0.6, abs(q.x)).mul(smoothstep(1.0, 0.75, abs(q.y))).mul(noise(vec2(P.x.mul(1.4).add(pl.x), P.z.mul(0.12))).g.mul(1.2));
    const shape = lk.z.lessThan(0.5).select(ball, lk.z.lessThan(1.5).select(foot, slide)), rim = lk.z.lessThan(0.5).select(smoothstep(0.62, 0.95, r), 0);
    const dark = kind === 'clay' ? vec3(0.27, 0.085, 0.03) : kind === 'grass' ? vec3(0.24, 0.20, 0.09) : vec3(0.02, 0.03, 0.05), light = kind === 'clay' ? vec3(0.74, 0.36, 0.20) : vec3(0.5, 0.5, 0.45);
    m.colorNode = mix(dark, light, rim.mul(0.8)); m.opacityNode = shape.mul(lk.w).mul(nn.mul(0.6).add(0.55)).mul(saturate(float(1).sub(this.now.sub(pl.w).div(kind === 'clay' ? 160.0 : 26.0)))); m.roughness = 0.95;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; for (let i = 0; i < this.max; i++) this.b.setW(i, 0);
  }
  add(x, z, turn, w, l, kind, strength) { const i = this.i; this.i = (i + 1) % this.max; this.a.setXYZW(i, x, z, turn, this.now.value); this.b.setXYZW(i, w, l, kind, strength); this.a.needsUpdate = this.b.needsUpdate = true; }
  clear() { for (let i = 0; i < this.max; i++) this.b.setW(i, 0); this.b.needsUpdate = true; }
}

// Grass you can see the blades of. A square patch of them travels with a low camera; each blade keeps its
// own place on the lawn, so nothing slides. From the high playing view it is switched off.
export class Lawn {
  constructor(colors, tier) {
    const n = Math.round(150000 * tier.grass), SIZE = 11, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.62, 0.55, 0, 0.62, 0.55, 0, 0, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(5).fill([0, 1, 0]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); g.instanceCount = n;
    const seed = new Float32Array(n * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); this.at = uniform(new THREE.Vector2());
    const S = attribute('seed', 'vec4'), P = positionGeometry, m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.62 }), inner = lin(colors.inner), outer = lin(colors.outer);
    // Wrap the fixed lattice position into the patch round the camera.
    const base = S.xy.mul(SIZE), p = base.add(floor(this.at.sub(base).div(SIZE).add(0.5)).mul(SIZE)).toVar(), d = length(p.sub(this.at)).div(SIZE * 0.5), edge = smoothstep(1.0, 0.55, d);
    const N2 = noise(p.mul(0.31)).level(0), way = step(0.5, fract(p.x.div(2.742).add(0.25))).mul(2.0).sub(1.0), b = abs(abs(p.y).sub(COURT.L + 0.35)), worn = exp(b.mul(b).mul(-0.45)).mul(exp(p.x.mul(p.x).mul(-0.055))), bare = saturate(worn.mul(1.35).mul(smoothstep(0.30, 0.62, N2.r.mul(0.6).add(noise(p.mul(2.3)).level(0).r.mul(0.5)))));
    const on = step(abs(p.x), 9.5).mul(step(abs(p.y), 18.4)), h = S.z.mul(0.013).add(0.013).mul(bare.mul(-0.75).add(1.0)).mul(edge).mul(on), a = S.w.mul(6.2832), wide = float(0.0021).mul(S.z.mul(0.5).add(0.75)), t = P.y.mul(P.y), gust = sin(time.mul(1.6).add(p.x.mul(1.7)).add(p.y.mul(0.9))).mul(0.0022);
    m.positionNode = still(vec3(p.x.add(cos(a).mul(P.x).mul(wide)).add(sin(a).mul(t).mul(h).mul(0.55)).add(gust.mul(t)), P.y.mul(h), p.y.add(sin(a).mul(P.x).mul(wide)).add(way.mul(t).mul(h).mul(0.8)).add(cos(a).mul(t).mul(h).mul(0.35))));
    const line = (v, w) => step(abs(v), w), ax = abs(p.x), az = abs(p.y), paint = max(max(line(az.sub(COURT.L - 0.05), 0.05).mul(step(ax, COURT.DW)), max(line(ax.sub(COURT.W - 0.025), 0.025), line(ax.sub(COURT.DW - 0.025), 0.025)).mul(step(az, COURT.L))), max(line(az.sub(COURT.SERVICE - 0.025), 0.025).mul(step(ax, COURT.W)), line(p.x, 0.025).mul(step(az, COURT.SERVICE))));
    const col = mix(outer, inner, step(ax, COURT.DW).mul(step(az, COURT.L)).mul(0.5).add(0.5)).mul(N2.r.mul(0.30).add(0.85)).mul(S.z.mul(0.5).add(0.75)); m.colorNode = mix(mix(col, vec3(0.42, 0.33, 0.17), bare.mul(0.6)), vec3(0.80, 0.81, 0.76), paint.mul(0.9)).toVarying().mul(P.y.mul(0.75).add(0.5)); m.normalNode = transformNormalToView(normalize(vec3(sin(a).mul(0.35), 1, cos(a).mul(0.35).add(way.mul(0.25)))));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
  }
  update(cam, look) { const low = cam.position.y < 3.4; this.mesh.visible = low; if (low) { cam.getWorldDirection(look); this.at.value.set(cam.position.x + look.x * 4.2, cam.position.z + look.z * 4.2); } }
}

export class Net {
  constructor(post = '#2b3a34') {
    const W = COURT.POST, g = new THREE.PlaneGeometry(W * 2, 1, 160, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), v = p.getY(i) + 0.5; p.setXYZ(i, x, v * netHeight(x), 0); } g.computeVertexNormals();
    this.hit = uniform(new THREE.Vector4(0, 0.6, 0, 0)); this.age = uniform(10); // x, y, unused, strength
    const u = this.hit, P = positionGeometry, near = exp(P.xy.sub(u.xy).length().mul(-2.4)), swing = sin(this.age.mul(21.0).sub(P.xy.sub(u.xy).length().mul(5.0))).mul(exp(this.age.mul(-3.6))).mul(near).mul(u.w), loose = smoothstep(0.0, 0.5, P.y).mul(0.6).add(0.4), breeze = sin(time.mul(1.7).add(P.x.mul(1.3))).mul(0.006).mul(P.y);
    const pos = vec3(P.x, P.y, swing.mul(loose).add(breeze)), holes = (c) => { const f = c.div(0.045), d = abs(fract(f).sub(0.5)), w = fwidth(f); return saturate(smoothstep(float(0.052).add(w), max(float(0.052).sub(w), 0), abs(float(0.5).sub(d))).mul(max(float(0.052).div(w.mul(0.5).add(0.052)), 0.30))); };
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, roughness: 0.9 }); m.positionNode = still(pos);
    const top = uniform(0), hx = mix(COURT.NET_C, COURT.NET_P, abs(P.x).div(W)), tape = step(hx.sub(0.062), P.y), strap = step(abs(P.x), 0.026), white = max(tape, max(strap, step(P.y, 0.02)));
    m.colorNode = mix(vec3(0.012, 0.016, 0.014), vec3(0.82, 0.82, 0.78).mul(noise(P.xy.mul(3.0)).g.mul(0.12).add(0.92)), white); m.opacityNode = max(white, max(holes(P.x.add(P.z)), holes(P.y)).mul(0.92)); m.alphaTest = 0.02;
    this.group = new THREE.Group(); const net = new THREE.Mesh(g, m); net.castShadow = true; net.receiveShadow = true; net.renderOrder = 2; this.group.add(net);
    const pm = new THREE.MeshStandardNodeMaterial({ color: post, roughness: 0.4, metalness: 0.5 }); for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, COURT.NET_P + 0.04, 14), pm); c.position.set(s * (W + 0.03), (COURT.NET_P + 0.04) / 2, 0); c.castShadow = true; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 8), pm); cap.position.set(s * (W + 0.03), COURT.NET_P + 0.04, 0); this.group.add(c, cap); }
    // Its shadow is the net's own holes, too fine for the shadow map, so the map gets a thin solid tape only.
    net.castShadow = false; const tapeShadow = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.06, 0.02), new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false })); tapeShadow.position.y = 0.96; tapeShadow.castShadow = true; this.group.add(tapeShadow);
  }
  shake(x, y, k) { this.hit.value.set(x, y, 0, k); this.age.value = 0; }
  update(dt) { this.age.value += dt; }
}
