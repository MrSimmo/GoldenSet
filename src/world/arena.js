// What every venue has round its court: walls with signs, stands, umpire, benches, ball kids and a scoreboard.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, float, fract, max, mix, positionGeometry, positionWorld, smoothstep, step, texture, uv, vec2, vec3, vec4, uniform, time, sin, saturate, normalWorld, cameraPosition, normalize, dot, pow } from 'three/tsl';
import { Kit, canvasTexture, surface } from './build.js';
import { buildCrowd } from './crowd.js';

const SIGNS = ['Golden Set', 'New balls, please', 'Drink water', 'Mind the lines', 'Golden Set', 'Quiet, please', 'Wear a hat', 'Good bounce'];
export function signTexture(bg, fg, accent) {
  return canvasTexture(4096, 128, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); const step = w / SIGNS.length; c.textBaseline = 'middle';
    SIGNS.forEach((s, i) => { const gold = s === 'Golden Set', x = i * step; c.fillStyle = gold ? accent : fg; c.font = `600 ${gold ? 74 : 62}px Jost, sans-serif`; c.textAlign = 'center'; c.fillText(s, x + step / 2 + (gold ? 34 : 0), h / 2 + 4); if (gold) { const m = c.measureText(s).width / 2; c.beginPath(); c.arc(x + step / 2 - m - 14, h / 2 + 16, 27, Math.PI, 0); c.fill(); c.fillRect(x + step / 2 - m - 46, h / 2 + 22, 64, 6); } });
  });
}

