// Sky, sun, clouds and haze. One function gives the colour of the sky in any direction; the dome, the sea,
// the haze and the light all use it, so they always agree.
import * as THREE from 'three/webgpu';
import { Fn, dot, exp, float, fog, mix, normalize, positionWorld, positionWorldDirection, cameraPosition, max, pow, saturate, smoothstep, step, time, uniform, vec2, vec3, vec4, length, fract, floor, sin, abs, positionLocal } from 'three/tsl';
import { noise } from './noise-texture.js';

const v3 = (hex = '#ffffff') => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
export class Sky {
  constructor() {
    this.u = { sun: uniform(new THREE.Vector3(0, 1, 0)), sunCol: uniform(v3()), zenith: uniform(v3('#3f7fd0')), horizon: uniform(v3('#cfe2f0')), glow: uniform(v3('#ffd9a0')), glowK: uniform(1), cloud: uniform(0.5), lit: uniform(v3('#ffffff')), shade: uniform(v3('#a9b8cc')), haze: uniform(0.0016), stars: uniform(0), city: uniform(v3('#000000')) };
    const u = this.u;
    this.base = Fn(([d]) => {
      const y = saturate(d.y), c = mix(u.horizon, u.zenith, pow(y, 0.46)).toVar(), s = saturate(dot(d, u.sun)), low = exp(y.mul(-5.0));
      c.addAssign(u.glow.mul(u.glowK).mul(pow(s, 5.0).mul(0.20).add(pow(s, 40.0).mul(0.35))).mul(low.mul(0.75).add(0.35)));
      c.addAssign(u.city.mul(exp(y.mul(-7.0))));
      return c;
    });
    this.clouds = Fn(([d]) => {
      const y = max(d.y, 0.001), p = d.xz.div(y.add(0.16)).mul(0.17).add(vec2(time.mul(0.0011), time.mul(0.0004))).toVar(), den = (q) => noise(q).r.mul(0.62).add(noise(q.mul(3.1).add(0.37)).r.mul(0.26)).add(noise(q.mul(9.7).add(0.11)).g.mul(0.12));
      const cover = mix(0.78, 0.36, u.cloud), a = den(p).toVar(), b = den(p.add(u.sun.xz.mul(0.030))), body = smoothstep(cover, cover.add(0.20), a);
      const light = saturate(a.sub(b).mul(5.5).add(0.62)).mul(mix(1.0, 0.62, smoothstep(cover.add(0.12), cover.add(0.34), a))), edge = pow(saturate(dot(d, u.sun)), 10.0).mul(body.oneMinus()).mul(1.2);
      return vec4(mix(u.shade, u.lit, light).add(u.glow.mul(u.glowK).mul(edge).mul(0.6)), body.mul(smoothstep(0.015, 0.16, y)).mul(step(0.001, u.cloud)));
    });
    const dome = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar(), c = this.base(d).toVar(), s = saturate(dot(d, u.sun));
      const g = d.xz.div(max(d.y, 0.05)).mul(60.0), cell = floor(g), n = noise(cell.div(256.0)), dd = length(fract(g).sub(0.5));
      c.addAssign(vec3(0.8, 0.88, 1).mul(step(0.985, n.a)).mul(smoothstep(0.32, 0.0, dd)).mul(u.stars).mul(smoothstep(0.10, 0.4, d.y)));
      c.addAssign(u.sunCol.mul(smoothstep(0.99985, 0.99993, s)).mul(22.0).mul(u.stars.oneMinus()));
      const k = this.clouds(d); return vec4(mix(c, k.rgb, k.a.mul(0.96)), 1);
    });
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); m.colorNode = dome();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), m); this.mesh.renderOrder = -10; this.mesh.frustumCulled = false;
    // Haze takes the colour of the sky just above the horizon in the same direction.
    const dir = normalize(positionWorld.sub(cameraPosition)), dist = length(positionWorld.sub(cameraPosition));
    this.fog = fog(this.base(normalize(vec3(dir.x, 0.03, dir.z))), saturate(float(1).sub(exp(max(dist.sub(35.0), 0).mul(u.haze).negate()))));
  }
  apply(p) { // p: a venue's sky settings
    const u = this.u, set = (k, hex) => u[k].value.copy(v3(hex)); u.sun.value.set(...p.sun).normalize();
    set('sunCol', p.sunColor); set('zenith', p.zenith); set('horizon', p.horizon); set('glow', p.glow); set('lit', p.cloudLit); set('shade', p.cloudShade); set('city', p.city || '#000000');
    u.glowK.value = p.glowK ?? 1; u.cloud.value = p.cloud ?? 0.4; u.haze.value = p.haze ?? 0.0016; u.stars.value = p.stars || 0;
  }
}
