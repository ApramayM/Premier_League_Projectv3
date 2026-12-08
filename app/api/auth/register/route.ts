import { db } from '@/lib/store';
import { cleanUsername, hashPassword, sameOrigin, startSession, validPassword } from '@/lib/player-auth';
import { failure, json, readJson, UserError } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Cross-site requests are not allowed.' }, 403);
    const input = await readJson(req);
    const username = cleanUsername(input.username);
    if (!username) throw new UserError('Pick a name of 3–20 letters or numbers (spaces, dots, dashes and underscores allowed inside).');
    if (!validPassword(input.password)) throw new UserError('Use a password of at least 8 characters.');
    const taken = await db().prepare('SELECT 1 FROM players WHERE lower(username)=lower(?)').bind(username).first();
    if (taken) throw new UserError('That name is taken. Try another, or log in.');
    const id = crypto.randomUUID();
    const created = await db().prepare('INSERT INTO players (id,username,display_name,password_hash,created_at,last_trade_at) VALUES (?,?,?,?,?,0) ON CONFLICT DO NOTHING')
      .bind(id, username, username, await hashPassword(input.password), Date.now()).run();
    if (created.meta.changes !== 1) throw new UserError('That name is taken. Try another, or log in.');
    return json({ ok: true, name: username }, 200, { 'Set-Cookie': await startSession(id) });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    if (e instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
    return failure(e, 'Could not create your account. Please try again.');
  }
}
