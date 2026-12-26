import { ROSTER } from '../sim/roster.js';

// The saved game: one versioned record in local storage. Anything unreadable is replaced, never trusted.
const KEY = 'golden-set/save', VERSION = 1;
export const DEFAULTS = {
  v: VERSION, epoch: 0, // when progress was last erased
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
  one('tier', ['auto', 'low', 'medium', 'high', 'ultra']); one('level', ['relaxed', 'standard', 'expert']); one('ball', ['yellow', 'orange', 'pink']); one('motion', ['auto', 'full', 'reduced']); if (!ROSTER.some((p) => p.id === s.player.id)) s.player.id = DEFAULTS.player.id;
  return s;
}
// Which of two tours is further on.
const further = (a, b) => (a.season - b.season || a.stage - b.stage || a.round - b.round) >= 0;
export class Store {
  constructor() { this.data = clean(this.read()); this.works = true; addEventListener('storage', (e) => { if (e.key === KEY) this.merge(); }); }
  read() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } } // unreadable or refused: start fresh
  // The game may be open twice. Progress made in the other window is taken in, never overwritten; settings
  // belong to whoever changed them last. After an erase, older progress must not come back.
  merge() {
    const raw = this.read(), d = this.data; if (!raw || raw.v !== VERSION) return; const o = clean(raw); if (o.epoch < d.epoch) return;
    if (o.epoch > d.epoch) { for (const k of ['tour', 'best', 'totals', 'seen']) Object.assign(d[k], o[k]); d.epoch = o.epoch; return; }
    const titles = [...new Set([...d.tour.titles, ...o.tour.titles])]; if (!further(d.tour, o.tour)) Object.assign(d.tour, o.tour); d.tour.titles = titles; for (const g of ['best', 'totals']) for (const k in d[g]) d[g][k] = Math.max(d[g][k], o[g][k]); for (const k in d.seen) d.seen[k] = d.seen[k] || o.seen[k];
  }
  save() { this.merge(); this.write(); }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); this.works = true; } catch { this.works = false; } } // private mode or full: play on, and say so on the title screen
  // Kept as the same objects, because sound and input hold on to them.
  reset() { const f = clean(null); for (const k of ['settings', 'player', 'tour', 'best', 'totals', 'seen']) Object.assign(this.data[k], f[k]); this.data.epoch = Date.now(); this.write(); }
  get reduced() { const m = this.data.settings.motion; return m === 'reduced' || (m === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches); }
}
