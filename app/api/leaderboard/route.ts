import { db } from '@/lib/store';
import { getPlayer } from '@/lib/player-auth';
import { liveMarkets } from '@/lib/live-feed';
import { rankPlayers } from '@/lib/leaderboard';
import { failure, json } from '@/lib/http';
import { migrateAccount } from '@/lib/market';

export const dynamic = 'force-dynamic';
const ACTIVE_DAYS = 30;

/** Public table of players who bet in the last 30 days, ranked by balance (cash + open stakes). */
export async function GET() {
  try {
    const [player, feed] = await Promise.all([getPlayer(), liveMarkets()]);
    const rows = await db().prepare(
      'SELECT p.id, p.display_name AS "displayName", a.data FROM players p JOIN portfolios a ON a.id = p.id || \':live\' WHERE p.last_trade_at >= ?',
    ).bind(Date.now() - ACTIVE_DAYS * 86400000).all<{ id: string; displayName: string; data: string }>();
    const ranked = rankPlayers(rows.results.map((p) => ({ ...p, account: migrateAccount(JSON.parse(p.data), feed.markets) })), feed.markets);
    const clean = (p: (typeof ranked)[number]) => ({ rank: p.rank, name: p.name, value: p.value, returnPercent: p.returnPercent, isYou: p.id === player?.userId });
    const me = ranked.find((p) => p.id === player?.userId);
    return json({ players: ranked.slice(0, 100).map(clean), yourRank: me ? clean(me) : null, total: ranked.length, updatedAt: feed.fetchedAt });
  } catch (e) {
    return failure(e, 'The leaderboard is temporarily unavailable.');
  }
}
