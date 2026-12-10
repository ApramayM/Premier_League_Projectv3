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
export const PRIOR_SD = 100;

// Ordered-logit link from Elo difference to home/draw/away (Hvattum & Arntzen 2010,
// "Using ELO ratings for match result prediction in association football", IJF 26(3)).
// Fitted by maximum likelihood on 1,140 Premier League matches (2022/23–2024/25, results from
// football-data.co.uk) and checked out of sample on all 380 of 2025/26: log loss 1.0494 → 1.0404
// versus the earlier hand calibration (0.00579 / 0.548), which priced draws ~2 points short.
// Reproduce with scripts/backtest.mjs.
export const LOGIT_SLOPE = 0.0052; // per Elo point, home advantage included
export const LOGIT_CUT = 0.56;

/**
 * Starting ratings from FPL team strength. FPL has changed the scale between seasons
 * (≈1000-1400 in some, 1-5 in 2026/27, with `strength` null), so values are standardised:
 * a team one standard deviation above average starts PRIOR_SD Elo points above 1500.
 */
export function priorRatings(teams: TeamPrior[], priorSd = PRIOR_SD): Map<number, number> {
  const score = (t: TeamPrior) => {
    const h = t.strength_overall_home, a = t.strength_overall_away;
    if (Number.isFinite(h) && Number.isFinite(a)) return ((h as number) + (a as number)) / 2;
    return Number.isFinite(t.strength) ? (t.strength as number) : null;
  };
  const raw = teams.map(score);
  const known = raw.filter((v): v is number => v !== null);
  const mean = known.length ? known.reduce((s, v) => s + v, 0) / known.length : 0;
  const sd = known.length > 1 ? Math.sqrt(known.reduce((s, v) => s + (v - mean) ** 2, 0) / known.length) : 0;
  return new Map(teams.map((t, i) => {
    const v = raw[i];
    return [t.id, v === null || sd === 0 ? BASE_RATING : BASE_RATING + ((v - mean) / sd) * priorSd];
  }));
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
export function rateTeams(teams: TeamPrior[], played: PlayedMatch[], k = K_FACTOR, priorSd = PRIOR_SD) {
  const ratings = priorRatings(teams, priorSd);
  const ordered = [...played].sort((a, b) => Date.parse(a.kickoff ?? '') - Date.parse(b.kickoff ?? ''));
  for (const m of ordered) {
    const rh = ratings.get(m.home), ra = ratings.get(m.away);
    if (rh === undefined || ra === undefined) continue;
    const actual = m.homeGoals > m.awayGoals ? 1 : m.homeGoals === m.awayGoals ? 0.5 : 0;
    const delta = k * marginMultiplier(m.homeGoals - m.awayGoals) * (actual - expectedHome(rh, ra));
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
/**
 * The standard UK bookmaker price ladder (fractional n/d). Offering only these prices means
 * decimal, fractional and American odds all state the same payout exactly, as at a real bookmaker.
 */
export const LADDER: [number, number][] = [
  [1, 50], [1, 33], [1, 25], [1, 20], [1, 16], [1, 14], [1, 12], [1, 10], [1, 9], [1, 8], [2, 15], [1, 7], [2, 13], [1, 6], [2, 11],
  [1, 5], [2, 9], [1, 4], [2, 7], [3, 10], [1, 3], [4, 11], [2, 5], [4, 9], [1, 2], [8, 15], [4, 7], [8, 13], [4, 6], [8, 11],
  [4, 5], [5, 6], [10, 11], [1, 1], [11, 10], [6, 5], [5, 4], [11, 8], [6, 4], [13, 8], [7, 4], [15, 8], [2, 1], [9, 4], [12, 5],
  [5, 2], [13, 5], [11, 4], [3, 1], [10, 3], [7, 2], [4, 1], [9, 2], [5, 1], [11, 2], [6, 1], [13, 2], [7, 1], [15, 2], [8, 1],
  [17, 2], [9, 1], [10, 1], [11, 1], [12, 1], [14, 1], [16, 1], [18, 1], [20, 1], [22, 1], [25, 1], [28, 1], [33, 1], [40, 1], [50, 1],
];
const LADDER_DECIMALS = LADDER.map(([n, d]) => 1 + n / d);

/** Decimal odds for each probability, snapped to the nearest ladder price by implied probability. */
export function fairOdds(probabilities: number[]) {
  return probabilities.map((p) => {
    let best = LADDER_DECIMALS[0];
    for (const o of LADDER_DECIMALS) if (Math.abs(1 / o - p) < Math.abs(1 / best - p)) best = o;
    return best;
  });
}
