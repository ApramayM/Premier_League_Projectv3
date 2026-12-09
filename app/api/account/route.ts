import { db } from '@/lib/store';
import { cleanUsername, getPlayer, sameOrigin } from '@/lib/player-auth';
import { failure, json, readJson, UserError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Change the name shown on the table. For name+password players this is also their login name. */
export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Cross-site requests are not allowed.' }, 403);
    const player = await getPlayer();
    if (!player) return json({ error: 'Sign in first.' }, 401);
    const name = cleanUsername((await readJson(req)).name);
    if (!name) throw new UserError('Pick a name of 3–20 letters or numbers (spaces, dots, dashes and underscores allowed inside).');
    const taken = await db().prepare('SELECT 1 FROM players WHERE lower(username)=lower(?) AND id<>?').bind(name, player.userId).first();
    if (taken) throw new UserError('That name is taken. Try another.');
    const r = await db().prepare('UPDATE players SET username=?, display_name=? WHERE id=?').bind(name, name, player.userId).run().catch((e) => {
      if (/duplicate key|unique/i.test(String(e))) throw new UserError('That name is taken. Try another.');
      throw e;
    });
    if (r.meta.changes !== 1) throw new Error('Player not found');
    return json({ ok: true, name });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    if (e instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
    return failure(e, 'Could not change your name. Please try again.');
  }
}
