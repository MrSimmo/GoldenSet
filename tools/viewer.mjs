// Development page for looking at players up close.  tools/viewer.html?ids=mika,tomas&cam=x,y,z&at=x,y,z&fov=30&yaw=0
import * as THREE from 'three/webgpu';
import { Gfx, fx } from '../src/core/gfx.js';
import { buildAthlete } from '../src/athlete/model.js';
import { ROSTER } from '../src/sim/roster.js';
const q = new URLSearchParams(location.search), v3 = (s, d) => new THREE.Vector3(...(q.get(s) || d).split(',').map(Number));
const KIT = { shirt: '#f4f1e6', second: '#e0563a', trim: '#1d2f73', shorts: '#24346b', shoe: '#ffffff', pattern: 1 };
const gfx = new Gfx(document.getElementById('c')); await gfx.init({ forceWebGL: q.has('webgl') }); gfx.setTier(q.get('tier') || 'ultra');
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(+(q.get('fov') || 30), innerWidth / innerHeight, 0.05, 200); cam.position.copy(v3('cam', '0,1.2,-6')); cam.lookAt(v3('at', '0,0.95,0'));
const env = new THREE.Scene(); { const g = new THREE.SphereGeometry(10, 32, 16), m = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }), p = g.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10, s = new THREE.Color(y > 0 ? '#8fb8e8' : '#8a6a58').lerp(new THREE.Color('#f3e6d2'), Math.pow(1 - Math.abs(y), 3)); c.push(s.r, s.g, s.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); env.add(new THREE.Mesh(g, m)); }
scene.environment = new THREE.PMREMGenerator(gfx.renderer).fromScene(env, 0.02).texture; scene.environmentIntensity = 0.75; scene.background = new THREE.Color('#' + (q.get('bg') || '8fa6bd')); if (q.has('bg')) window.noFloor = true;
const sun = new THREE.DirectionalLight('#fff0d8', 3.4); sun.position.copy(v3('sun', '-3,5,-5')); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 3, bottom: -3, near: 0.1, far: 20 }); sun.shadow.normalBias = 0.01; sun.shadow.bias = -0.0005; scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#2f55b0', roughness: 0.8 })); floor.receiveShadow = true; if (!window.noFloor) scene.add(floor);
const ids = q.has('ids') ? q.get('ids').split(',') : ROSTER.map((r) => r.id), list = [];
for (const [i, id] of ids.entries()) { const a = await buildAthlete(id, KIT, 2); a.root.position.x = (i - (ids.length - 1) / 2) * +(q.get('gap') || 1.15); a.root.rotation.y = +(q.get('yaw') || 0) * Math.PI / 180; a.root.scale.setScalar(a.scale); a.material.userData.u.sunDir.value.copy(sun.position).normalize(); scene.add(a.root); list.push(a); }
fx.contrast.value = 0.25; fx.dof.value = 0;
gfx.build(scene, cam); gfx.resize(innerWidth, innerHeight);
window.viewer = { list, scene, cam, gfx, THREE };
let n = 0; const loop = () => { gfx.aimSun(sun.position); gfx.render(); if (++n === 20) window.__booted = true; requestAnimationFrame(loop); }; loop();
// Film strip of one stroke: ?strip=fore&id=mika&y=0.95&miss=0
if (q.has('strip')) {
  const { Animator } = await import('../src/athlete/animator.js'), { buildRacket } = await import('../src/athlete/racket.js'), { STROKES } = await import('../src/athlete/strokes.js'), { ROSTER: R } = await import('../src/sim/roster.js');
  for (const a of list) scene.remove(a.root);
  const name = q.get('strip'), id = q.get('id') || 'tomas', times = (q.get('t') || '-0.8,-0.36,-0.17,-0.07,0,0.07,0.18,0.34').split(',').map(Number), gap = +(q.get('gap') || 1.5), left = !!R.find((r) => r.id === id).left, yaw = +(q.get('yaw') || 0) * Math.PI / 180;
  const ballM = new THREE.MeshStandardNodeMaterial({ color: '#dcf03c' });
  for (const [i, T] of times.entries()) {
    const at = STROKES[name] ? STROKES[name].at : [0, 1, 0], a = await buildAthlete(id, KIT, 2), rk = buildRacket(), an = new Animator(a, rk, { left }), x = (i - (times.length - 1) / 2) * gap; a.root.traverse((o) => { o.frustumCulled = false; });
    const lx = (at[0] + +(q.get('miss') || 0)) * (left ? -1 : 1), wx = x + lx * Math.cos(yaw) + at[2] * Math.sin(yaw), wz = -lx * Math.sin(yaw) + at[2] * Math.cos(yaw), wy = +(q.get('y') || at[1]);
    an.place(x, 0, yaw); scene.add(a.root);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.034, 24, 16), ballM); ball.position.set(wx, wy, wz); scene.add(ball);
    const vx = +(q.get('vx') || 0), vz = +(q.get('vz') || 0), n = 140, watch = { x: wx, y: wy, z: wz }; a.material.userData.u.sunDir.value.copy(sun.position).normalize();
    if (q.has('mood')) an.setMood(q.get('mood'));
    for (let k = 0; k < n; k++) { const tt = T - (n - 1 - k) / 60; an.update(1 / 60, { x: x + (k - n + 1) / 60 * vx, z: (k - n + 1) / 60 * vz, vx, vz, yaw }, STROKES[name] && tt > -1.0 && tt < STROKES[name].out + 0.1 ? { id: 1, name, tc: -tt, at: [wx, wy, wz] } : null, watch); }
    const L = an.sweet, S = an.scale; (window.viewer.sweet ||= []).push([T, ...[L.x * an.mirror * Math.cos(yaw) * S + L.z * Math.sin(yaw) * S + x - wx, L.y * S - wy, -L.x * an.mirror * Math.sin(yaw) * S + L.z * Math.cos(yaw) * S - wz].map((v) => +v.toFixed(3)), 'w', +an.sw.toFixed(2), 'off', ...an.off.toArray().map((v) => +v.toFixed(2))]);
  }
}
