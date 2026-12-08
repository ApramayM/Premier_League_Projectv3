import { StorageNotConfigured } from './database';

export const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...extra } });

/** Turns unexpected failures into a short message without leaking internals. */
export function failure(e: unknown, fallback: string) {
  if (e instanceof StorageNotConfigured) return json({ error: e.message, code: 'storage' }, 503);
  console.error(fallback, e instanceof Error ? e.message : e);
  return json({ error: fallback }, 503);
}

/** Small JSON body with a size cap; throws on anything else. */
export async function readJson(req: Request, limit = 4000): Promise<Record<string, unknown>> {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new UserError('JSON required.');
  const raw = await req.text();
  if (raw.length > limit) throw new UserError('Request too large.');
  const body = JSON.parse(raw);
  if (!body || typeof body !== 'object') throw new UserError('Invalid request.');
  return body;
}

/** An error whose message is safe and useful to show the player. */
export class UserError extends Error {}
