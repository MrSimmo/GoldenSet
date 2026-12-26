// Renderer, post-processing chain and dynamic resolution.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, pass, mrt, output, velocity, normalView, uniform, uv, vec2, vec3, vec4, float, mix, dot, pow, exp, saturate, smoothstep, max, min, length, abs, sin, cos, fract, time, sqrt,
  sRGBTransferOETF, convertToTexture, interleavedGradientNoise, screenCoordinate, luminance, packNormalToRGB, unpackRGBToNormal, sample, step, textureSize, perspectiveDepthToViewZ, cameraNear, cameraFar,
} from 'three/tsl';
import { bloom } from '../../vendor/three/addons/tsl/display/BloomNode.js';
import { ao } from '../../vendor/three/addons/tsl/display/GTAONode.js';
import { taau } from '../../vendor/three/addons/tsl/display/TAAUNode.js';
import { TIERS } from './quality.js';

// Everything a venue or the game can change without rebuilding the chain.
export const fx = {
  exposure: uniform(1), saturation: uniform(1), contrast: uniform(1),
  warm: uniform(new THREE.Vector3(1, 1, 1)), cool: uniform(new THREE.Vector3(1, 1, 1)),
  occlusion: uniform(new THREE.Vector3(0.24, 0.24, 0.30)),
  sun: uniform(new THREE.Vector3(0.5, 0.5, 0)), // screen position and visibility
  shaft: uniform(new THREE.Vector3(1, 1, 1)),
  aspect: uniform(1), blur: uniform(1), near: uniform(0.1), far: uniform(1000),
  focus: uniform(10), dof: uniform(0),          // focus distance and strength of background blur
  fade: uniform(0), gold: uniform(0), bloom: uniform(0.35),
};

// Keeps hues true up to the shoulder, so painted court colours stay as chosen.
const shoulder = Fn(([c]) => {
  const x = min(c.r, min(c.g, c.b)), off = x.lessThan(0.08).select(x.sub(x.mul(x).mul(6.25)), 0.04);
  const col = c.sub(off).toVar(), peak = max(col.r, max(col.g, col.b)).toVar(), start = 0.72, d = 1 - start;
  const np = float(1).sub(float(d * d).div(peak.add(d - start))), g = float(1).sub(float(1).div(peak.sub(np).mul(0.16).add(1)));
  return peak.lessThan(start).select(col, mix(col.mul(np.div(peak)), vec3(np), g));
});

export class Gfx {
  constructor(canvas) { this.canvas = canvas; this.dynamicScale = 1; this.nodes = []; }

