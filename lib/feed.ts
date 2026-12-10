// Bookmaker odds from The Odds API (https://the-odds-api.com), priced as the margin-free consensus
// of UK bookmakers and exchanges. Odds refresh three times between matchweeks (see odds-policy.ts),
// about 13 requests a month against the free plan's 500; every request is claimed and counted in the
// database before it is made, whatever the traffic.
import { dueSlot, refreshSchedule, snapshotIsFresh } from './odds-policy';
import { db } from './store';
import { pricesFromProbabilities, type Market } from './market';
import { fairOdds } from './model';

export const connected = () => Boolean(process.env.THE_ODDS_API_KEY);
// Backstops in case the schedule misbehaves (e.g. a fixture feed glitch): normal use is ~3 a week.
export const DAILY_REQUEST_LIMIT = 3;
export const MONTHLY_REQUEST_LIMIT = 40;
export const MIN_BOOKS = 3;
const CACHE = 'bookmaker-odds-v1';
const ENDPOINT = 'https://api.the-odds-api.com/v4/sports/soccer_epl/odds';

type Feed = { markets: Market[]; notice: string; fetchedAt: number };
type Outcome = { name: string; price: number };
type Book = { key: string; markets: { key: string; outcomes: Outcome[] }[] };
export type OddsEvent = { id: string; commence_time: string; home_team: string; away_team: string; bookmakers: Book[] };
class FeedError extends Error {}

export const fresh = (m: Market) => snapshotIsFresh(m.snapshotAt ?? 0);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * One market per upcoming event: remove each book's margin (proportional normalisation), take the
 * median probability per outcome across books, renormalise, and quote it on the bookmaker ladder.
 */
export function consensusMarkets(events: OddsEvent[], now = Date.now()): Market[] {
  const markets: Market[] = [];
  for (const e of events) {
    const kickoff = Date.parse(e.commence_time);
    if (!Number.isFinite(kickoff) || kickoff <= now || !e.home_team || !e.away_team) continue;
    const books: number[][] = [];
    for (const b of e.bookmakers ?? []) {
      const h2h = b.markets?.find((m) => m.key === 'h2h');
      const price = (name: string) => Number(h2h?.outcomes.find((o) => o.name === name)?.price);
      const odds = [price(e.home_team), price('Draw'), price(e.away_team)];
      if (h2h?.outcomes.length !== 3 || odds.some((o) => !Number.isFinite(o) || o <= 1)) continue;
      const implied = odds.map((o) => 1 / o), total = implied.reduce((a, c) => a + c, 0);
      books.push(implied.map((p) => p / total));
    }
    if (books.length < MIN_BOOKS) continue;
    const raw = [0, 1, 2].map((i) => median(books.map((p) => p[i])));
    const total = raw.reduce((a, c) => a + c, 0);
    const probabilities = raw.map((p) => p / total);
    markets.push({
      id: 'toa:' + e.id, home: e.home_team, away: e.away_team, kickoff: new Date(kickoff).toISOString(),
      odds: fairOdds(probabilities), prices: pricesFromProbabilities(probabilities),
      source: `bookmakers:${books.length}`, updated: new Date(now).toISOString(), snapshotAt: now,
    });
  }
  return markets;
}

async function save(id: string, data: unknown, updated = Date.now()) {
  await db().prepare('INSERT INTO feed_cache (id,updated,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data')
    .bind(id, updated, JSON.stringify(data)).run();
}

/** Cached quotes only; never contacts the provider. Expired quotes are closed so the model takes over. */
export async function oddsMarkets(): Promise<Feed> {
  const cached = await db().prepare('SELECT data,updated FROM feed_cache WHERE id=?').bind(CACHE).first<{ data: string; updated: number }>();
  const status = await db().prepare('SELECT data FROM feed_cache WHERE id=?').bind('odds-status').first<{ data: string }>();
  const markets: Market[] = cached ? JSON.parse(cached.data).markets : [];
  return {
    markets: markets.map((m) => ({ ...m, closed: m.closed || !fresh(m) })),
    fetchedAt: cached?.updated ?? 0,
    notice: !connected() ? 'Bookmaker odds are not connected.' : status ? JSON.parse(status.data).notice : 'The first bookmaker odds update is pending.',
  };
}

/** Counter that only increments while below `limit`; true if this request may proceed. */
async function take(id: string, limit: number, now: number) {
  const r = await db().prepare('INSERT INTO feed_cache (id,updated,data) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=(CAST(feed_cache.data AS integer)+1)::text WHERE CAST(feed_cache.data AS integer)<?')
    .bind(id, now, '1', limit).run();
  return r.meta.changes === 1;
}

/**
 * Refresh bookmaker odds if a scheduled refresh (from the fixture list's kickoff times) has come due
 * and nobody has made it yet. Safe to call on every page build: the slot claim and the daily and
 * monthly counters live in Postgres, so concurrent instances make one request per slot.
 */
export async function refreshOdds(kickoffs: (string | null)[], now = Date.now()): Promise<Feed> {
  if (!connected()) return oddsMarkets();
  const slot = dueSlot(refreshSchedule(kickoffs), now);
  if (slot === null) return oddsMarkets();
  const day = new Date(now).toISOString().slice(0, 10), month = day.slice(0, 7);
  const claim = await db().prepare('INSERT INTO feed_cache (id,updated,data) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING').bind('odds-attempt:' + slot, now, '{}').run();
  if (claim.meta.changes !== 1) return oddsMarkets();
  try {
    if (!(await take('odds-budget:' + day, DAILY_REQUEST_LIMIT, now))) throw new FeedError('Daily bookmaker-odds allowance used; prices update again tomorrow.');
    if (!(await take('odds-month:' + month, MONTHLY_REQUEST_LIMIT, now))) throw new FeedError('Monthly bookmaker-odds allowance used; the house model prices matches until the 1st.');
    const url = new URL(ENDPOINT);
    url.search = new URLSearchParams({ apiKey: process.env.THE_ODDS_API_KEY!, regions: 'uk', markets: 'h2h', oddsFormat: 'decimal' }).toString();
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (response.status === 401) throw new FeedError('The Odds API rejected the key.');
    if (response.status === 429) throw new FeedError('The Odds API allowance is exhausted; the house model prices matches meanwhile.');
    if (!response.ok) throw new FeedError('The Odds API is temporarily unavailable; last prices are kept.');
    const events = (await response.json()) as OddsEvent[];
    if (!Array.isArray(events)) throw new FeedError('The Odds API returned incomplete data; last prices are kept.');
    const markets = consensusMarkets(events, now);
    const remaining = Number(response.headers.get('x-requests-remaining'));
    await save(CACHE, { markets }, now);
    await save('odds-status', { ok: true, quoted: markets.length, remaining: Number.isFinite(remaining) ? remaining : null,
      notice: markets.length ? '' : 'No upcoming Premier League odds were published; the house model prices matches meanwhile.' }, now);
  } catch (error) {
    if (!(error instanceof FeedError)) console.error('Odds refresh failed:', error instanceof Error ? error.message : error);
    await save('odds-status', { ok: false, notice: error instanceof FeedError ? error.message : 'The bookmaker odds update failed; last prices are kept.' }, now);
  }
  return oddsMarkets();
}
