// Development page for looking at a venue.  tools/venue.html?v=cove&cam=0,6.8,22.5&at=0,0.6,-1&fov=38&end=1
import * as THREE from 'three/webgpu';
import { Gfx } from '../src/core/gfx.js';
import { World } from '../src/world/world.js';
import { buildAthlete } from '../src/athlete/model.js';
import { Animator } from '../src/athlete/animator.js';
import { buildRacket } from '../src/athlete/racket.js';
const q = new URLSearchParams(location.search), v3 = (s, d) => new THREE.Vector3(...(q.get(s) || d).split(',').map(Number));
await document.fonts.load('600 40px Jost');
const gfx = new Gfx(document.getElementById('c')); await gfx.init({ forceWebGL: q.has('webgl') }); gfx.setTier(q.get('tier') || 'ultra');
const w = new World(gfx), t0 = performance.now(); w.load(q.get('v') || 'cove'); w.setScore({ names: ['Mika', 'Tomás'], sets: [['2'], ['1']], points: ['40', '15'], server: 0 });
const e = q.has('end') ? -1 : 1; w.camera.fov = +(q.get('fov') || 38); w.camera.aspect = innerWidth / innerHeight; w.camera.updateProjectionMatrix(); const c = v3('cam', '0,6.9,22.6'), a = v3('at', '0,0.5,-1.5'); w.camera.position.set(c.x * e, c.y, c.z * e); w.camera.lookAt(a.x * e, a.y, a.z * e);
const K = [{ shirt: '#f4f1e6', second: '#e0563a', trim: '#1d2f73', shorts: '#24346b', pattern: 1 }, { shirt: '#ffc531', second: '#0f1b42', trim: '#fbfbf2', shorts: '#0f1b42', pattern: 0 }], P = [];
for (const [i, id] of (q.get('ids') || 'mika,tomas').split(',').entries()) { const at = await buildAthlete(id, K[i], 2), an = new Animator(at, buildRacket(), {}); at.material.userData.u.sunDir.value.copy(w.sunDir); at.material.userData.u.sunCol.value.setRGB?.(1, 1, 1); w.players.add(at.root); const s = { x: i ? -1.2 : 1.6, z: i ? -12.4 : 12.6, vx: 0, vz: 0, yaw: i ? Math.PI : 0 }; an.place(s.x, s.z, s.yaw); P.push([an, s]); }
const ball = new THREE.Vector3(0.6, 1.4, 1); { const b = new THREE.Mesh(new THREE.SphereGeometry(0.034, 24, 16), new THREE.MeshStandardNodeMaterial({ color: '#dcf03c' })); b.position.copy(ball); b.castShadow = true; w.scene.add(b); }
gfx.build(w.scene, w.camera); gfx.resize(innerWidth, innerHeight); if (q.has('cheer')) w.excite(9, 9);
window.v = { w, gfx, THREE }; let n = 0, last = performance.now(); const stat = [];
const loop = () => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; stat.push(dt); w.update(dt, ball); for (const [an, s] of P) an.update(dt, s, null, ball); gfx.render(); if (++n === 40) { window.__booted = true; console.log('ready', Math.round(now - t0), 'ms, crowd', w.arena.userData.count); } requestAnimationFrame(loop); }; window.v.fps = () => { const s = stat.slice(-60).sort((a, b) => a - b); return Math.round(1 / s[30]); }; loop();
