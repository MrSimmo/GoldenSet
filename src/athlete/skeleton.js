// Bones and bind pose, shared by the bake tool and the game. The body faces -z; its right is +x.
// Bones are stored flat: the animator writes each one's place in body space directly.
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head',
  'clavR', 'armR', 'armTR', 'foreR', 'foreTR', 'handR', 'clavL', 'armL', 'armTL', 'foreL', 'foreTL', 'handL',
  'thighR', 'shinR', 'footR', 'toeR', 'thighL', 'shinL', 'footL', 'toeL', 'hair1', 'hair2', 'hair3'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));

const D = Math.SQRT1_2; // arms hang at 45 degrees in the bind pose
function bind(o) {
  const j = {
    hips: [0, o.hip + 0.03, 0], spine: [0, o.hip + 0.14, 0.004], chest: [0, o.hip + 0.29, 0.008], neck: [0, o.sh + 0.062, 0.020], head: [0, o.sh + 0.150, 0.006],
    clavR: [0.028, o.sh + 0.012, -0.004], armR: [o.sw, o.sh, 0.010], foreR: [o.sw + o.ua * D, o.sh - o.ua * D, 0.012], handR: [o.sw + (o.ua + o.fa) * D, o.sh - (o.ua + o.fa) * D, 0.0],
    thighR: [o.hw, o.hip, 0.0], shinR: [o.hw + 0.008, o.hip - o.th, -0.004], footR: [o.hw + 0.014, 0.088, 0.018], toeR: [o.hw + 0.018, 0.030, -0.118],
  };
  j.armTR = j.armR; j.foreTR = [0, 1, 2].map((i) => j.foreR[i] + (j.handR[i] - j.foreR[i]) * 0.45);
  for (const k of ['clav', 'arm', 'armT', 'fore', 'foreT', 'hand', 'thigh', 'shin', 'foot', 'toe']) j[k + 'L'] = [-j[k + 'R'][0], j[k + 'R'][1], j[k + 'R'][2]];
  j.hair1 = [0, j.head[1] + 0.150, 0.105]; j.hair2 = [0, j.head[1] + 0.06, 0.145]; j.hair3 = [0, j.head[1] - 0.05, 0.155];
  return j;
}
export const BODY = {
  m: { hip: 0.945, sh: 1.452, sw: 0.172, ua: 0.285, fa: 0.258, hw: 0.092, th: 0.435 },
  f: { hip: 0.915, sh: 1.388, sw: 0.148, ua: 0.268, fa: 0.243, hw: 0.090, th: 0.422 },
};
export const BIND = { m: bind(BODY.m), f: bind(BODY.f) };

// Right-hand frame in the bind pose: u runs out along the forearm, f is forward, n is the back of the hand.
export const HAND = { u: [D, -D, 0], f: [0, 0, -1], n: [D, D, 0] };
// The racket handle crosses the palm at a slant. Same frame: [along u, along f].
export const GRIP = { at: [0.078, 0.004, -0.024], dir: [0.56, 0.8285, 0] };

// Part ids, written to every vertex and read by the material.
export const PART = { skin: 0, eye: 1, brow: 2, hair: 3, shirt: 4, trim: 5, shorts: 6, under: 7, sock: 8, shoe: 9, sole: 10, band: 11, cap: 12, lace: 13 };
