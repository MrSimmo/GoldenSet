// The saved game: one versioned record in local storage. Anything unreadable is replaced, never trusted.
const KEY = 'golden-set/save', VERSION = 1;
export const DEFAULTS = {
  v: VERSION,
  settings: { tier: 'auto', sound: 0.8, music: 0.5, voice: true, help: true, autorun: true, level: 'standard', replays: true, ball: 'yellow', motion: 'auto', haptics: true },
  player: { id: 'mika', kit: 0 },
  tour: { stage: 0, round: 0, season: 0, titles: [] },
  best: { targets: 0, rally: 0, serve: 0 },
  totals: { matches: 0, wins: 0, aces: 0, goldenSets: 0, longest: 0 },
  seen: { lesson: false },
};
const same = (def, got) => { // keep only fields we know, of the type we expect
  if (Array.isArray(def)) return Array.isArray(got) ? got.filter((x) => typeof x === 'string').slice(0, 40) : [...def];
  if (def && typeof def === 'object') { const o = {}; for (const k in def) o[k] = same(def[k], got && typeof got === 'object' ? got[k] : undefined); return o; }
  if (typeof got !== typeof def || (typeof got === 'number' && !Number.isFinite(got))) return def;
  return got;
};
const LIMIT = { sound: [0, 1], music: [0, 1], kit: [0, 7], stage: [0, 4], round: [0, 2], season: [0, 99] };
function clean(raw) {
  const s = same(DEFAULTS, raw && raw.v === VERSION ? raw : {}); s.v = VERSION;
  for (const group of [s.settings, s.player, s.tour, s.best, s.totals]) for (const k in group) if (typeof group[k] === 'number') { const [lo, hi] = LIMIT[k] || [0, 1e9]; group[k] = Math.min(hi, Math.max(lo, group[k])); if (!['sound', 'music', 'serve'].includes(k)) group[k] = Math.floor(group[k]); }
  const one = (k, list) => { if (!list.includes(s.settings[k])) s.settings[k] = DEFAULTS.settings[k]; };
  one('tier', ['auto', 'low', 'medium', 'high', 'ultra']); one('level', ['relaxed', 'standard', 'expert']); one('ball', ['yellow', 'orange', 'pink']); one('motion', ['auto', 'full', 'reduced']);
  return s;
}
export class Store {
  constructor() { let raw = null; try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { /* unreadable: start fresh */ } this.data = clean(raw); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* private mode or full: play on without saving */ } }
  reset() { this.data = clean(null); this.save(); }
  get reduced() { const m = this.data.settings.motion; return m === 'reduced' || (m === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches); }
}
