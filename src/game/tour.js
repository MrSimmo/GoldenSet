// The tour, the kits, and what earns them.
import { ROSTER } from '../sim/roster.js';

export const LEVELS = {
  relaxed: { name: 'Relaxed', note: 'Slower balls, kinder timing', skill: -0.34, pace: 0.86, window: 0.085, steady: 0.55 },
  standard: { name: 'Standard', note: 'A fair match', skill: -0.20, pace: 0.95, window: 0.062, steady: 0.75 },
  expert: { name: 'Expert', note: 'Full speed, no favours', skill: -0.08, pace: 1.04, window: 0.045, steady: 1 },
};
export const STAGES = [
  { venue: 'cove', title: 'Cala Rossa Open', foes: [0, 1, 2] }, { venue: 'pineta', title: 'Pineta Clay Cup', foes: [1, 3, 4] },
  { venue: 'lawn', title: 'Wren Lawn Championships', foes: [2, 4, 5] }, { venue: 'skyline', title: 'Skyline Finals', foes: [4, 5, 6] },
];
export const ROUNDS = ['First round', 'Semi-final', 'Final'];
// Your own player never turns up on the other side of the net.
export function opponent(stage, round, mine) { const list = ROSTER.filter((p) => p.id !== mine); return list[Math.min(list.length - 1, STAGES[stage].foes[round])]; }

// Every title won makes your player a little better at everything.
export const GAIN = 0.07;
export const trained = (p, titles) => ({ ...p, stats: Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, Math.min(1, v + GAIN * titles)])) });

export const KITS = [
  { name: 'Riviera', need: null, shirt: '#f6f3e8', second: '#e0654a', trim: '#22357c', shorts: '#26376f', shoe: '#ffffff', pattern: 1, racket: ['#d8432f', '#ffffff'] },
  { name: 'Tramline', need: null, shirt: '#22408f', second: '#f6f3e8', trim: '#dcf03c', shorts: '#f6f3e8', shoe: '#ffffff', pattern: 2, racket: ['#1b2f6e', '#dcf03c'] },
  { name: 'Pine', need: 'title:cove', shirt: '#f3ecd8', second: '#2c6b4a', trim: '#1b3d2b', shorts: '#2c6b4a', shoe: '#f3ecd8', pattern: 3, racket: ['#1f5a3c', '#f3ecd8'] },
  { name: 'Sundown', need: 'title:pineta', shirt: '#ffb04a', second: '#d6457a', trim: '#fff4dc', shorts: '#5a2350', shoe: '#ffe9c8', pattern: 5, racket: ['#d6457a', '#ffb04a'] },
  { name: 'Whites', need: 'title:lawn', shirt: '#fbfbf6', second: '#5b2a86', trim: '#1f5a3c', shorts: '#fbfbf6', shoe: '#ffffff', pattern: 0, racket: ['#f4f2ea', '#5b2a86'] },
  { name: 'Afterglow', need: 'title:skyline', shirt: '#17182c', second: '#ff3d8a', trim: '#39e0ee', shorts: '#17182c', shoe: '#ff3d8a', pattern: 6, racket: ['#17182c', '#39e0ee'] },
  { name: 'Halves', need: 'rally:30', shirt: '#cf3a34', second: '#2a57b4', trim: '#fbfbf2', shorts: '#fbfbf2', shoe: '#2a57b4', pattern: 4, racket: ['#2a57b4', '#cf3a34'] },
  { name: 'Golden', need: 'golden', shirt: '#ffc531', second: '#fff3c4', trim: '#0f1b42', shorts: '#0f1b42', shoe: '#ffc531', pattern: 1, racket: ['#e0a412', '#0f1b42'] },
];
const NEED = { 'title:cove': 'Win the Cala Rossa Open', 'title:pineta': 'Win the Pineta Clay Cup', 'title:lawn': 'Win the Wren Lawn Championships', 'title:skyline': 'Win the Skyline Finals', 'rally:30': 'Keep a 30-shot rally going in Practice', golden: 'Win a set without losing a point' };
export const needText = (k) => NEED[k.need] || '';
export function unlocked(k, d) { if (!k.need) return true; if (k.need === 'golden') return d.totals.goldenSets > 0; const [a, b] = k.need.split(':'); return a === 'title' ? d.tour.titles.includes(b) : d.best.rally >= +b; }
// What the other player wears: never the same shirt colour as yours.
export function foeKit(id, mine) { const i = ROSTER.findIndex((p) => p.id === id), order = [1, 2, 6, 3, 0, 4, 5, 7], k = order[i % order.length]; return k === mine ? order[(i + 1) % order.length] : k; }
