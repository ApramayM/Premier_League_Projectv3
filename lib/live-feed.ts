import { db } from './store';
import { connected, refreshOdds } from './feed';
import { mapFixtures, type Bootstrap, type Fixture, type Week } from './fixtures';
import type { Market } from './market';

export type LiveFeed = {
  markets: Market[]; weeks: Week[]; selectedWeek: number; notice: string;
  fetchedAt: number; fixturesUpdated: number; fixturesConnected: boolean;
};

/** Official Fantasy Premier League API. Overridable for local development and tests. */
const FPL = (process.env.FPL_API_BASE || 'https://fantasy.premierleague.com/api').replace(/\/$/, '');
const FIXTURE_TTL = 15 * 60_000;
const MARKET_TTL = 5 * 60_000;

async function publicJson(url: string) {
  const r = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; TouchlineFanGame/1.0)' },
    signal: AbortSignal.timeout(15000), cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Premier League fixture feed returned ${r.status}.`);
  return r.json();
}

async function putCache(id: string, updated: number, data: unknown) {
  await db().prepare('INSERT INTO feed_cache (id,updated,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data')
    .bind(id, updated, JSON.stringify(data)).run();
}

async function fixtureSource(force = false) {
  const row = await db().prepare('SELECT data,updated FROM feed_cache WHERE id=?').bind('pl-fixtures-v2').first<{ data: string; updated: number }>();
  if (!force && row && Date.now() - row.updated < FIXTURE_TTL) return { ...JSON.parse(row.data), updated: row.updated } as { bootstrap: Bootstrap; fixtures: Fixture[]; updated: number };

  const [b, f] = (await Promise.all([publicJson(`${FPL}/bootstrap-static/`), publicJson(`${FPL}/fixtures/`)])) as [Bootstrap, Fixture[]];
  if (!Array.isArray(b.teams) || !Array.isArray(b.events) || !Array.isArray(f) || f.length < 1) throw new Error('Incomplete fixture data.');
  const bootstrap: Bootstrap = {
    teams: b.teams.map((t) => ({ id: t.id, name: t.name, short_name: t.short_name, strength: t.strength, strength_overall_home: t.strength_overall_home, strength_overall_away: t.strength_overall_away })),
    events: b.events.map((e) => ({ id: e.id, name: e.name, is_current: e.is_current, is_next: e.is_next, deadline_time: e.deadline_time ?? null })),
  };
  const fixtures = f.map((x) => ({
    id: x.id, code: x.code, event: x.event, team_h: x.team_h, team_a: x.team_a, kickoff_time: x.kickoff_time, started: x.started,
    finished: x.finished, finished_provisional: x.finished_provisional, team_h_score: x.team_h_score, team_a_score: x.team_a_score,
  }));
  const updated = Date.now();
  await putCache('pl-fixtures-v2', updated, { bootstrap, fixtures });
  return { bootstrap, fixtures, updated };
}

const EMPTY = { markets: [], weeks: [], selectedWeek: 0, fetchedAt: 0, fixturesUpdated: 0, fixturesConnected: false };

export async function liveMarkets(force = false): Promise<LiveFeed> {
  const row = await db().prepare('SELECT data,updated FROM feed_cache WHERE id=?').bind('weekly-markets-v2').first<{ data: string; updated: number }>();
  const prior: LiveFeed | null = row ? JSON.parse(row.data) : null;
  if (!force && row && Date.now() - row.updated < MARKET_TTL && prior) return prior;

  // One refresher at a time prevents older requests from overwriting newer final scores.
  const now = Date.now();
  const lease = await db().prepare('INSERT INTO feed_cache (id,updated,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated WHERE feed_cache.updated < ?')
    .bind('weekly-refresh-lock', now + 45000, '{}', now).run();
  if (lease.meta.changes !== 1) return prior ?? { ...EMPTY, notice: 'The schedule is updating. It will appear in a moment.' };

  try {
    const official = await fixtureSource(force);
    // Makes a provider request only when a scheduled refresh has come due (three per matchweek gap).
    const odds = await refreshOdds(official.fixtures.map((f) => f.kickoff_time));
    const merged = mapFixtures(official.bootstrap, official.fixtures, prior?.markets ?? [], odds.markets);
    const books = merged.markets.filter((m) => m.quoted && m.source.startsWith('bookmakers:'));
    const most = Math.max(0, ...books.map((m) => Number(m.source.split(':')[1])));
    const notice = books.length
      ? `Odds: consensus of up to ${most} UK bookmakers, margin removed (via The Odds API), refreshed after each matchweek, midweek and just before the next. The Touchline model prices any match they don’t cover.`
      : 'Prices from the Touchline model: Elo ratings built from this season’s results.' + (connected() && odds.notice ? ' ' + odds.notice : '');
    const feed: LiveFeed = { ...merged, notice, fetchedAt: Date.now(), fixturesUpdated: official.updated, fixturesConnected: true };
    await putCache('weekly-markets-v2', feed.fetchedAt, feed);
    return feed;
  } catch (e) {
    console.error('Fixture refresh failed:', e instanceof Error ? e.message : e);
    if (prior) return { ...prior, markets: prior.markets.map((m) => ({ ...m, closed: true })), fixturesConnected: false, notice: 'The fixture feed is not responding. Results already confirmed are kept; trading pauses until it returns.' };
    return { ...EMPTY, notice: 'The Premier League fixture feed is unavailable. Please try again shortly.' };
  } finally {
    await db().prepare('DELETE FROM feed_cache WHERE id=? AND updated=?').bind('weekly-refresh-lock', now + 45000).run();
  }
}
