// Small modelling helpers: merged boxes, tubes and surfaces with procedural texture.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, float, fract, max, mix, normalWorld, positionPrevious, positionWorld, saturate, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { noise } from './noise-texture.js';

// For shapes moved in the vertex shader: report no motion of their own, only the camera's. Otherwise the
// temporal filter believes every vertex flew in from the origin and smears it.
export const still = (position) => Fn(() => { const p = vec3(position).toVar(); positionPrevious.assign(p); return p; })();

export class Kit {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.n = 0; }
  geo(g, color, matrix) {
    if (matrix) g.applyMatrix4(matrix); const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(color), ix = g.index;
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.col.push(c.r, c.g, c.b); }
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(ix.getX(i) + this.n); else for (let i = 0; i < p.count; i++) this.idx.push(i + this.n);
    this.n += p.count; g.dispose(); return this;
  }
  box(x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) { return this.geo(new THREE.BoxGeometry(sx, sy, sz), color, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1))); }
  rod(a, b, r, color, seg = 8, r2 = r) { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), l = D.length(); return this.geo(new THREE.CylinderGeometry(r2, r, l, seg), color, new THREE.Matrix4().compose(A.addScaledVector(D, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.divideScalar(l)), new THREE.Vector3(1, 1, 1))); }
  mesh(material, { cast = true, receive = true } = {}) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx);
    const m = new THREE.Mesh(g, material || surface()); m.castShadow = cast; m.receiveShadow = receive; return m;
  }
}
// Painted or built surface with stains and wear, coloured per vertex.
export function surface({ rough = 0.8, metal = 0, scale = 0.35, wear = 0.22, block = 0, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: metal, side }), P = positionWorld, N = abs(normalWorld);
  const uv = N.y.greaterThan(0.6).select(P.xz, N.x.greaterThan(0.6).select(P.zy, P.xy)), a = noise(uv.mul(scale)), b = noise(uv.mul(scale * 7.0));
  let c = attribute('color', 'vec3').mul(a.r.mul(wear).add(b.g.mul(wear * 0.6)).add(1 - wear * 0.8)); c = c.mul(smoothstep(0.25, 0.75, noise(vec2(uv.x.mul(0.9), uv.y.mul(0.06))).g).mul(wear * 0.5).add(1 - wear * 0.25));
  if (block) { const g = uv.div(vec2(block * 2, block)), row = fract(g.y), bx = fract(g.x.add(step(1, g.y.mod(2)).mul(0.5))); c = c.mul(max(smoothstep(0.045, 0.015, row), smoothstep(0.022, 0.008, bx)).mul(-0.30).add(1)); }
  m.colorNode = c; m.roughnessNode = saturate(float(rough).add(b.g.mul(0.16)).sub(0.08)); return m;
}
// Text and pictures drawn once on a canvas.
export function canvasTexture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
