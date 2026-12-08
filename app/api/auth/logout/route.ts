import { db } from '@/lib/store';
import { SESSION, authCookie, cookieValue, digest, sameOrigin } from '@/lib/player-auth';
import { json } from '@/lib/http';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const token = cookieValue(req.headers.get('cookie'), SESSION);
  if (token) await db().prepare('DELETE FROM player_sessions WHERE token_hash=?').bind(await digest(token)).run().catch(() => undefined);
  return json({ ok: true }, 200, { 'Set-Cookie': authCookie(SESSION, '', 0) });
}
