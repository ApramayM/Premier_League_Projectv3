import type { Account, Market } from '@/lib/market';
import type { HistoryPoint } from '@/lib/history';
import type { Week } from '@/lib/fixtures';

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

export const cents = (price: number, unit: number) => `${Math.round((price / unit) * 100)}¢`;

export function kickoffDay(iso: string | null) {
  if (!iso) return 'Date to be confirmed';
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function kickoffTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'TBC';
}
