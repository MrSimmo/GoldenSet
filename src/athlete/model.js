// Loads baked bodies and heads, joins them into one skinned mesh per player, and paints them.
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, uniform, uniformArray, positionGeometry, vec2, vec3, float, int, mix, smoothstep, saturate, abs, max, min, length, dot, normalize, acos, sin, step, fract, floor, pow,
  mx_noise_float, normalWorld, cameraPosition, positionWorld, sign,
} from 'three/tsl';
import { BIND, BONES, PART } from './skeleton.js';
import { LOOKS } from './looks.js';

const cache = new Map();
export function loadPart(name) {
  if (!cache.has(name)) cache.set(name, (async () => {
    const res = await fetch(new URL(`../../assets/data/${name}.bin`, import.meta.url));
    if (!res.ok) throw new Error(`Could not load ${name}: ${res.status}`);
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    // Layout: see tools/bake-athletes.mjs.
    const [n, ni] = new Uint32Array(buf, 0, 2), B = new Uint8Array(buf, 8), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), idx = new Uint32Array(ni); let at = 0;
    const wide = (len, put) => { let v = 0; for (let i = 0; i < len; i++) { const z = B[at + i] | (B[at + len + i] << 8); v += z & 1 ? -(z + 1) / 2 : z / 2; put(i, v); } at += len * 2; };
    for (let c = 0; c < 3; c++) wide(n, (i, v) => { pos[i * 3 + c] = (v / 8191) * 2.2; });
    for (let c = 0; c < 2; c++) { let v = 0; for (let i = 0; i < n; i++) { v = ((v + B[at++]) << 24) >> 24; nor[i * 3 + c] = v / 127; } }
    for (let i = 0; i < n * 3; i += 3) { let x = nor[i], y = nor[i + 1]; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const t = x; x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(t)) * (y < 0 ? -1 : 1); } const l = Math.hypot(x, y, z) || 1; nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l; }
    const ao = B.subarray(at, at + n), part = B.subarray(at + n, at + n * 2); at += n * 2;
    for (const out of [si, sw]) for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) out[i * 4 + c] = B[at++];
    wide(ni, (i, v) => { idx[i] = v; }); return { n, pos, nor, ao, part, si, sw, idx };
  })());
  return cache.get(name);
}

