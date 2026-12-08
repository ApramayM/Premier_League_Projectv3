import { headers } from 'next/headers';
import { createRemoteJWKSet } from 'jose';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { verifyGoogleToken } from './google-token';
import { db } from './store';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export const SESSION = '__Host-touchline_session';
export const CHALLENGE = '__Host-touchline_challenge';
export const SESSION_DAYS = 60;
export type Player = { userId: string; displayName: string };

export const randomToken = () => randomBytes(32).toString('hex');

export async function digest(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function cookieValue(raw: string | null, name: string) {
  return raw?.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='))?.slice(name.length + 1) ?? '';
}

export function authCookie(name: string, value: string, seconds: number) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}

/** Host the request was addressed to, as seen by the browser. */
function requestOrigin(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** CSRF guard: state-changing requests must come from this site. APP_ORIGIN is optional. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const allowed = process.env.APP_ORIGIN?.replace(/\/$/, '');
  return allowed ? origin === allowed : origin === requestOrigin(req);
}

export async function getPlayer(): Promise<Player | null> {
  const h = await headers();
  const token = cookieValue(h.get('cookie'), SESSION);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return db()
    .prepare('SELECT p.id AS "userId", p.display_name AS "displayName" FROM player_sessions s JOIN players p ON p.id=s.player_id WHERE s.token_hash=? AND s.expires_at>?')
    .bind(await digest(token), Date.now())
    .first<Player>();
}

/** Creates a session row and returns the Set-Cookie header value. */
export async function startSession(playerId: string) {
  const token = randomToken();
  await db().prepare('INSERT INTO player_sessions (token_hash,player_id,expires_at) VALUES (?,?,?)')
    .bind(await digest(token), playerId, Date.now() + SESSION_DAYS * 86400000).run();
  return authCookie(SESSION, token, SESSION_DAYS * 86400);
}

// ---- Name + password accounts ----------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, saltHex, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), 32, SCRYPT);
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}

/** 3-20 characters: letters, numbers, spaces, dots, dashes and underscores. */
export function cleanUsername(raw: unknown) {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,18}[\p{L}\p{N}]$/u.test(name) ? name : null;
}

export function validPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 8 && raw.length <= 200;
}

// ---- Optional Google sign-in ------------------------------------------------------------

/**
 * The configured OAuth client ID, tidied: production had the domain suffix pasted twice
 * ("….apps.googleusercontent.com.apps.googleusercontent.com"), which Google rejects.
 */
export function googleClientId(raw = process.env.GOOGLE_CLIENT_ID) {
  const id = raw?.trim().replace(/(\.apps\.googleusercontent\.com)+$/i, '.apps.googleusercontent.com');
  return id || null;
}

export const googleEnabled = () => !!googleClientId();

export async function verifyCredential(token: string, nonce: string) {
  const clientId = googleClientId();
  if (!clientId) throw new Error('Google sign-in is not configured.');
  return verifyGoogleToken(token, googleKeys, clientId, nonce);
}
