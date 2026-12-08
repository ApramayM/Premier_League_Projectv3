import { db } from '@/lib/store';
import { CHALLENGE, authCookie, digest, googleClientId, googleEnabled, randomToken } from '@/lib/player-auth';
import { failure, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Issues a single-use nonce for Google sign-in, when Google is configured. */
export async function GET() {
  if (!googleEnabled()) return json({ configured: false });
  try {
    const nonce = randomToken();
    await db().prepare('INSERT INTO login_challenges (token_hash,expires_at) VALUES (?,?)').bind(await digest(nonce), Date.now() + 600000).run();
    return json({ configured: true, clientId: googleClientId(), nonce }, 200, { 'Set-Cookie': authCookie(CHALLENGE, nonce, 600) });
  } catch (e) {
    return failure(e, 'Google sign-in is temporarily unavailable.');
  }
}
