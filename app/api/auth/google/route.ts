import { db } from '@/lib/store';
import { CHALLENGE, authCookie, cookieValue, digest, sameOrigin, startSession, verifyCredential } from '@/lib/player-auth';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!sameOrigin(req) || !req.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Sign-in request rejected.' }, 403);
  try {
    const raw = await req.text();
    if (raw.length > 12000) throw new Error('Invalid request');
    const body = JSON.parse(raw);
    const nonce = cookieValue(req.headers.get('cookie'), CHALLENGE);
    if (!/^[a-f0-9]{64}$/.test(nonce) || typeof body.credential !== 'string') throw new Error('Invalid request');
    const sub = await verifyCredential(body.credential, nonce);
    // Consume the nonce exactly once.
    const consumed = await db().prepare('DELETE FROM login_challenges WHERE token_hash=? AND expires_at>? RETURNING token_hash').bind(await digest(nonce), Date.now()).first();
    if (!consumed) throw new Error('Expired or reused challenge');
    const id = crypto.randomUUID();
    await db().prepare('INSERT INTO players (id,google_sub,display_name,created_at,last_trade_at) VALUES (?,?,?,?,0) ON CONFLICT(google_sub) DO NOTHING')
      .bind(id, sub, 'Player ' + id.slice(0, 6), Date.now()).run();
    const player = await db().prepare('SELECT id FROM players WHERE google_sub=?').bind(sub).first<{ id: string }>();
    if (!player) throw new Error('Unavailable');
    const response = json({ ok: true });
    response.headers.append('Set-Cookie', await startSession(player.id));
    response.headers.append('Set-Cookie', authCookie(CHALLENGE, '', 0));
    return response;
  } catch {
    return json({ error: 'Google sign-in could not be completed. Please refresh and try again.' }, 401);
  }
}
