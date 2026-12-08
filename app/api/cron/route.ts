import { timingSafeEqual } from 'node:crypto';
import { syncAllPortfolios } from '@/lib/sync';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Daily background job (vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET` when CRON_SECRET is set. */
export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  const supplied = req.headers.get('authorization');
  if (!expected || expected.length < 16 || !supplied) return new Response('Unauthorized', { status: 401 });
  const a = Buffer.from(supplied), b = Buffer.from('Bearer ' + expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response('Unauthorized', { status: 401 });
  try {
    return json(await syncAllPortfolios());
  } catch (e) {
    console.error('Scheduled settlement did not complete:', e instanceof Error ? e.message : e);
    return json({ error: 'Settlement check failed. It is safe to retry.' }, 500);
  }
}
