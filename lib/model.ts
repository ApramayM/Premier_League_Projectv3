// House pricing model: Elo ratings built from public Premier League results.
//
// Every fixture gets a price without a paid odds feed. Ratings start from the
// official FPL team strength (a pre-season prior) and are updated, match by
// match in kickoff order, with this season's confirmed scores — the same
// update rule used by the World Football Elo Ratings (eloratings.net).
// When fresh bookmaker odds are available they override these prices.

export type TeamPrior = {
  id: number;
  strength?: number | null;
  strength_overall_home?: number | null;
  strength_overall_away?: number | null;
};

export type PlayedMatch = {
  home: number;
  away: number;
  homeGoals: number;
  awayGoals: number;
  kickoff: string | null;
};

export const BASE_RATING = 1500;
export const HOME_ADVANTAGE = 60;
export const K_FACTOR = 20;
export const PRIOR_SCALE = 1.2;

// Ordered-logit link from Elo difference to home/draw/away (Hvattum & Arntzen 2010,
// "Using ELO ratings for match result prediction in association football", IJF 26(3)).
// Calibrated so two equal teams give ≈45% home, 26% draw, 29% away — roughly the
// long-run Premier League split (check: football-data.co.uk results files).
export const LOGIT_SLOPE = 0.00579; // per Elo point, home advantage included
export const LOGIT_CUT = 0.548;

/** Starting rating from FPL strength fields; falls back to the 1-5 strength tier. */
export function priorRatings(teams: TeamPrior[]): Map<number, number> {
  const overall = teams.map((t) => {
    const h = t.strength_overall_home, a = t.strength_overall_away;
    return Number.isFinite(h) && Number.isFinite(a) ? ((h as number) + (a as number)) / 2 : null;
  });
  const usable = overall.filter((v): v is number => v !== null);
  const mean = usable.length ? usable.reduce((s, v) => s + v, 0) / usable.length : 0;
  const ratings = new Map<number, number>();
  teams.forEach((t, i) => {
    const o = overall[i];
    // FPL overall strength spans roughly 1050-1350; scaled ×1.2 that is a ~360-point Elo spread,
    // in line with the spread of Premier League clubs on clubelo.com.
    if (o !== null && usable.length === teams.length) ratings.set(t.id, BASE_RATING + (o - mean) * PRIOR_SCALE);
    else ratings.set(t.id, BASE_RATING + ((t.strength ?? 3) - 3) * 90);
  });
  return ratings;
}

/** Goal-difference multiplier from the World Football Elo Ratings. */
export function marginMultiplier(goalDiff: number) {
  const n = Math.abs(goalDiff);
  if (n <= 1) return 1;
  if (n === 2) return 1.5;
  return (11 + n) / 8;
}

export function expectedHome(homeRating: number, awayRating: number) {
  return 1 / (1 + 10 ** (-(homeRating + HOME_ADVANTAGE - awayRating) / 400));
}

/** Replay confirmed results in kickoff order. */
export function rateTeams(teams: TeamPrior[], played: PlayedMatch[]) {
  const ratings = priorRatings(teams);
  const ordered = [...played].sort((a, b) => Date.parse(a.kickoff ?? '') - Date.parse(b.kickoff ?? ''));
  for (const m of ordered) {
    const rh = ratings.get(m.home), ra = ratings.get(m.away);
    if (rh === undefined || ra === undefined) continue;
    const actual = m.homeGoals > m.awayGoals ? 1 : m.homeGoals === m.awayGoals ? 0.5 : 0;
    const delta = K_FACTOR * marginMultiplier(m.homeGoals - m.awayGoals) * (actual - expectedHome(rh, ra));
    ratings.set(m.home, rh + delta);
    ratings.set(m.away, ra - delta);
  }
  return ratings;
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Home / draw / away probabilities from two ratings. */
export function outcomeProbabilities(homeRating: number, awayRating: number): [number, number, number] {
  const u = LOGIT_SLOPE * (homeRating + HOME_ADVANTAGE - awayRating);
  const home = sigmoid(u - LOGIT_CUT);
  const away = sigmoid(-u - LOGIT_CUT);
  // Floor each outcome at 2% so no price is ever effectively free or certain.
  const raw = [home, 1 - home - away, away].map((p) => Math.max(0.02, p));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((p) => p / sum) as [number, number, number];
}

/** Decimal odds equivalent of the model, used only for display. */
export function fairOdds(probabilities: number[]) {
  return probabilities.map((p) => Math.round((1 / p) * 100) / 100);
}
