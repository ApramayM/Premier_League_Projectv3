import type { Account, Market } from '@/lib/market';
import type { HistoryPoint } from '@/lib/history';
import type { Week } from '@/lib/fixtures';
import { LADDER } from '@/lib/model';

export type Snapshot = {
  signedIn: boolean;
  playerName: string | null;
  googleEnabled: boolean;
  account: Account;
  history: HistoryPoint[];
  settlementStatus: { completedAt: string | null; healthy: boolean };
  markets: Market[];
  weeks: Week[];
  selectedWeek: number;
  notice: string;
  fetchedAt: number;
  fixturesConnected: boolean;
};

export type ApiError = { error?: string; code?: string };

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers });
  const data = (await r.json().catch(() => ({}))) as T & ApiError;
  if (!r.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.') as Error & { code?: string; status?: number };
    error.code = data.code;
    error.status = r.status;
    throw error;
  }
  return data;
}

export const percent = (price: number, unit: number) => `${Math.round((price / unit) * 100)}%`;

export function kickoffDay(iso: string | null) {
  if (!iso) return 'Date to be confirmed';
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function kickoffTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'TBC';
}

export type OddsFormat = 'decimal' | 'fractional' | 'american';

/** Bookmaker fraction for decimal odds: the ladder price if it matches, else the closest n/d with d ≤ 20. */
function fraction(decimal: number) {
  const ladder = LADDER.find(([n, d]) => Math.abs(1 + n / d - decimal) < 0.006);
  if (ladder) return `${ladder[0]}/${ladder[1]}`;
  const x = decimal - 1;
  let best = { n: Math.round(x), d: 1, err: Math.abs(x - Math.round(x)) };
  for (let d = 2; d <= 20; d++) {
    const n = Math.round(x * d), err = Math.abs(x - n / d);
    if (err < best.err - 1e-9) best = { n, d, err };
  }
  return best.n === 0 ? '1/100' : `${best.n}/${best.d}`;
}

export function formatOdds(decimal: number, format: OddsFormat) {
  if (!Number.isFinite(decimal) || decimal <= 1) return '—';
  if (format === 'fractional') return Math.abs(decimal - 2) < 0.006 ? 'Evens' : fraction(decimal);
  if (format === 'american') return decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `−${Math.round(100 / (decimal - 1))}`;
  return decimal.toFixed(2);
}
