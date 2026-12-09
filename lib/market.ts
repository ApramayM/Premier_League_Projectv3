// Game rules: pure functions, no I/O. Money is held in integer micro-dollars (UNIT = $1).
// Players place fixed-odds bets: the odds are locked when the bet is placed, and a winning
// bet returns stake × odds. Bets cannot be sold back; they settle when the result is confirmed.

export const UNIT = 1_000_000;
export const CENT = UNIT / 100;
export const STARTING_CASH = 1000 * UNIT;
export const MATCH_LIMIT_SHARE = 0.1; // at most 10% of bankroll staked on one match
export const MIN_STAKE = 1 * UNIT;
export const MIN_ODDS = 1.01;

export type Outcome = 'home' | 'draw' | 'away';
export const outcomes: Outcome[] = ['home', 'draw', 'away'];

export type Market = {
  id: string;
  home: string;
  away: string;
  homeShort?: string;
  awayShort?: string;
  /** Decimal odds offered for home / draw / away. */
  odds: number[];
  /** Implied probabilities in micro-dollars (sum to UNIT); used for display and the model. */
  prices: number[];
  kickoff: string | null;
  updated: string;
  /** 'model' for house Elo odds, 'api-football:<bookmaker>' for bookmaker odds. */
  source: string;
  snapshotAt?: number;
  result?: Outcome;
  closed?: boolean;
  quoted?: boolean;
  week?: number | null;
  fixtureCode?: number;
  homeScore?: number | null;
  awayScore?: number | null;
  started?: boolean;
  archived?: boolean;
};

export type Bet = {
  id: string;
  marketId: string;
  outcome: Outcome;
  /** "Arsenal v Bournemouth · Arsenal" */
  label: string;
  stake: number;
  /** Total return if the bet wins (stake included). */
  payout: number;
  /** Decimal odds at placement, for display (payout / stake). */
  odds: number;
  placedAt: string;
  status: 'open' | 'won' | 'lost';
  settledAt?: string;
};

export type Account = { cash: number; bets: Bet[]; revision: number; version: 2 };

export const freshAccount = (): Account => ({ cash: STARTING_CASH, bets: [], revision: 0, version: 2 });

/** Integer prices that sum to exactly $1, from probabilities. */
export function pricesFromProbabilities(probabilities: number[]) {
  if (probabilities.length !== 3 || probabilities.some((p) => !Number.isFinite(p) || p <= 0)) throw new Error('Invalid probabilities');
  const sum = probabilities.reduce((a, b) => a + b, 0);
  const prices = probabilities.map((p) => Math.round((p / sum) * UNIT));
  prices[1] += UNIT - prices.reduce((a, b) => a + b, 0);
  return prices;
}

/** Bookmaker decimal odds -> implied probabilities, with the bookmaker margin removed. */
export function pricesFromOdds(odds: number[]) {
  if (odds.length !== 3 || odds.some((x) => !Number.isFinite(x) || x <= 1)) throw new Error('Invalid odds');
  return pricesFromProbabilities(odds.map((x) => 1 / x));
}

/** Fair decimal odds for a probability, to two decimals. */
export const oddsFromProbability = (p: number) => Math.max(MIN_ODDS, Math.round((1 / p) * 100) / 100);

/** Sample matches used by the test suite. */
export const examples: Market[] = (
  [
    ['ars-che', 'Arsenal', 'Chelsea', [1.8, 3.8, 4.5]],
    ['mci-new', 'Manchester City', 'Newcastle', [1.5, 4.6, 6.5]],
    ['liv-tot', 'Liverpool', 'Tottenham', [1.7, 4.2, 4.8]],
  ] as [string, string, string, number[]][]
).map(([id, home, away, odds]) => ({ id, home, away, odds, prices: pricesFromOdds(odds), kickoff: null, updated: '', source: 'example' }));

