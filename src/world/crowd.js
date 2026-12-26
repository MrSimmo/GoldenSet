// Spectators. One low-poly person drawn thousands of times; the vertex shader sits, claps, cheers and turns
// every head to follow the ball.
import * as THREE from 'three/webgpu';
import { Fn, abs, atan, attribute, cos, dot, float, fract, max, min, mix, normalGeometry, positionGeometry, saturate, sin, smoothstep, step, time, transformNormalToView, uniform, uniformArray, vec2, vec3, vec4, int, positionWorld, select } from 'three/tsl';

import { still } from './build.js';

export const mood = { ball: uniform(new THREE.Vector3(0, 1, 0)), cheer: uniform(0), clap: uniform(0), hush: uniform(0) };

// limb: 0 torso, 1 head, 2 hair, 3 right arm, 4 left arm, 5 legs, 6 hat
function person(fine) {
  const n = (a, b) => (fine ? a : b);
  const pos = [], nor = [], limb = [], idx = []; let base = 0;
  const add = (g, id, m) => { const h = g.index ? g : g; h.applyMatrix4(m); const p = h.attributes.position, n = h.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); limb.push(id); } for (let i = 0; i < h.index.count; i++) idx.push(h.index.getX(i) + base); base += p.count; };
  const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
  add(new THREE.CapsuleGeometry(0.15, 0.26, n(3, 1), n(8, 6)), 0, M(0, 0.76, 0.02, 1.18, 1, 0.78)); // torso
  add(new THREE.SphereGeometry(0.105, n(9, 6), n(7, 5)), 1, M(0, 1.225, -0.02, 0.88, 1.12, 1)); add(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 6, 1, true), 1, M(0, 1.09, 0));
  add(new THREE.SphereGeometry(0.114, n(9, 6), n(6, 3), 0, Math.PI * 2, 0, Math.PI * 0.56), 2, M(0, 1.235, 0.008, 0.92, 1.10, 1.02, 0.28));
  add(new THREE.CylinderGeometry(0.19, 0.20, 0.012, n(12, 8)), 6, M(0, 1.285, -0.01)); add(new THREE.CylinderGeometry(0.098, 0.112, 0.085, n(10, 6)), 6, M(0, 1.33, -0.01));
  for (const s of [1, -1]) { // arms hang from the shoulder; the shader raises them
    const id = s > 0 ? 3 : 4; add(new THREE.CapsuleGeometry(0.042, 0.40, n(2, 1), n(6, 4)), id, M(s * 0.205, 0.94 - 0.24, 0)); add(new THREE.SphereGeometry(0.048, n(6, 4), n(5, 3)), id, M(s * 0.205, 0.94 - 0.49, 0));
    add(new THREE.CapsuleGeometry(0.072, 0.30, n(2, 1), n(6, 4)), 5, M(s * 0.085, 0.50, -0.20, 1, 1, 1, Math.PI / 2)); add(new THREE.CapsuleGeometry(0.056, 0.34, n(2, 1), n(6, 4)), 5, M(s * 0.085, 0.24, -0.40)); add(new THREE.BoxGeometry(0.085, 0.07, 0.22), 5, M(s * 0.085, 0.035, -0.45));
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 1)); g.setIndex(idx); return g;
}
const SKIN = ['#f1c7a8', '#e3ac84', '#c98d62', '#9a623e', '#6d4229', '#4a2c1c'], HAIR = ['#1a1412', '#2f1d14', '#5a3821', '#8c5a30', '#c99a56', '#9a9a98'];
const shared = {};