export function joinGeometry(list) {
  const n = list.reduce((a, p) => a + p.n, 0), ni = list.reduce((a, p) => a + p.idx.length, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), info = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const p of list) {
    pos.set(p.pos, v * 3); nor.set(p.nor, v * 3);
    for (let i = 0; i < p.n; i++) { info[(v + i) * 2] = p.part[i]; info[(v + i) * 2 + 1] = p.ao[i] / 255; }
    si.set(p.si, v * 4); for (let i = 0; i < p.n * 4; i++) sw[v * 4 + i] = p.sw[i] / 255;
    for (let i = 0; i < p.idx.length; i++) idx[k + i] = p.idx[i] + v;
    v += p.n; k += p.idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('info', new THREE.BufferAttribute(info, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.2);
  return g;
}

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
const ROUGH = [0.52, 0.12, 0.8, 0.5, 0.82, 0.78, 0.84, 0.8, 0.88, 0.5, 0.55, 0.95, 0.8, 0.8];

// One material per player: colours are uniforms, so changing kit costs nothing.
export function athleteMaterial(id, kit, detail = 2) {
  const look = LOOKS[id], H = BIND[look.body].head, fem = look.body === 'f' ? 1 : 0;
  const u = {
    colors: uniformArray(new Array(14).fill(0).map(() => new THREE.Vector3(1, 1, 1)), 'vec3'), second: uniform(new THREE.Vector3(1, 1, 1)), pattern: uniform(0, 'int'),
    blink: uniform(0), gaze: uniform(new THREE.Vector2(0, 0)), beard: uniform(look.beard || 0), eyeSize: uniform(look.face.eye), tilt: uniform(look.face.tilt), flush: uniform(0),
  };
  const m = new THREE.MeshPhysicalNodeMaterial(), rough = uniformArray(ROUGH, 'float');
  const info = attribute('info', 'vec2'), part = int(info.x.add(0.5)), occ = info.y, P = positionGeometry, isP = (n) => part.equal(PART[n]);
  const h = P.sub(vec3(0, H[1] + 0.075, -0.004)), ax = abs(h.x);

  m.colorNode = Fn(() => {
    const c = u.colors.element(part).toVar();
    If(isP('skin'), () => {
      const red = c.mul(vec3(1.10, 0.66, 0.58)), g = (x, y, z, r) => saturate(float(1).sub(length(vec3(ax.sub(x), h.y.sub(y), h.z.sub(z))).div(r)));
      const blotch = mx_noise_float(P.mul(26.0)).mul(0.05).add(mx_noise_float(P.mul(90.0)).mul(0.025));
      c.mulAssign(blotch.add(1.0));
      c.assign(mix(c, red, max(max(g(0.044, -0.022, -0.078, 0.032).mul(0.55), g(0, -0.034, -0.112, 0.022).mul(0.45)), g(0.085, 0, 0.012, 0.03).mul(0.4)).mul(u.flush.add(1.0))));
      // Lips
      const lx = ax.div(0.0310), rise = pow(saturate(lx), 1.7).mul(0.0058), up = float(-0.0512).sub(lx.mul(lx).mul(0.0078)).add(rise).sub(smoothstep(0.16, 0.0, lx).mul(0.0016)), lo = float(-0.0745).add(lx.mul(lx).mul(0.0110)).add(rise);
      const lip = smoothstep(0.0012, -0.0012, h.y.sub(up)).mul(smoothstep(-0.0012, 0.0012, h.y.sub(lo))).mul(smoothstep(1.02, 0.92, lx)).mul(step(h.z, -0.06));
      c.assign(mix(c, c.mul(vec3(0.86, 0.50, 0.50)), lip.mul(0.70)));
      c.mulAssign(mix(1.0, 0.22, smoothstep(0.0013, 0.0004, abs(h.y.add(0.0615).sub(rise))).mul(step(lx, 1.04)).mul(step(h.z, -0.06))));
      // Stubble along the jaw and lip
      const jaw = smoothstep(-0.026, -0.052, h.y.add(ax.mul(0.10))).mul(smoothstep(0.030, 0.008, h.z)).mul(smoothstep(-0.125, -0.108, h.y)), tash = smoothstep(0.034, 0.022, ax).mul(smoothstep(-0.055, -0.050, h.y)).mul(smoothstep(-0.036, -0.043, h.y)).mul(step(h.z, -0.07));
      const hairs = mx_noise_float(P.mul(vec3(900, 500, 900))).mul(0.35).add(0.75);
      c.assign(mix(c, u.colors.element(int(PART.hair)).mul(0.8).add(c.mul(0.18)), saturate(max(jaw, tash).mul(lip.oneMinus()).mul(u.beard).mul(hairs))));
      // Lash line round the eye opening
      const ex = ax.sub(0.0318).div(0.0150), ey = h.y.sub(0.002).sub(ex.mul(0.0014).mul(u.tilt.mul(4.0).add(0.6))), eo = ey.greaterThan(0).select(ey.div(u.eyeSize.mul(0.0068)), ey.div(u.eyeSize.mul(-0.0058)));
      const al = length(vec2(ex, eo)), ring = smoothstep(1.36, 1.10, al).mul(step(h.z, -0.055));
      c.assign(mix(c, vec3(0.018, 0.012, 0.010), ring.mul(ey.greaterThan(-0.0005).select(0.92, fem ? 0.45 : 0.25))));
      c.assign(mix(c, red.mul(0.82), smoothstep(2.0, 1.2, al).mul(step(h.z, -0.055)).mul(0.35)));
    });
    If(isP('eye'), () => {
      const e = normalize(vec3(ax.sub(0.0318), h.y.sub(0.002), h.z.add(0.0735))), side = sign(h.x);
      const look2 = normalize(vec3(u.gaze.x.mul(side).add(0.03), u.gaze.y, -1)), a = acos(saturate(dot(e, look2)));
      const iris = u.colors.element(int(PART.eye)), rays = mx_noise_float(vec3(e.x.mul(40), e.y.mul(40), 1)).mul(0.25).add(1.0);
      c.assign(mix(iris.mul(rays).mul(mix(1.7, 0.55, smoothstep(0.24, 0.54, a))), vec3(0.72, 0.70, 0.69), smoothstep(0.55, 0.59, a)));
      c.assign(mix(vec3(0.006), c, smoothstep(0.225, 0.26, a)));
      c.mulAssign(mix(0.25, 1.0, smoothstep(0.50, 0.05, e.y)));
      // The lid comes down over the eye as a painted surface; at game distance it reads as a blink.
      c.assign(mix(c, u.colors.element(int(PART.skin)).mul(0.86), step(mix(1.0, -0.75, u.blink), e.y)));
    });
    If(isP('hair').or(isP('brow')), () => { c.mulAssign(mx_noise_float(vec3(h.x.mul(210), h.y.mul(26), h.z.mul(120))).mul(0.28).add(1.0)); c.mulAssign(mix(0.62, 1.0, occ)); });
    const S = BIND[look.body], sh = S.armR[1], hip = S.thighR[1];
    If(isP('shirt'), () => {
      const f = u.pattern, two = u.second, y = P.y, arm = P.x.abs().sub(S.armR[0]).mul(0.7071).sub(P.y.sub(sh).mul(0.7071));
      If(f.equal(1), () => { c.assign(mix(c, two, step(sh - 0.175, y).mul(step(y, sh - 0.085)))); });                                        // chest band
      If(f.equal(2), () => { c.assign(mix(c, two, step(0.5, fract(P.x.mul(12.5).add(0.25))).mul(step(arm, 0.02)))); });                        // broad stripes
      If(f.equal(3), () => { const d = P.x.mul(0.62).add(y.sub(sh - 0.22).mul(0.78)); c.assign(mix(c, two, step(abs(d), 0.045))); });          // sash
      If(f.equal(4), () => { c.assign(mix(c, two, step(0.0, P.x))); });                                                                       // halves
      If(f.equal(5), () => { c.assign(mix(c, two, smoothstep(sh - 0.10, hip + 0.02, y))); });                                                 // fade
      If(f.equal(6), () => { c.assign(mix(c, two, step(abs(fract(y.sub(sh).mul(16.0).add(abs(fract(P.x.mul(9.0)).sub(0.5)).mul(1.2))).sub(0.5)), 0.13))); }); // zigzag
      c.assign(mix(c, two, step(fem ? 0.098 : 0.158, arm).mul(step(S.armR[0] + (fem ? 0.035 : 0.05), P.x.abs())).mul(step(sh - 0.22, y))));
      c.assign(mix(c, u.colors.element(int(PART.trim)), step(abs(P.y.sub(fem ? hip + 0.064 : hip - 0.036)), 0.0045)));
      // Maker's mark: a small rising sun on the heart side.
      const q = vec2(P.x.add(0.066), P.y.sub(sh - 0.098)), r = length(q), sun = step(r, 0.0105).mul(step(0, q.y)).add(step(abs(q.y.add(0.004)), 0.0011).mul(step(abs(q.x), 0.0125)));
      c.assign(mix(c, u.colors.element(int(PART.trim)), saturate(sun).mul(step(P.z, -0.04))));
    });
    If(isP('shorts'), () => {
      const side = step(abs(P.z.sub(0.004)), 0.014).mul(step(0.10, abs(P.x)));
      if (fem) c.assign(mix(c, u.second, step(P.y, hip - 0.165))); else c.assign(mix(c, u.second, side));
    });
    If(isP('sock'), () => { c.assign(mix(c, u.second, step(abs(P.y.sub(fem ? 0.146 : 0.190)), 0.0045))); });
    If(isP('shoe'), () => { const zz = P.z.add(0.028), st = step(abs(fract(P.y.mul(0.9).add(zz).mul(38.0)).sub(0.5)), 0.17).mul(step(abs(zz), 0.034)).mul(step(P.y, 0.088)); c.assign(mix(c, u.second, st)); });
    If(isP('cap'), () => { const q = vec2(h.x, h.y.sub(0.064)), r = length(q); c.assign(mix(c, u.colors.element(int(PART.trim)), step(r, 0.0085).mul(step(0, q.y)).mul(step(h.z, -0.05)))); });
    return c;
  })();
  m.roughnessNode = Fn(() => { const r = rough.element(part).toVar(); If(isP('skin'), () => { r.addAssign(mx_noise_float(P.mul(55.0)).mul(0.06)); r.subAssign(u.flush.mul(0.12)); }); return r; })();
  m.metalnessNode = float(0);
  m.aoNode = occ;
  const cloth = isP('shirt').or(isP('shorts')).or(isP('cap')).or(isP('band')).or(isP('sock')).or(isP('trim'));
  if (detail > 1) { m.sheenNode = u.colors.element(part).mul(0.5).add(0.12).mul(cloth.select(1, isP('hair').select(0.5, 0))); m.sheenRoughnessNode = float(0.55); }
  u.sunDir = uniform(new THREE.Vector3(0.3, 0.6, 0.5)); u.sunCol = uniform(new THREE.Vector3(1, 1, 1));
  // Light carried through skin at the edge of shadow, and a little rim on cloth.
  m.emissiveNode = Fn(() => {
    const nl = dot(normalWorld, u.sunDir), band = smoothstep(-0.42, 0.02, nl).mul(smoothstep(0.42, 0.02, nl));
    return isP('skin').select(u.colors.element(int(PART.skin)).mul(vec3(0.55, 0.12, 0.06)).mul(band).mul(u.sunCol).mul(0.16).mul(occ), vec3(0));
  })();
  m.userData.u = u;
  paint(m, id, kit);
  return m;
}

// kit: { shirt, second, trim, shorts, sock, shoe, sole, band, pattern }
export function paint(m, id, kit) {
  const u = m.userData.u, look = LOOKS[id], c = u.colors.array, set = (p, hex) => c[PART[p]].copy(lin(hex));
  set('skin', look.skin); set('eye', look.eyes); set('brow', look.hair); set('hair', look.hair); c[PART.brow].multiplyScalar(0.7);
  set('shirt', kit.shirt); set('trim', kit.trim); set('shorts', kit.shorts); set('under', kit.under || kit.shorts); set('sock', kit.sock || '#f4f4ee'); set('shoe', kit.shoe || '#f4f4ee'); set('sole', kit.sole || '#e8e8e0'); set('band', kit.band || kit.second); set('cap', kit.cap || kit.shirt); set('lace', kit.lace || kit.second);
  u.second.value.copy(lin(kit.second)); u.pattern.value = kit.pattern | 0;
}

export async function buildAthlete(id, kit, detail) {
  const look = LOOKS[id], [body, head] = await Promise.all([loadPart('body-' + look.body), loadPart(id)]);
  const bind = BIND[look.body], root = new THREE.Group(), bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.set(...bind[n]); root.add(b); return b; });
  root.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(joinGeometry([body, head]), athleteMaterial(id, kit, detail));
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  root.add(mesh); mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return { root, mesh, bones, bind, look, scale: look.height, material: mesh.material };
}