export const credit = (units: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(units / UNIT);

export const label = (m: Pick<Market, 'home' | 'away'>, o: Outcome) => (o === 'home' ? m.home : o === 'away' ? m.away : 'Draw');

export const openBets = (a: Account) => a.bets.filter((b) => b.status === 'open');

/** Balance: cash plus the stakes of bets still waiting on a result. */
export function portfolioValue(a: Account, _markets: Market[] = []) {
  return a.cash + openBets(a).reduce((s, b) => s + b.stake, 0);
}

export function matchAllowance(a: Account, marketId: string, markets: Market[] = []) {
  const bankroll = portfolioValue(a, markets);
  const limit = Math.max(0, Math.floor(bankroll * MATCH_LIMIT_SHARE));
  const committed = openBets(a).filter((b) => b.marketId === marketId).reduce((s, b) => s + b.stake, 0);
  return { bankroll, limit, committed, remaining: Math.max(0, Math.min(a.cash, limit - committed)) };
}

export function isTradable(m: Market | undefined, now = Date.now()) {
  return !!m && !m.result && !m.closed && !m.started && m.quoted !== false && m.odds.length === 3 && !(m.kickoff && Date.parse(m.kickoff) <= now);
}

/** Place a fixed-odds bet. `expectedOdds` must match the current odds, so nobody is surprised by a change. */
export function placeBet(a: Account, m: Market, o: Outcome, stake: number, expectedOdds: number, now = Date.now(), markets: Market[] = [m]) {
  if (!outcomes.includes(o)) throw new Error('Choose home, draw or away.');
  if (!Number.isSafeInteger(stake) || stake % CENT !== 0) throw new Error('Enter a stake in dollars and cents.');
  if (stake < MIN_STAKE) throw new Error(`The minimum stake is ${credit(MIN_STAKE)}.`);
  if (m.result || m.closed || m.started || (m.kickoff && Date.parse(m.kickoff) <= now)) throw new Error('Betting closes at kickoff.');
  if (m.quoted === false || m.odds.length !== 3) throw new Error('Odds are not available for this match yet.');
  const odds = m.odds[outcomes.indexOf(o)];
  if (!(odds >= MIN_ODDS)) throw new Error('Odds are not available for this match yet.');
  if (expectedOdds !== odds) throw new Error('The odds changed. Review the new odds and try again.');
  if (stake > a.cash) throw new Error('Not enough available virtual dollars.');
  const allowance = matchAllowance(a, m.id, markets);
  if (stake > allowance.remaining)
    throw new Error(`The 10% match limit is ${credit(allowance.limit)}. You can stake ${credit(allowance.remaining)} more on this match.`);

  const next: Account = structuredClone(a);
  next.cash -= stake;
  next.bets.unshift({
    id: crypto.randomUUID(), marketId: m.id, outcome: o, label: `${m.home} v ${m.away} · ${label(m, o)}`,
    stake, payout: Math.round(stake * odds), odds, placedAt: new Date(now).toISOString(), status: 'open',
  });
  return next;
}

/** Settle open bets on matches with a confirmed result. Idempotent: settled bets are never paid twice. */
export function settle(a: Account, markets: Market[], now = Date.now()) {
  const next: Account = structuredClone(a);
  for (const bet of next.bets) {
    if (bet.status !== 'open') continue;
    const m = markets.find((x) => x.id === bet.marketId);
    if (!m?.result) continue;
    bet.status = m.result === bet.outcome ? 'won' : 'lost';
    bet.settledAt = new Date(now).toISOString();
    if (bet.status === 'won') next.cash += bet.payout;
  }
  return next;
}

// ---- Migration from the share-trading version --------------------------------------------

type LegacyPosition = { marketId: string; outcome: Outcome; shares: number; cost: number };
type LegacyTrade = { id: string; at: string; label: string; kind: 'buy' | 'sell' | 'settle'; shares: number; amount: number };
type LegacyAccount = { cash: number; positions?: LegacyPosition[]; trades?: LegacyTrade[]; settled?: string[]; revision?: number; demoMarkets?: unknown };

/**
 * Convert a share-trading account to bets without changing anyone's money:
 * each open position becomes an open bet with stake = what was paid and
 * payout = what the shares would pay ($1 each). Cash is untouched.
 */
export function migrateAccount(raw: Account | LegacyAccount, markets: Market[] = []): Account {
  if ((raw as Account).version === 2) return raw as Account;
  const legacy = raw as LegacyAccount;
  const bets: Bet[] = (legacy.positions ?? []).filter((p) => p.shares > 0 && p.cost > 0).map((p) => {
    const m = markets.find((x) => x.id === p.marketId);
    const placed = (legacy.trades ?? []).filter((t) => t.kind === 'buy' && m && t.label.startsWith(`${m.home} v ${m.away}`)).map((t) => t.at).sort()[0];
    const payout = p.shares * UNIT;
    return {
      id: `migrated-${p.marketId}-${p.outcome}`, marketId: p.marketId, outcome: p.outcome,
      label: m ? `${m.home} v ${m.away} · ${label(m, p.outcome)}` : 'Earlier pick',
      stake: p.cost, payout, odds: Math.round((payout / p.cost) * 100) / 100,
      placedAt: placed ?? new Date(0).toISOString(), status: 'open',
    };
  });
  return { cash: legacy.cash, bets, revision: legacy.revision ?? 0, version: 2 };
}
