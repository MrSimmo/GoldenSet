// Court geometry in metres. x runs across, y up, z along the court with the net at z = 0.
export const COURT = { L: 11.885, W: 4.115, DW: 5.485, SERVICE: 6.4, POST: 6.4, NET_C: 0.914, NET_P: 1.07 };
// Room to run and to let a ball die before it meets a wall.
export const ARENA = { X: 9.2, Z: 18.2 };
export const BALL_R = 0.033;
export const STEP = 1 / 120;

export const netHeight = (x) => COURT.NET_C + (COURT.NET_P - COURT.NET_C) * Math.min(1, Math.abs(x) / COURT.POST);

// e: how much upward speed a bounce keeps. mu: grip. grip slows the ball and turns spin into kick.
// stop: how hard a running player can brake (m/s²).
export const SURFACES = {
  hard: { id: 'hard', name: 'Hard', e: 0.755, mu: 0.62, stop: 26, run: 1.0 },
  clay: { id: 'clay', name: 'Clay', e: 0.80, mu: 0.86, stop: 13, run: 0.97 },
  grass: { id: 'grass', name: 'Grass', e: 0.67, mu: 0.42, stop: 19, run: 0.98 },
  night: { id: 'night', name: 'Hard, slick', e: 0.735, mu: 0.52, stop: 24, run: 1.0 },
};

// A ball is good if any part of it touches the line (lines are inside the measured size).
export const inSingles = (x, z) => Math.abs(x) <= COURT.W + BALL_R && Math.abs(z) <= COURT.L + BALL_R;
// `side` is the receiver's half (+1 or -1 in z), `sx` the sign of x of the correct box.
export const inBox = (x, z, side, sx) => z * side > 0 && Math.abs(z) <= COURT.SERVICE + BALL_R && x * sx >= -BALL_R && Math.abs(x) <= COURT.W + BALL_R;
// Signed distance to the nearest line that decides the call; negative means in.
export const outBy = (x, z, box = null) => {
  if (!box) return Math.max(Math.abs(x) - COURT.W, Math.abs(z) - COURT.L) - BALL_R;
  return Math.max(Math.abs(x) - COURT.W, Math.abs(z) - COURT.SERVICE, -x * box.sx) - BALL_R;
};
