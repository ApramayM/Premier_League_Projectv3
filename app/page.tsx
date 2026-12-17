import { cookies } from 'next/headers';
import Game from './game';

// Same name as SESSION in lib/player-auth.ts (not imported, to keep the database module out of this page).
const SESSION = '__Host-touchline_session';

// Only checks that a session cookie exists (a layout hint, not authentication: the API still verifies it).
export default async function Home() {
  const jar = await cookies();
  return <Game signedInHint={jar.has(SESSION)} />;
}
