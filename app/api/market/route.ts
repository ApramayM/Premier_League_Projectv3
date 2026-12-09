import { getPlayer, sameOrigin } from '@/lib/player-auth';
import { db, loadAccount, saveAccount, settleAccount, recordHistory, readHistory, settlementStatus, portfolioId } from '@/lib/store';
import { fresh } from '@/lib/feed';
import { liveMarkets } from '@/lib/live-feed';
import { CENT, freshAccount, outcomes, placeBet, type Outcome } from '@/lib/market';
import { failure, json, readJson, UserError } from '@/lib/http';
import { googleEnabled } from '@/lib/player-auth';

export const dynamic = 'force-dynamic';

async function snapshot() {
  const [player, feed] = await Promise.all([getPlayer(), liveMarkets()]);
  const id = player ? portfolioId(player.userId) : null;
  const account = id ? (await settleAccount(id, feed.markets)).account : freshAccount();
  return { player, id, account, feed };
}

function body(s: Awaited<ReturnType<typeof snapshot>>, history: Awaited<ReturnType<typeof readHistory>>, status: Awaited<ReturnType<typeof settlementStatus>>) {
  const { feed } = s;
  return {
    signedIn: !!s.player, playerName: s.player?.displayName ?? null, googleEnabled: googleEnabled(),
    account: s.account, history, settlementStatus: status,
    markets: feed.markets.filter((m) => !m.archived || s.account.bets.some((b) => b.marketId === m.id)),
    weeks: feed.weeks, selectedWeek: feed.selectedWeek, notice: feed.notice,
    fetchedAt: feed.fetchedAt, fixturesConnected: feed.fixturesConnected,
  };
}

export async function GET() {
  try {
    const s = await snapshot();
    if (s.id) await recordHistory(s.id, s.account, s.feed.markets);
    const [history, status] = await Promise.all([s.id ? readHistory(s.id) : [], settlementStatus()]);
    return json(body(s, history, status));
  } catch (e) {
    return failure(e, 'Could not load the market. Please refresh to try again.');
  }
}

export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Cross-site requests are not allowed.' }, 403);
    const input = await readJson(req);
    const s = await snapshot();
    if (!s.id || !s.player) return json({ error: 'Sign in to place bets.' }, 401);
    if (input.revision !== s.account.revision) return json({ error: 'Your account changed. Refreshed — please try again.' }, 409);
    if (input.action !== 'bet') throw new UserError('Unsupported action.');

    const market = s.feed.markets.find((m) => m.id === input.marketId);
    if (!market) throw new UserError('This match is not available.');
    if (!outcomes.includes(input.outcome as Outcome)) throw new UserError('Choose home, draw or away.');
    if (!fresh(market)) throw new UserError('These odds are out of date. Refresh for current odds.');
    const stakeCents = input.stakeCents;
    if (!Number.isSafeInteger(stakeCents) || (stakeCents as number) <= 0) throw new UserError('Enter a stake in dollars and cents.');
    const next = await saveAccount(s.id, placeBet(
      s.account, market, input.outcome as Outcome, (stakeCents as number) * CENT, input.odds as number, Date.now(), s.feed.markets,
    ));
    await db().prepare('UPDATE players SET last_trade_at=? WHERE id=?').bind(Date.now(), s.player.userId).run();
    await recordHistory(s.id, next, s.feed.markets);
    const [history, status] = await Promise.all([readHistory(s.id), settlementStatus()]);
    return json(body({ ...s, account: next }, history, status));
  } catch (e) {
    if (e instanceof UserError || (e instanceof Error && /kickoff|odds|match limit|virtual dollars|minimum stake|dollars and cents|another request|not available|choose home/i.test(e.message)))
      return json({ error: e.message }, 400);
    if (e instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
    return failure(e, 'Your bet was not placed. Please try again.');
  }
}
