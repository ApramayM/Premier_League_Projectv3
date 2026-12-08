// Game rules: pure functions, no I/O. All money is held in integer micro-dollars (UNIT = $1).

export const UNIT = 1_000_000;
export const STARTING_CASH = 1000 * UNIT;
export const MATCH_LIMIT_SHARE = 0.1; // at most 10% of bankroll committed to one match
export const MAX_SHARES = 1_000_000;

export type Outcome = 'home' | 'draw' | 'away';
export const outcomes: Outcome[] = ['home', 'draw', 'away'];

export type Market = {
  id: string;
  home: string;
  away: string;
  homeShort?: string;
  awayShort?: string;
  odds: number[];
  prices: number[];
  kickoff: string | null;
  updated: string;
  /** 'model' for house Elo prices, 'api-football:<bookmaker>' for bookmaker odds. */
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

export type Position = { marketId: string; outcome: Outcome; shares: number; cost: number };
export type Trade = { id: string; at: string; label: string; kind: 'buy' | 'sell' | 'settle'; shares: number; amount: number };
export type Account = { cash: number; positions: Position[]; trades: Trade[]; settled: string[]; revision: number };

export const freshAccount = (): Account => ({ cash: STARTING_CASH, positions: [], trades: [], settled: [], revision: 0 });

/** Integer prices that sum to exactly $1, from probabilities. */
export function pricesFromProbabilities(probabilities: number[]) {
  if (probabilities.length !== 3 || probabilities.some((p) => !Number.isFinite(p) || p <= 0)) throw new Error('Invalid probabilities');
  const sum = probabilities.reduce((a, b) => a + b, 0);
  const prices = probabilities.map((p) => Math.round((p / sum) * UNIT));
  prices[1] += UNIT - prices.reduce((a, b) => a + b, 0);
  return prices;
}

/** Bookmaker decimal odds -> prices, with the bookmaker margin removed. */
export function pricesFromOdds(odds: number[]) {
  if (odds.length !== 3 || odds.some((x) => !Number.isFinite(x) || x <= 1)) throw new Error('Invalid odds');
  return pricesFromProbabilities(odds.map((x) => 1 / x));
}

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

/** Cash plus open positions marked at current prices (or at their payout once a result is known). */
export function portfolioValue(a: Account, markets: Market[]) {
  return a.cash + a.positions.reduce((total, p) => {
    const m = markets.find((x) => x.id === p.marketId);
    if (m?.result) return total + (m.result === p.outcome ? p.shares * UNIT : 0);
    const price = m?.prices[outcomes.indexOf(p.outcome)];
    return total + (Number.isFinite(price) ? p.shares * (price as number) : p.cost);
  }, 0);
}

export function matchAllowance(a: Account, marketId: string, markets: Market[]) {
  const bankroll = portfolioValue(a, markets);
  const limit = Math.max(0, Math.floor(bankroll * MATCH_LIMIT_SHARE));
  const committed = a.positions.filter((p) => p.marketId === marketId).reduce((s, p) => s + p.cost, 0);
  return { bankroll, limit, committed, remaining: Math.max(0, Math.min(a.cash, limit - committed)) };
}

export function isTradable(m: Market | undefined, now = Date.now()) {
  return !!m && !m.result && !m.closed && !m.started && m.quoted !== false && m.prices.length === 3 && !(m.kickoff && Date.parse(m.kickoff) <= now);
}

export function executeTrade(
  a: Account, m: Market, o: Outcome, side: 'buy' | 'sell', shares: number, expectedPrice: number,
  now = Date.now(), markets: Market[] = [m],
) {
  if (!outcomes.includes(o) || !['buy', 'sell'].includes(side) || !Number.isSafeInteger(shares) || shares < 1 || shares > MAX_SHARES)
    throw new Error('Choose a whole number of shares between 1 and 1,000,000.');
  if (m.result || m.closed || m.started || (m.kickoff && Date.parse(m.kickoff) <= now)) throw new Error('Trading closes at kickoff.');
  if (m.quoted === false || m.prices.length !== 3) throw new Error('Prices are not available for this match yet.');
  const price = m.prices[outcomes.indexOf(o)];
  if (expectedPrice !== price) throw new Error('The price changed. Review the refreshed quote and try again.');

  const amount = price * shares;
  const next: Account = structuredClone(a);
  const p = next.positions.find((x) => x.marketId === m.id && x.outcome === o);
  if (side === 'buy') {
    if (amount > next.cash) throw new Error('Not enough available virtual dollars.');
    const allowance = matchAllowance(a, m.id, markets);
    if (amount > allowance.remaining)
      throw new Error(`The 10% match limit is ${credit(allowance.limit)}. You can commit ${credit(allowance.remaining)} more to this match across all outcomes.`);
    next.cash -= amount;
    if (p) { p.shares += shares; p.cost += amount; } else next.positions.push({ marketId: m.id, outcome: o, shares, cost: amount });
  } else {
    if (!p || p.shares < shares) throw new Error('You do not own that many shares.');
    next.cash += amount;
    p.cost = p.shares === shares ? 0 : Math.round((p.cost * (p.shares - shares)) / p.shares);
    p.shares -= shares;
    next.positions = next.positions.filter((x) => x.shares > 0);
  }
  next.trades.unshift({ id: crypto.randomUUID(), at: new Date(now).toISOString(), label: `${m.home} v ${m.away} · ${label(m, o)}`, kind: side, shares, amount });
  return next;
}

/** Pay $1 per winning share, $0 otherwise. Idempotent per market. */
export function settle(a: Account, markets: Market[]) {
  const next: Account = structuredClone(a);
  for (const m of markets) {
    if (!m.result || next.settled.includes(m.id)) continue;
    const held = next.positions.filter((p) => p.marketId === m.id);
    if (!held.length) continue;
    const winning = held.filter((p) => p.outcome === m.result).reduce((s, p) => s + p.shares, 0);
    const payout = winning * UNIT;
    next.cash += payout;
    next.positions = next.positions.filter((p) => p.marketId !== m.id);
    next.settled.push(m.id);
    next.trades.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), label: `${m.home} v ${m.away} · Result: ${label(m, m.result)}`, kind: 'settle', shares: winning, amount: payout });
  }
  return next;
}
