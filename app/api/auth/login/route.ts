import { db } from '@/lib/store';
import { cleanUsername, hashPassword, sameOrigin, startSession, verifyPassword } from '@/lib/player-auth';
import { failure, json, readJson, UserError } from '@/lib/http';

export const dynamic = 'force-dynamic';
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60_000;
// Spend the same hashing time for unknown names, so responses don't reveal who has an account.
const decoy = hashPassword('decoy-password-for-timing');

export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Cross-site requests are not allowed.' }, 403);
    const input = await readJson(req);
    const username = cleanUsername(input.username);
    const password = typeof input.password === 'string' && input.password.length <= 200 ? input.password : '';
    const row = username
      ? await db().prepare('SELECT id,password_hash,failed_logins,locked_until FROM players WHERE lower(username)=lower(?)').bind(username)
          .first<{ id: string; password_hash: string | null; failed_logins: number; locked_until: number }>()
      : null;
    if (row && row.locked_until > Date.now()) throw new UserError('Too many attempts. Try again in 15 minutes.');
    const ok = row?.password_hash ? await verifyPassword(password, row.password_hash) : (await verifyPassword(password, await decoy), false);
    if (!row || !ok) {
      if (row) {
        const failures = row.failed_logins + 1;
        await db().prepare('UPDATE players SET failed_logins=?,locked_until=? WHERE id=?')
          .bind(failures >= MAX_FAILURES ? 0 : failures, failures >= MAX_FAILURES ? Date.now() + LOCK_MS : 0, row.id).run();
      }
      throw new UserError('That name and password don’t match.');
    }
    await db().prepare('UPDATE players SET failed_logins=0,locked_until=0 WHERE id=?').bind(row.id).run();
    return json({ ok: true }, 200, { 'Set-Cookie': await startSession(row.id) });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    if (e instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
    return failure(e, 'Could not log you in. Please try again.');
  }
}
