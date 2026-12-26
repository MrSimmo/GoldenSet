// The four venues: light, colours and layout. `ui` colours are the DESIGN.md court tokens.
export const VENUES = {
  cove: {
    id: 'cove', name: 'Cala Rossa', note: 'Hard court above the sea. An even, honest bounce.', surface: 'hard', scenery: 'cove', ui: ['#2546a8', '#1c3789'],
    sky: { sun: [-0.52, 0.37, -0.74], sunColor: '#ffd7a0', zenith: '#3a78c8', horizon: '#ffdfb4', glow: '#ff9d4a', glowK: 0.9, cloud: 0.46, cloudLit: '#fff0d8', cloudShade: '#a8a0b8', haze: 0.0011 },
    light: { color: '#ffd09a', intensity: 5.0, ambient: 0.95, ground: '#7a5a58' },
    grade: { exposure: 1.06, saturation: 1.06, contrast: 0.22, warm: [1.03, 1.0, 0.955], cool: [0.95, 0.99, 1.08], bloom: 0.34, shaft: [1.0, 0.62, 0.30] },
    court: { inner: '#4a72b4', outer: '#d58a6b' }, net: '#22314f',
    arena: { sign: ['#1c3789', '#fbfbf2', '#ffc531'], wall: '#f3eadb', step: '#e9dcc6', edge: '#fbf6ea', seat: '#d86a4c', rail: '#fbfbf2', chair: '#fbfbf2', bag: ['#d1442f', '#fbfbf2'], parasol: ['#fbfbf2', '#e0563a'], staff: '#ffc531', full: 0.86, hats: 0.42,
      shirts: ['#fbfbf2', '#f4e3c4', '#d9765e', '#5b78b8', '#e8c07a', '#9fcdd0', '#f7f7f7', '#dba6b2', '#46546e', '#fbfbf2', '#e9e2d0'], stands: [['far', 5, 17], ['near', 9, 19], ['left', 6, 25], ['right', 5, 11, -9.6], ['right', 5, 11, 9.6]], boards: [[-13.4, -17.6, 0.55], [13.4, 17.6, Math.PI + 0.55]] },
    ambience: 'sea',
  },
  pineta: {
    id: 'pineta', name: 'Pineta', note: 'Clay under the pines. The ball sits up and slows down.', surface: 'clay', scenery: 'pineta', ui: ['#a8431f', '#8a3417'],
    sky: { sun: [0.55, 0.80, -0.42], sunColor: '#fff0d2', zenith: '#2f74c4', horizon: '#cfe4ee', glow: '#fff0cc', glowK: 0.5, cloud: 0.34, cloudLit: '#ffffff', cloudShade: '#b6c4d6', haze: 0.0010 },
    light: { color: '#fff0d4', intensity: 4.6, ambient: 0.85, ground: '#8a5030' },
    grade: { exposure: 0.98, saturation: 1.06, contrast: 0.24, warm: [1.02, 1.0, 0.97], cool: [0.98, 1.0, 1.05], bloom: 0.22, shaft: [0.5, 0.45, 0.34] },
    court: { inner: '#b0694a', outer: '#a05c40' }, net: '#24432f',
    arena: { sign: ['#1f4a34', '#f7f1e0', '#ffc531'], wall: '#ddccab', step: '#d8c6a4', edge: '#efe3c8', seat: '#2c5c42', rail: '#e8dcc0', chair: '#f4eedc', bag: ['#1f4a34', '#f7f1e0'], parasol: ['#f7f1e0', '#2c6b4a'], staff: '#1f4a34', full: 0.88, hats: 0.55, wear: 0.36, block: 0.42,
      shirts: ['#f7f3e6', '#efe0c0', '#c98a5a', '#7d9a78', '#f2f2ee', '#d9b04c', '#a8c4cc', '#cf7a62', '#5a6f5e', '#fbfbf2'], stands: [['far', 8, 21], ['near', 8, 21], ['left', 7, 30], ['right', 7, 12, -9.4], ['right', 7, 12, 9.4]], boards: [[-14.2, -17.4, 0.6], [14.2, 17.4, Math.PI + 0.6]], boardColor: '#173726' },
    ambience: 'park',
  },
  lawn: {
    id: 'lawn', name: 'Wren Lawn', note: 'Grass, cut this morning. The ball skids and stays low.', surface: 'grass', scenery: 'lawn', ui: ['#2f6b34', '#245528'],
    sky: { sun: [-0.50, 0.92, -0.34], sunColor: '#fffaf0', zenith: '#3f86d4', horizon: '#dcebf4', glow: '#ffffff', glowK: 0.35, cloud: 0.72, cloudLit: '#ffffff', cloudShade: '#a7b7cb', haze: 0.0011 },
    light: { color: '#fff8ea', intensity: 4.0, ambient: 1.0, ground: '#4d6a34' },
    grade: { exposure: 0.94, saturation: 1.04, contrast: 0.22, warm: [1.01, 1.0, 0.98], cool: [0.98, 1.0, 1.04], bloom: 0.16, shaft: null },
    court: { inner: '#5f8f38', outer: '#4e7f31' }, net: '#1e4a30',
    arena: { sign: ['#1d4d33', '#f6f3ea', '#ffc531'], wall: '#1f5a3c', step: '#cfc9b8', edge: '#e9e4d4', seat: '#1f5a3c', rail: '#f6f3ea', chair: '#1f5a3c', bag: ['#f6f3ea', '#5b2a86'], parasol: ['#f6f3ea', '#5b2a86'], staff: '#22405e', full: 0.93, hats: 0.6, back: '#1f5a3c',
      shirts: ['#fbfbf6', '#f3ead2', '#cfdcea', '#f1d3da', '#fbfbf6', '#c7d8b8', '#e4dcef', '#f6f3ea', '#8fa5c4', '#efe3a8'], stands: [['far', 7, 20], ['near', 7, 20], ['left', 7, 30], ['right', 6, 12, -9.4], ['right', 6, 12, 9.4]], boards: [[-13.8, -17.4, 0.6], [13.8, 17.4, Math.PI + 0.6]], boardColor: '#143524' },
    ambience: 'garden',
  },
  skyline: {
    id: 'skyline', name: 'Skyline', note: 'A rooftop at night, slick from the rain. Quick, and a touch low.', surface: 'night', scenery: 'skyline', ui: ['#4a2a94', '#392074'],
    sky: { sun: [0.45, 0.70, -0.55], sunColor: '#ffffff', zenith: '#070a1e', horizon: '#241a44', glow: '#2a2050', glowK: 0.2, cloud: 0.30, cloudLit: '#3a2f5c', cloudShade: '#17142e', haze: 0.0016, stars: 0.8, city: '#4a2348' },
    light: { dir: [-0.42, 0.86, -0.36], color: '#dfe8ff', intensity: 3.6, ambient: 1.25, ground: '#2a2348', softness: 0.7, fills: [{ dir: [0.5, 0.8, 0.45], color: '#b9c6ff', intensity: 1.15 }, { dir: [0.45, 0.7, -0.6], color: '#ffd9e6', intensity: 0.7 }] },
    grade: { exposure: 1.12, saturation: 1.10, contrast: 0.26, warm: [1.0, 0.99, 1.0], cool: [0.96, 0.96, 1.10], bloom: 0.46, shaft: null, occlusion: [0.16, 0.15, 0.24] },
    court: { inner: '#44378c', outer: '#1f2338' }, net: '#5a5f78',
    arena: { sign: ['#0c0a22', '#e9e6ff', '#ffc531'], led: true, wall: '#272a3a', step: '#33374a', edge: '#565c78', seat: '#5a35b0', rail: '#8f96b8', chair: '#c9cde0', bag: ['#ff3d8a', '#dfe4ff'], staff: '#ff3d8a', full: 0.95, hats: 0.08, crowdDim: 0.85,
      shirts: ['#e9e6ff', '#2c2f48', '#ff5a9a', '#39c6d6', '#f4f4ff', '#3c3f5a', '#7a5cf0', '#ffc24a', '#20222f', '#c7cbe4'], stands: [['far', 7, 19], ['near', 7, 19], ['left', 7, 22], ['right', 6, 9, -7.2], ['right', 6, 9, 7.2]], boards: [[-13.4, -17.4, 0.6], [13.4, 17.4, Math.PI + 0.6]], boardColor: '#0c0a22' },
    ambience: 'city',
  },
};
export const VENUE_IDS = ['cove', 'pineta', 'lawn', 'skyline'];
