// How each player is built. Read by the bake tool (shape) and by the game (colour).
// face: jaw, chin, nose width, nose length, lips, eye size, brow thickness, brow tilt, cheek: 1 is average.
export const LOOKS = {
  mika: { body: 'f', height: 0.985, skin: '#f0c4a4', hair: '#d9a85c', eyes: '#4f7d9c', style: 'pony', wear: 'visor', face: { jaw: 0.90, chin: 0.92, noseW: 0.86, noseL: 0.88, lips: 1.05, eye: 1.08, brow: 0.75, tilt: 0.10, cheek: 1.05 } },
  tomas: { body: 'm', height: 1.0, skin: '#c98f66', hair: '#2e1d14', eyes: '#5b3c22', style: 'waves', wear: 'headband', beard: 0.75, face: { jaw: 1.04, chin: 1.10, noseW: 1.05, noseL: 1.12, lips: 0.95, eye: 0.98, brow: 1.25, tilt: -0.05, cheek: 1.0 } },
  ada: { body: 'f', height: 1.02, skin: '#6f432a', hair: '#1d1512', eyes: '#3a2415', style: 'puff', wear: 'headband', face: { jaw: 0.94, chin: 0.96, noseW: 1.22, noseL: 0.92, lips: 1.40, eye: 1.10, brow: 0.9, tilt: 0.16, cheek: 1.12 } },
  yuki: { body: 'm', height: 0.95, skin: '#ecc49a', hair: '#15131a', eyes: '#2b1b12', style: 'crop', wear: 'cap', face: { jaw: 0.95, chin: 0.94, noseW: 0.98, noseL: 0.86, lips: 1.0, eye: 0.98, brow: 1.0, tilt: 0.04, cheek: 1.08 } },
  luca: { body: 'm', height: 1.01, skin: '#e2ab86', hair: '#5a3420', eyes: '#4d7a4f', style: 'curls', wear: null, beard: 0.35, face: { jaw: 1.02, chin: 1.04, noseW: 0.98, noseL: 1.16, lips: 1.05, eye: 1.0, brow: 1.15, tilt: 0.0, cheek: 0.96 } },
  priya: { body: 'f', height: 0.975, skin: '#a86c45', hair: '#17100e', eyes: '#3b2314', style: 'braid', wear: null, face: { jaw: 0.90, chin: 0.94, noseW: 0.98, noseL: 1.02, lips: 1.18, eye: 1.14, brow: 1.05, tilt: 0.08, cheek: 1.04 } },
  jonah: { body: 'm', height: 1.065, skin: '#54331f', hair: '#14100e', eyes: '#2c1a10', style: 'fade', wear: null, beard: 0.5, face: { jaw: 1.10, chin: 1.12, noseW: 1.28, noseL: 0.98, lips: 1.35, eye: 0.98, brow: 1.1, tilt: -0.04, cheek: 1.08 } },
  ines: { body: 'f', height: 1.01, skin: '#dba47c', hair: '#7a2f1c', eyes: '#5f7f58', style: 'bun', wear: 'headband', face: { jaw: 0.92, chin: 1.0, noseW: 0.90, noseL: 1.04, lips: 1.12, eye: 1.05, brow: 0.95, tilt: 0.20, cheek: 1.02 } },
};