// seats: [x, y, z, yaw][]; colors: shirt palette for the venue; pinned: { index: shirt colour } for officials.
export function buildCrowd(seats, { colors, hats = 0.25, rng, dim = 1, standing = false, fine = true }) {
  const base = (shared[fine] ||= person(fine)), g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'limb']) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); g.instanceCount = seats.length;
  const at = new Float32Array(seats.length * 4), sd = new Float32Array(seats.length * 4), box = new THREE.Box3();
  seats.forEach((s, i) => { at.set([s[0], s[1], s[2], s[3]], i * 4); sd.set([rng.next(), rng.next(), rng.next(), rng.next()], i * 4); box.expandByPoint(new THREE.Vector3(s[0], s[1] + 1, s[2])); });
  g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(sd, 4)); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 2;
  const lin = (h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); }, shirts = uniformArray(colors.map(lin), 'vec3'), skins = uniformArray(SKIN.map(lin), 'vec3'), hairs = uniformArray(HAIR.map(lin), 'vec3');
  const A = attribute('at', 'vec4'), S = attribute('seed', 'vec4'), L = attribute('limb', 'float'), is = (n) => step(abs(L.sub(n)), 0.5), stagger = time.mul(1).add(S.x.mul(40));
  const up = standing ? float(1) : smoothstep(S.y.mul(0.75).add(0.12), S.y.mul(0.75).add(0.24), mood.cheer), clap = saturate(smoothstep(S.z.mul(0.85), S.z.mul(0.85).add(0.1), mood.clap)).mul(up.mul(standing ? 0 : 1).oneMinus());
  const turn = (v, a) => vec3(v.x.mul(cos(a)).add(v.z.mul(sin(a))), v.y, v.z.mul(cos(a)).sub(v.x.mul(sin(a)))), pitch = (v, a) => vec3(v.x, v.y.mul(cos(a)).sub(v.z.mul(sin(a))), v.y.mul(sin(a)).add(v.z.mul(cos(a))));
  const scale = S.w.mul(0.16).add(0.92), body = (v, dir) => { // dir: treat as a direction, not a point
    const w = dir ? 0 : 1, arm = max(is(3), is(4)), head = max(is(1), max(is(2), is(6))), sideSign = select(L.greaterThan(3.5), float(-1), float(1));
    // Arms: resting on the knees, clapping in front, or thrown up.
    const beat = sin(stagger.mul(S.w.mul(5.0).add(15.0))), ang = mix(mix(float(0.72), float(1.35), clap), standing ? float(0.55) : float(2.75).add(sin(stagger.mul(7.0)).mul(0.22)), up), pv = vec3(sideSign.mul(0.205), 0.94, 0), a0 = v.sub(pv.mul(w)), a1 = pitch(a0, ang), inward = mix(float(0.16), beat.mul(0.10).add(0.30), clap).mul(standing ? 0.6 : up.oneMinus()), a2 = vec3(a1.x.sub(sideSign.mul(a0.y.negate()).mul(inward)), a1.y, a1.z).add(pv.mul(w));
    // Heads: follow the ball along the court.
    const c = cos(A.w), s = sin(A.w), dx = mood.ball.x.sub(A.x), dz = mood.ball.z.sub(A.z), lx = dx.mul(c).sub(dz.mul(s)), lz = dx.mul(s).add(dz.mul(c)), yaw = min(max(atan(lx.negate(), lz.negate()), -1.15), 1.15).mul(S.x.mul(0.3).add(0.75)), hp = vec3(0, 1.10, 0), h1 = turn(v.sub(hp.mul(w)), yaw).add(hp.mul(w));
    let o = mix(mix(v, a2, arm), h1, head);
    const tall = dir ? 0 : 0.40, leg = is(5), lift = up.mul(tall); // standing up straightens the legs
    o = vec3(o.x, o.y.add(mix(lift, lift.mul(saturate(v.y.div(0.5))), leg)), mix(o.z, mix(o.z, o.z.mul(0.25), up), leg));
    if (!dir) o = o.add(vec3(sin(stagger.mul(0.7)).mul(0.012), max(0, sin(stagger.mul(8.0))).mul(up).mul(standing ? 0 : 0.09), 0));
    return o;
  };
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 }), place = (v) => turn(v, A.w);
  m.positionNode = Fn(() => place(body(positionGeometry, false).mul(scale)).add(A.xyz))();
  m.normalNode = transformNormalToView(place(body(normalGeometry, true)));
  const pick = (arr, n, r) => arr.element(int(r.mul(n - 0.001))), hat = step(S.z, hats);
  m.colorNode = Fn(() => {
    const shirt = pick(shirts, colors.length, S.x), skin = pick(skins, SKIN.length, S.y), hair = pick(hairs, HAIR.length, fract(S.y.mul(7.3).add(S.z)));
    const sleeve = step(0.70, positionGeometry.y), legs = mix(vec3(0.10, 0.12, 0.20), vec3(0.42, 0.36, 0.28), step(0.5, fract(S.w.mul(5.0))));
    const c = mix(mix(mix(mix(mix(shirt, skin, is(1)), hair, is(2)), mix(skin, shirt, sleeve), max(is(3), is(4))), legs, is(5)), mix(vec3(0.75, 0.66, 0.48), vec3(0.8), step(0.5, fract(S.x.mul(9.0)))), is(6));
    return c.mul(smoothstep(-0.2, 0.9, positionGeometry.y).mul(0.55).add(0.45)).mul(dim); // darker down among the seats
  })();
  // Bare-headed people drop the hat out of sight.
  const keep = m.positionNode; m.positionNode = still(mix(keep, vec3(A.x, A.y.add(0.8), A.z), is(6).mul(hat.oneMinus())));
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; return mesh;
}
