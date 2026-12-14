import type { Market, Outcome } from './market';
import { pricesFromProbabilities } from './market';
import { fairOdds, outcomeProbabilities, rateTeams, type PlayedMatch } from './model';

export type Week = { id: number; name: string; is_current: boolean; is_next: boolean; deadline_time?: string | null };
export type Team = {
  id: number; name: string; short_name?: string;
  strength?: number | null; strength_overall_home?: number | null; strength_overall_away?: number | null;
};
export type Bootstrap = { teams: Team[]; events: Week[] };
export type Fixture = {
  id: number; code: number; event: number | null; team_h: number; team_a: number; kickoff_time: string | null;
  started: boolean | null; finished: boolean; finished_provisional: boolean; team_h_score: number | null; team_a_score: number | null;
};

const aliases: Record<string, string> = {
  'man city': 'manchester city', 'man utd': 'manchester united', 'man united': 'manchester united',
  spurs: 'tottenham hotspur', tottenham: 'tottenham hotspur', newcastle: 'newcastle united',
  'brighton and hove albion': 'brighton', 'brighton & hove albion': 'brighton',
  'nottm forest': 'nottingham forest', 'nott m forest': 'nottingham forest', leeds: 'leeds united',
  wolves: 'wolverhampton wanderers', ipswich: 'ipswich town', 'west ham': 'west ham united',
  'afc bournemouth': 'bournemouth', leicester: 'leicester city', hull: 'hull city', coventry: 'coventry city',
  'sheffield utd': 'sheffield united', luton: 'luton town', 'leeds utd': 'leeds united', 'west bromwich albion': 'west brom',
};

export function teamKey(name: string) {
  const cleaned = name.toLowerCase().replace(/[.'’]/g, '').replace(/\s+/g, ' ').trim();
  return aliases[cleaned] ?? cleaned;
}

export function sameFixture(a: Pick<Market, 'home' | 'away' | 'kickoff'>, b: Pick<Market, 'home' | 'away' | 'kickoff'>) {
  return teamKey(a.home) === teamKey(b.home) && teamKey(a.away) === teamKey(b.away) && !!a.kickoff && !!b.kickoff &&
    Math.abs(Date.parse(a.kickoff) - Date.parse(b.kickoff)) <= 6 * 3600000;
}

const validScore = (n: number | null) => Number.isInteger(n) && (n as number) >= 0;
/** A match is over by this long after kickoff (90 minutes, half-time and stoppage time). */
export const FULL_TIME_AFTER_MS = 2.5 * 3600_000;

/**
 * Merge the official schedule with bookmaker quotes (if any) and the house model.
 * A match is tradable until kickoff when it has either a fresh bookmaker quote or a model price.
 */
export function mapFixtures(bootstrap: Bootstrap, fixtures: Fixture[], previous: Market[], quotes: Market[], now = Date.now()) {
  if (!Array.isArray(bootstrap.teams) || !Array.isArray(bootstrap.events) || !Array.isArray(fixtures) || !fixtures.length)
    throw new Error('The fixture feed is incomplete.');
  const teams = new Map(bootstrap.teams.map((t) => [t.id, t]));

  const played: PlayedMatch[] = fixtures
    .filter((f) => f.finished && validScore(f.team_h_score) && validScore(f.team_a_score))
    .map((f) => ({ home: f.team_h, away: f.team_a, homeGoals: f.team_h_score!, awayGoals: f.team_a_score!, kickoff: f.kickoff_time }));
  const ratings = rateTeams(bootstrap.teams, played);

  const markets: Market[] = fixtures.map((f) => {
    const home = teams.get(f.team_h), away = teams.get(f.team_a);
    if (!home || !away || !Number.isInteger(f.code)) throw new Error('Unknown fixture teams.');
    const identity = { home: home.name, away: away.name, kickoff: f.kickoff_time };
    const prior = previous.find((m) => m.fixtureCode === f.code) ?? previous.find((m) => !m.fixtureCode && sameFixture(m, identity));
    const quote = quotes.find((m) => !m.closed && sameFixture(m, identity));

    const scoresValid = validScore(f.team_h_score) && validScore(f.team_a_score);
    // Settle on the result at the final whistle, as bookmakers do. FPL sets finished_provisional at
    // full time but only sets finished after its end-of-gameweek data check, which can be days later.
    // The time guard ignores a provisional flag that appears implausibly early.
    const fullTime = f.finished === true ||
      (f.finished_provisional === true && f.started === true && !!f.kickoff_time && now - Date.parse(f.kickoff_time) >= FULL_TIME_AFTER_MS);
    const result: Outcome | undefined = prior?.result ?? (fullTime && scoresValid
      ? (f.team_h_score! > f.team_a_score! ? 'home' : f.team_h_score! < f.team_a_score! ? 'away' : 'draw')
      : undefined);

    const started = f.started === true || (!!f.kickoff_time && Date.parse(f.kickoff_time) <= now);
    let pricing: Pick<Market, 'odds' | 'prices' | 'updated' | 'snapshotAt' | 'source'>;
    if (quote) {
      pricing = { odds: quote.odds, prices: quote.prices, updated: quote.updated, snapshotAt: quote.snapshotAt, source: quote.source };
    } else if (!result && !started && f.kickoff_time) {
      const probabilities = outcomeProbabilities(ratings.get(f.team_h)!, ratings.get(f.team_a)!);
      pricing = { odds: fairOdds(probabilities), prices: pricesFromProbabilities(probabilities), updated: new Date(now).toISOString(), snapshotAt: now, source: 'model' };
    } else {
      // Keep the last known prices so open positions stay marked until settlement.
      pricing = { odds: prior?.odds ?? [], prices: prior?.prices ?? [], updated: prior?.updated ?? '', snapshotAt: prior?.snapshotAt, source: prior?.source ?? '' };
    }
    const quoted = pricing.prices.length === 3 && !result && !started && !!f.kickoff_time;
    return {
      id: prior?.id ?? `pl:${f.code}`, fixtureCode: f.code, archived: false, ...identity,
      homeShort: home.short_name, awayShort: away.short_name, week: f.event,
      homeScore: f.team_h_score, awayScore: f.team_a_score, started, result, ...pricing, quoted, closed: !quoted,
    };
  });

  // Keep historical positions addressable after a new season replaces the public feed.
  for (const old of previous) if (!markets.some((m) => m.id === old.id)) markets.push({ ...old, closed: true, archived: true });

  const weeks = bootstrap.events.map((e) => ({ id: e.id, name: e.name, is_current: e.is_current, is_next: e.is_next, deadline_time: e.deadline_time ?? null }));
  // Open on the earliest gameweek that still has a match to trade or settle.
  const live = weeks.find((w) => markets.some((m) => m.week === w.id && !m.result && !m.archived));
  const selectedWeek = live?.id ?? weeks.find((w) => w.is_next)?.id ?? weeks.find((w) => w.is_current)?.id ?? weeks.at(-1)?.id ?? 0;
  return { markets, weeks, selectedWeek };
}