export function buildArena({ v, tier, rng }) {
  const g = new THREE.Group(), s = v.arena, X = 9.6, Z = 18.6, seats = [], stand = new Kit(), rail = new Kit();
  // Low walls. Signs run along their inner faces, stretched a little so that only whole ones show.
  const signs = signTexture(s.sign[0], s.sign[1], s.sign[2]), wallMat = new THREE.MeshStandardNodeMaterial({ map: null, roughness: 0.7 }); g.userData.signs = signs;
  const wall = (len, h, x, z, ry, at) => { const geo = new THREE.PlaneGeometry(len, h), u = geo.attributes.uv, k = Math.ceil((0.0305 / h) * len * SIGNS.length - 0.2) / SIGNS.length; for (let i = 0; i < u.count; i++) u.setX(i, at + u.getX(i) * k); const m = new THREE.Mesh(geo, s.led ? ledMat : wallMat); m.position.set(x, h / 2, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m); stand.box(x - Math.sin(ry) * 0.09, h / 2, z - Math.cos(ry) * 0.09, len + 0.16, h + 0.05, 0.14, s.wall, ry); };
  signs.wrapS = THREE.RepeatWrapping; wallMat.colorNode = texture(signs, uv()).rgb.mul(0.92);
  const ledMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.35 }); { const t = texture(signs, uv().add(vec2(time.mul(0.012), 0))).rgb, dots = positionWorld.y.mul(46).sin().mul(0.18).add(0.82); ledMat.colorNode = vec3(0.01); ledMat.emissiveNode = t.mul(dots).mul(1.5); }
  wall(X * 2, 1.35, 0, -Z, 0, 0); wall(X * 2, 1.35, 0, Z, Math.PI, 0.5); wall(Z * 2, 0.95, -X, 0, Math.PI / 2, 0.0); wall(Z * 2, 0.95, X, 0, -Math.PI / 2, 0.375);

  // Stands: [side, rows, length, offset along the side]
  const RISE = 0.42, RUN = 0.88;
  for (const [side, rows, len, off = 0] of s.stands) {
    const end = side === 'far' || side === 'near', sg = side === 'far' || side === 'left' ? -1 : 1, start = (end ? Z : X) + 0.55, y0 = end ? 1.1 : 0.75, yaw = end ? (sg < 0 ? Math.PI : 0) : sg < 0 ? -Math.PI / 2 : Math.PI / 2;
    const put = (a, y, d, sa, sy, sd, c, kit = stand) => (end ? kit.box(a + off, y, sg * (start + d), sa, sy, sd, c) : kit.box(sg * (start + d), y, a + off, sd, sy, sa, c)), aisle = (a) => Math.abs((((a + 3.3) % 6.6) + 6.6) % 6.6 - 3.3) < 0.55 && len > 8;
    for (let r = 0; r < rows; r++) {
      const h = y0 + r * RISE, d = r * RUN; put(0, h / 2, d + RUN / 2, len, h, RUN, s.step); put(0, h + 0.004, d + 0.05, len, 0.02, 0.07, s.edge);
      put(0, h + 0.36, d + 0.62, len, 0.05, 0.40, s.seat); put(0, h + 0.60, d + 0.80, len, 0.34, 0.04, s.seat);
      for (let a = -len / 2 + 0.4; a < len / 2 - 0.3; a += 0.56) if (!aisle(a) && rng.next() < s.full * tier.crowd) { const p = a + (rng.next() - 0.5) * 0.06, q = sg * (start + d + 0.50); seats.push(end ? [p + off, h - 0.02, q, yaw === Math.PI ? Math.PI : 0, 0] : [q, h - 0.02, p + off, yaw, 0]); }
    }
    for (let a = -Math.floor(len / 13.2) * 6.6; a <= len / 2 - 0.5; a += 6.6) if (len > 8 && Math.abs(a) < len / 2 - 0.6) for (let r = 0; r < rows; r++) put(a, y0 + r * RISE + 0.10, r * RUN + 0.30, 0.95, 0.20, 0.42, s.edge);
    const top = y0 + rows * RISE, back = rows * RUN; put(0, top / 2 + 0.35, back + 0.10, len + 0.2, top + 0.7, 0.20, s.back || s.wall);
    for (let a = -len / 2; a <= len / 2 + 0.01; a += len / Math.round(len / 2.2)) put(a, y0 + 0.42, 0.03, 0.035, 0.85, 0.035, s.rail, rail); put(0, y0 + 0.85, 0.03, len, 0.045, 0.045, s.rail, rail); put(0, y0 + 0.45, 0.03, len, 0.03, 0.03, s.rail, rail);
    if (s.roof && rows > 5) { put(0, top + 3.0, back - 1.6, len + 1, 0.16, 5.0, s.roof); for (let a = -len / 2 + 0.6; a <= len / 2; a += (len - 1.2) / 3) put(a, top + 1.5, back - 0.1, 0.16, 3.2, 0.16, s.rail); }
  }
  // People turn to face the court. Yaw 0 looks along -z, so each side sets its own.
  for (const q of seats) q.length = 4;

  // Umpire's chair by the net post, benches with bags and parasols either side of it.
  const kit = new Kit(), W = s.chair, ux = 7.55;
  for (const [a, b] of [[-0.42, -0.42], [-0.42, 0.42], [0.42, -0.42], [0.42, 0.42]]) kit.rod([ux + a, 0, b], [ux + a * 0.62, 1.82, b * 0.72], 0.032, W); kit.box(ux, 1.84, 0, 0.62, 0.06, 0.70, W); kit.box(ux + 0.30, 2.18, 0, 0.05, 0.66, 0.66, W); for (const z of [-0.33, 0.33]) kit.box(ux - 0.02, 2.10, z, 0.52, 0.04, 0.05, W);
  for (let i = 0; i < 5; i++) kit.box(ux + 0.44 - i * 0.045, 0.30 + i * 0.32, 0, 0.05, 0.035, 0.62, W); kit.box(ux - 0.52, 1.55, 0, 0.05, 0.42, 0.62, s.sign[0]);
  for (const sg of [-1, 1]) {
    const z = sg * 3.3; kit.box(7.95, 0.44, z, 0.44, 0.06, 1.75, W); kit.box(8.15, 0.78, z, 0.05, 0.40, 1.75, W); for (const o of [-0.75, 0.75]) kit.box(7.95, 0.21, z + o, 0.38, 0.42, 0.06, W);
    kit.geo(new THREE.CapsuleGeometry(0.17, 0.62, 4, 10).rotateX(Math.PI / 2), s.bag[0], new THREE.Matrix4().makeTranslation(7.55, 0.19, z + 1.25)); kit.box(7.78, 0.50, z - 0.35, 0.36, 0.05, 0.42, s.bag[1]);
    for (let i = 0; i < 3; i++) kit.rod([8.0 + i * 0.09, 0.47, z + 0.55 + i * 0.05], [8.0 + i * 0.09, 0.68, z + 0.55 + i * 0.05], 0.032, i === 1 ? '#ffb84a' : '#bfe3f2', 8, 0.026);
    if (s.parasol) { kit.rod([8.35, 0, z], [8.35, 2.55, z], 0.028, '#f1efe6'); for (let k = 0; k < 8; k++) { const a0 = (k / 8) * 6.2832, a1 = ((k + 1) / 8) * 6.2832, R = 1.35, geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(8.2, 2.72, z), new THREE.Vector3(8.2 + Math.cos(a1) * R, 2.28, z + Math.sin(a1) * R), new THREE.Vector3(8.2 + Math.cos(a0) * R, 2.28, z + Math.sin(a0) * R)]); geo.computeVertexNormals(); kit.geo(geo, k % 2 ? s.parasol[0] : s.parasol[1]); } }
  }
  g.add(kit.mesh(surface({ rough: 0.55, wear: 0.08, side: THREE.DoubleSide })), stand.mesh(surface({ rough: s.stoneRough ?? 0.85, wear: s.wear ?? 0.24, block: s.block || 0 })), rail.mesh(surface({ rough: 0.6, wear: 0.05 })));

  const parts = 3, half = Math.ceil(seats.length / parts); seats.sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  for (let i = 0; i < parts; i++) { const list = seats.slice(i * half, (i + 1) * half); if (list.length) g.add(buildCrowd(list, { colors: s.shirts, hats: s.hats, rng, dim: s.crowdDim || 1, fine: tier.order > 1 })); }
  // Umpire, and ball kids by the net and in the corners.
  const staff = buildCrowd([[ux + 0.02, 1.45, 0, Math.PI / 2]], { colors: [s.staff], hats: 1, rng }); g.add(staff);
  g.add(buildCrowd([[-7.0, -0.02, 0.5, -Math.PI / 2], [6.9, -0.02, -0.9, Math.PI / 2], [-8.7, -0.02, -17.7, Math.PI + 0.35], [8.7, -0.02, -17.7, Math.PI - 0.35], [-8.7, -0.02, 17.7, -0.35], [8.7, -0.02, 17.7, 0.35]].map((k) => [k[0], k[1], k[2], k[3]]), { colors: [s.staff], hats: 0.6, rng, standing: true }));
  g.userData.count = seats.length;

  // Scoreboards in opposite corners, so one is always in view.
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 384; const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; const board = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }); board.colorNode = texture(st, uv()).rgb.mul(s.led ? 0.05 : 0.85); board.emissiveNode = texture(st, uv()).rgb.mul(s.led ? 1.3 : 0.10);
  const frames = new Kit(); for (const [x, z, ry] of s.boards) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.65), board); m.position.set(x + Math.sin(ry) * 0.11, 3.7, z + Math.cos(ry) * 0.11); m.rotation.y = ry; g.add(m); frames.box(x, 3.7, z, 4.7, 1.95, 0.2, s.chair, ry); for (const o of [-1.7, 1.7]) frames.box(x + Math.cos(ry) * o, 1.4, z - Math.sin(ry) * o, 0.14, 2.8, 0.14, s.chair, ry); } g.add(frames.mesh(surface({ rough: 0.6, wear: 0.1 })));
  g.userData.dispose = () => { st.dispose(); signs.dispose(); };
  g.userData.score = (d) => {
    const c = sc.getContext('2d'), F = (n, w = 600) => (c.font = `${w} ${n}px Jost, sans-serif`); c.fillStyle = s.boardColor || '#0f1b42'; c.fillRect(0, 0, 1024, 384); c.strokeStyle = '#fbfbf2'; c.lineWidth = 6; c.strokeRect(14, 14, 996, 356); c.beginPath(); c.moveTo(14, 192); c.lineTo(1010, 192); c.stroke(); c.textBaseline = 'middle';
    [0, 1].forEach((i) => { const y = 105 + i * 178; c.fillStyle = '#fbfbf2'; F(92); c.textAlign = 'left'; c.fillText(d.names[i], 86, y); if (d.server === i) { c.fillStyle = '#dcf03c'; c.beginPath(); c.arc(54, y, 17, 0, 7); c.fill(); } c.textAlign = 'center'; c.fillStyle = '#fbfbf2'; d.sets[i].slice(-3).forEach((n, k, l) => { F(92, k === l.length - 1 ? 700 : 400); c.fillText(n, 800 - (l.length - 1 - k) * 92, y); }); c.fillStyle = '#ffc531'; F(96, 700); c.fillText(d.points[i], 925, y); }); st.needsUpdate = true;
  };
  g.userData.score({ names: ['Golden', 'Set'], sets: [[], []], points: ['', ''], server: -1 });
  return g;
}
