// Sunlight with contact-hardening shadows, and the ambient light taken from the sky itself.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, interleavedGradientNoise, ivec2, max, min, screenCoordinate, texture, textureLoad, textureSize, vec2, vec4, cos, sin, sqrt, step, frameId, fract, saturate } from 'three/tsl';

// Shadows sharpen where things touch the ground and soften with height, like the sun's do.
const contact = (size, span, soft) => Fn(({ depthTexture, shadowCoord }) => {
  const uv = shadowCoord.xy, z = shadowCoord.z, phi = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(8)).mul(5.588))).mul(6.2831853).toVar();
  const spot = (i, n) => { const r = sqrt(float(i).add(0.5).div(n)), a = float(i).mul(2.39996).add(phi); return vec2(cos(a), sin(a)).mul(r); };
  const sum = float(0).toVar(), count = float(0).toVar(), R = 0.55 / span;
  Loop(10, ({ i }) => { const q = uv.add(spot(i, 10).mul(R)), d = textureLoad(depthTexture, ivec2(q.mul(size))).x, b = step(d, z.sub(0.0004)); sum.addAssign(d.mul(b)); count.addAssign(b); });
  const gap = z.sub(sum.div(max(count, 1))), r = min(max(gap.mul(soft), 0.9 / size), R).toVar(), lit = float(0).toVar();
  Loop(14, ({ i }) => { lit.addAssign(texture(depthTexture, uv.add(spot(i, 14).mul(r))).compare(z)); });
  return count.lessThan(0.5).select(float(1), lit.div(14));
});

export function makeSun(gfx, { dir, color, intensity, span = 62, depth = 150, softness = 1 }) {
  const t = gfx.tier, l = new THREE.DirectionalLight(color, intensity), d = new THREE.Vector3(...dir).normalize(); l.position.copy(d).multiplyScalar(depth * 0.5); l.castShadow = true;
  const s = l.shadow; s.mapSize.set(t.shadow, t.shadow); Object.assign(s.camera, { left: -span / 2, right: span / 2, top: span / 2, bottom: -span / 2, near: 1, far: depth }); s.bias = -0.00035; s.normalBias = 0.028; s.radius = 1.6;
  if (t.soft && gfx.isWebGPU) s.filterNode = contact(t.shadow, span, (depth / span) * 0.030 * softness);
  return l;
}

export function skyLight(gfx, sky, ground) {
  const s = new THREE.Scene(), m = sky.mesh, old = m.parent; s.add(m);
  // The court lights the players from below.
  const g = new THREE.Mesh(new THREE.CircleGeometry(400, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: ground })); g.position.y = -6; s.add(g);
  const pm = new THREE.PMREMGenerator(gfx.renderer), rt = pm.fromScene(s, 0.035, 0.1, 2000); if (old) old.add(m); g.geometry.dispose(); pm.dispose();
  return rt;
}
