// Tennis scoring. Knows nothing about the ball: it is told who won each point.
export const FORMATS = {
  tiebreak: { name: 'Tie-break', note: 'First to 7, about 4 minutes', games: 0, sets: 1 },
  short: { name: 'Short set', note: 'First to 3 games, about 8 minutes', games: 3, sets: 1, suddenDeath: true, lead: 1 },
  set: { name: 'Full set', note: 'First to 6 games, about 20 minutes', games: 6, sets: 1 },
  match: { name: 'Best of three', note: 'Full sets, about 45 minutes', games: 6, sets: 2 },
};
const CALLS = ['Love', 'Fifteen', 'Thirty', 'Forty'];

export class Score {
  constructor(format, firstServer = 0) {
    this.f = typeof format === 'string' ? FORMATS[format] : format;
    this.sets = [0, 0]; this.games = [0, 0]; this.points = [0, 0];
    this.history = [];            // finished sets as [g0, g1, loser's tie-break points or null]
    this.server = firstServer;    // of the game in progress, or of the next point in a tie-break
    this.tiebreak = this.f.games === 0;
    this.tbFirst = firstServer;
    this.winner = -1;
    this.lostThisSet = [0, 0];    // points lost, for the golden set
    this.changeEnds = false;
  }
  get deuceCourt() { return (this.points[0] + this.points[1]) % 2 === 0; }
  // Games still count for tie-break-only matches as one set of one game.
  get target() { return this.f.games || 1; }

  // What `who` would win with the next point: 'match' | 'set' | 'game' | null.
  pointFor(who) {
    if (this.winner >= 0 || !this._winsGame(who)) return null;
    if (!this._winsSet(who)) return 'game';
    return this.sets[who] + 1 >= this.f.sets ? 'match' : 'set';
  }
  _winsGame(w) {
    const a = this.points[w] + 1, b = this.points[1 - w];
    if (this.tiebreak) return a >= 7 && a - b >= 2;
    return a >= 4 && (a - b >= 2 || (this.f.suddenDeath && b === 3));
  }
  _winsSet(w) { const a = this.games[w] + 1, b = this.games[1 - w]; return this.tiebreak || (a >= this.target && a - b >= (this.f.lead || 2)); }

  // Returns the list of things that just happened, in order: 'point', 'game', 'set', 'match', 'ends', 'tiebreak', 'golden'.
  point(w) {
    if (this.winner >= 0) return [];
    const l = 1 - w, out = ['point'];
    this.changeEnds = false;
    this.lostThisSet[l]++;
    const game = this._winsGame(w), set = game && this._winsSet(w);
    this.points[w]++;
    const played = this.points[0] + this.points[1];
    if (!game) {
      if (this.tiebreak) {
        if (played % 2 === 1) this.server = 1 - this.server;
        if (played % 6 === 0) { this.changeEnds = true; out.push('ends'); }
      }
      return out;
    }
    out.push('game');
    const wasTb = this.tiebreak, tbLoser = wasTb ? this.points[l] : null;
    this.games[w]++;
    this.points = [0, 0];
    // After a tie-break the next set opens with whoever received its first point.
    this.server = wasTb ? 1 - this.tbFirst : 1 - this.server;
    const total = this.games[0] + this.games[1];
    if (total % 2 === 1) this.changeEnds = true;
    if (set) {
      out.push('set');
      if (this.lostThisSet[w] === 0 && this.f.games >= 3) out.push('golden');
      this.history.push([this.games[0], this.games[1], tbLoser]);
      this.sets[w]++; this.games = [0, 0]; this.lostThisSet = [0, 0];
      this.tiebreak = this.f.games === 0;
      if (this.sets[w] >= this.f.sets) { this.winner = w; this.changeEnds = false; out.push('match'); return out; }
    } else if (this.f.games && this.games[0] === this.f.games && this.games[1] === this.f.games) {
      this.tiebreak = true; this.tbFirst = this.server; out.push('tiebreak');
    }
    if (this.changeEnds) out.push('ends');
    return out;
  }

  // Scoreboard text for the current game.
  label(who) {
    const a = this.points[who], b = this.points[1 - who];
    if (this.tiebreak) return String(a);
    if (a >= 3 && b >= 3) return a > b ? 'Ad' : a < b ? '' : '40';
    return ['0', '15', '30', '40'][Math.min(3, a)];
  }
  // What the umpire says, server's score first.
  spoken(names) {
    const s = this.server, a = this.points[s], b = this.points[1 - s];
    if (this.tiebreak) {
      if (a === b) return a === 0 ? 'Tie-break' : `${a} all`;
      const lead = a > b ? s : 1 - s;
      return `${Math.max(a, b)}, ${Math.min(a, b) || 'zero'}, ${names[lead]}`;
    }
    if (a === 0 && b === 0) return '';
    if (a >= 3 && b >= 3) return a === b ? (this.f.suddenDeath ? 'Deuce. Deciding point' : 'Deuce') : `Advantage ${names[a > b ? s : 1 - s]}`;
    return a === b ? `${CALLS[a]} all` : `${CALLS[Math.min(3, a)]}, ${CALLS[Math.min(3, b)].toLowerCase()}`;
  }
}