  async init({ forceWebGL = false } = {}) {
    try {
      this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL, powerPreference: 'high-performance' });
      await this.renderer.init();
    } catch (e) { throw new Error('No WebGPU adapter or WebGL 2 context', { cause: e }); }
    this.isWebGPU = this.renderer.backend.isWebGPUBackend === true;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  setTier(name) { this.tierName = name; this.tier = TIERS[name]; }

  resize(w, h) {
    this.width = Math.max(1, w); this.height = Math.max(1, h);
    const t = this.tier; let r = Math.min(devicePixelRatio || 1, t.maxRatio);
    const px = this.width * this.height * r * r;
    if (px > t.maxPixels) r *= Math.sqrt(t.maxPixels / px);
    // Tiers without temporal upscaling shed load through output resolution instead.
    if (!t.taa) r *= this.dynamicScale;
    this.renderer.setPixelRatio(r); this.renderer.setSize(this.width, this.height, false);
    fx.aspect.value = this.width / this.height;
    if (this.scenePass && t.taa) this.scenePass.setResolutionScale(t.scale * this.dynamicScale);
  }
  setDynamicScale(s) { if (Math.abs(s - this.dynamicScale) < 0.01) return; this.dynamicScale = s; this.resize(this.width, this.height); }

  build(scene, camera) {
    const t = this.tier; this.camera = camera;
    if (this.pipeline) { this.pipeline.dispose(); for (const n of this.nodes) n.dispose(); }
    this.nodes = [];
    const scenePass = this.scenePass = pass(scene, camera, { samples: t.taa ? 0 : t.msaa });
    this.nodes.push(scenePass);
    if (t.taa || t.ao) {
      const targets = { output }; if (t.taa) targets.velocity = velocity; if (t.ao) targets.normal = packNormalToRGB(normalView);
      // Transparent materials keep the motion and normals of what is behind them.
      const keep = new THREE.BlendMode(THREE.NormalBlending);
      scenePass.setMRT(mrt(targets).setBlendMode('velocity', keep).setBlendMode('normal', keep));
      if (t.ao) scenePass.getTexture('normal').type = THREE.UnsignedByteType;
    }
    if (t.taa) scenePass.setResolutionScale(t.scale * this.dynamicScale);
    const color = scenePass.getTextureNode('output'), depth = scenePass.getTextureNode('depth');
    let hdr = color;
    if (t.ao) {
      const n = scenePass.getTextureNode('normal'), a = ao(depth, sample((u) => unpackRGBToNormal(n.sample(u).rgb)), camera);
      this.nodes.push(a);
      a.resolutionScale = 0.5; a.radius.value = 0.75; a.scale.value = 1.25; a.samples.value = t.order > 2 ? 14 : 8; a.useTemporalFiltering = t.taa;
      const k = smoothstep(90.0, 45.0, scenePass.getViewZNode().negate());
      hdr = vec4(color.rgb.mul(mix(vec3(1), mix(fx.occlusion, vec3(1), a.getTextureNode().r), k)), 1);
    }
    if (t.taa) { const n = taau(hdr, depth, scenePass.getTextureNode('velocity'), camera); this.nodes.push(n); hdr = n.getTextureNode(); }
    const base = convertToTexture(hdr);
    const viewDist = (u) => perspectiveDepthToViewZ(depth.sample(u).r, fx.near, fx.far).negate();

    const composed = Fn(() => {
      const u = uv().toVar(), c = u.sub(0.5), col = base.sample(u).rgb.toVar(), noise = interleavedGradientNoise(screenCoordinate.xy).toVar();
      if (t.motionBlur) {
        const vel = scenePass.getTextureNode('velocity').sample(u).xy.mul(vec2(0.5, -0.5)).mul(0.5).mul(fx.blur), l = length(vel), v = vel.mul(min(1.0, float(0.03).div(max(l, 1e-5)))).toVar();
        If(l.greaterThan(0.0012), () => { const acc = col.toVar(); Loop(7, ({ i }) => { acc.addAssign(base.sample(u.add(v.mul(float(i).add(noise).div(7.0).sub(0.5)))).rgb); }); col.assign(acc.div(8.0)); });
      }
      if (t.dof) {
        // Background blur for close-ups: a golden-angle disc, each tap kept only if it is itself out of focus.
        const coc = (d) => saturate(abs(float(1).div(d).sub(float(1).div(fx.focus))).mul(fx.focus).mul(1.35).sub(0.10)).mul(fx.dof);
        If(fx.dof.greaterThan(0.01), () => {
          const own = coc(viewDist(u)), R = own.mul(0.0125).toVar(), acc = col.toVar(), w = float(1).toVar(), N = t.order > 2 ? 40 : 22;
          If(own.greaterThan(0.02), () => {
            Loop(N, ({ i }) => {
              const f = float(i).add(noise), a = f.mul(2.39996), r = sqrt(f.div(N)).mul(R), q = u.add(vec2(cos(a), sin(a).mul(fx.aspect)).mul(r)), k = saturate(coc(viewDist(q)).mul(6.0)).toVar(), s = base.sample(q).rgb.toVar();
              k.mulAssign(luminance(s).mul(0.35).add(1.0)); acc.addAssign(s.mul(k)); w.addAssign(k);
            });
            col.assign(acc.div(w));
          });
        });
      }
      if (t.shafts) {
        // Light shafts: march towards the sun and count how much open sky is on the way.
        If(fx.sun.z.greaterThan(0.01), () => {
          const to = fx.sun.xy.sub(u), acc = float(0).toVar(), N = t.order > 2 ? 22 : t.order > 1 ? 14 : 8;
          Loop(N, ({ i }) => { const f = float(i).add(noise).div(N); acc.addAssign(step(0.99999, depth.sample(u.add(to.mul(f.mul(0.92)))).r).mul(f.oneMinus().mul(0.6).add(0.4))); });
          const fall = pow(saturate(length(to.mul(vec2(fx.aspect, 1))).mul(0.8).oneMinus()), 2.2);
          col.addAssign(fx.shaft.mul(acc.div(N)).mul(fall).mul(fx.sun.z).mul(0.30));
        });
      }
      return vec4(col, 1);
    })();

    let final = composed;
    if (t.bloom) { const tex = convertToTexture(composed), b = bloom(tex, 1, 0.6, 1.0); this.nodes.push(b); final = tex.add(b.mul(fx.bloom)); }

    const graded = Fn(() => {
      const c = uv().sub(0.5).mul(vec2(min(fx.aspect, 1.9), 1)), r = dot(c, c), col = final.rgb.mul(fx.exposure).toVar();
      col.mulAssign(mix(float(1), smoothstep(1.15, 0.10, r), 0.26));
      col.assign(shoulder(col));
      const l = luminance(col).toVar();
      col.mulAssign(mix(fx.cool, fx.warm, smoothstep(0.02, 0.65, l)));
      col.assign(max(vec3(0), mix(vec3(l), col, fx.saturation)));
      col.assign(mix(col, col.mul(col).mul(vec3(3).sub(col.mul(2))), fx.contrast));
      // Golden shot: the edges of the frame warm up.
      col.assign(mix(col, col.mul(vec3(1.12, 0.94, 0.55)).add(vec3(0.16, 0.09, 0.0).mul(r)), fx.gold.mul(smoothstep(0.05, 0.55, r))));
      col.mulAssign(fx.fade.oneMinus());
      const grain = fract(sin(dot(screenCoordinate.xy.add(fract(time).mul(61.0)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
      return vec4(sRGBTransferOETF(saturate(col)).add(grain.mul(0.010)), 1);
    })();
    this.pipeline = new THREE.RenderPipeline(this.renderer, graded);
    this.pipeline.outputColorTransform = false;
  }

  // Tells the shafts where the sun is on screen.
  aimSun(dir) {
    const cam = this.camera, v = (this._v ||= new THREE.Vector3()), f = (this._f ||= new THREE.Vector3());
    v.copy(cam.position).addScaledVector(dir, 1000).project(cam); cam.getWorldDirection(f);
    const facing = f.dot(dir), edge = 1 - Math.min(1, Math.max(0, (Math.max(Math.abs(v.x), Math.abs(v.y)) - 1) / 0.6));
    fx.sun.value.set(v.x * 0.5 + 0.5, 0.5 - v.y * 0.5, facing > 0.05 ? edge * Math.min(1, facing * 1.6) : 0);
    fx.near.value = cam.near; fx.far.value = cam.far;
  }
  render() { this.pipeline.render(); }
}
