'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut, RefreshCw } from 'lucide-react';
import { STARTING_CASH, credit, freshAccount, openBets, portfolioValue, type Market, type Outcome } from '@/lib/market';
import { api, kickoffDay, type OddsFormat, type Snapshot } from './types';
import MatchCard from './match-card';
import BetSlip from './bet-slip';
import dynamic from 'next/dynamic';
import Leaderboard from './leaderboard';
import HowItWorks from './how-it-works';
import Brand from './brand';

type Tab = 'matches' | 'bets' | 'table';
// Recharts is ~100 KB; keep it off the first load and fetch it when "My bets" opens.
const MyBets = dynamic(() => import('./my-bets'), { loading: () => <div className="skeleton-list"><div className="skeleton" /><div className="skeleton" /></div> });
type Appearance = 'auto' | 'light' | 'dark';
const APPEARANCES: { id: Appearance; text: string }[] = [{ id: 'auto', text: 'Auto' }, { id: 'light', text: 'Light' }, { id: 'dark', text: 'Dark' }];
const FORMATS: { id: OddsFormat; text: string }[] = [{ id: 'decimal', text: '2.50' }, { id: 'fractional', text: '6/4' }, { id: 'american', text: '+150' }];
const EMPTY: Snapshot = {
  signedIn: false, playerName: null, googleEnabled: false, account: freshAccount(), history: [],
  settlementStatus: { completedAt: null, healthy: false }, markets: [], weeks: [], selectedWeek: 0, notice: '', fetchedAt: 0, fixturesConnected: false,
};

// signedInHint comes from the server (session cookie present), so the first paint already has the
// right layout: no hero popping in above the fixtures once data arrives.
export default function Game({ signedInHint = false }: { signedInHint?: boolean }) {
  const [data, setData] = useState<Snapshot>(() => ({ ...EMPTY, signedIn: signedInHint }));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState<Tab>('matches');
  const [week, setWeek] = useState<number | null>(null);
  const [ticket, setTicket] = useState<{ marketId: string; outcome: Outcome } | null>(null);
  const [format, setFormat] = useState<OddsFormat>('decimal');
  useEffect(() => {
    const saved = localStorage.getItem('odds-format');
    if (saved === 'decimal' || saved === 'fractional' || saved === 'american') setFormat(saved);
  }, []);
  const [appearance, setAppearance] = useState<Appearance>('auto');
  useEffect(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') setAppearance(saved);
  }, []);
  const chooseAppearance = (a: Appearance) => {
    setAppearance(a);
    (window as unknown as { __fobetTheme?: (p: Appearance) => void }).__fobetTheme?.(a);
  };
  const chooseFormat = (f: OddsFormat) => { setFormat(f); localStorage.setItem('odds-format', f); };
  const pending = useRef(false);

  const load = useCallback(async (quiet = false) => {
    if (pending.current) return;
    pending.current = true;
    if (!quiet) setLoading(true);
    try {
      setData(await api<Snapshot>('/api/market'));
      setError(null);
    } catch (e) {
      const err = e as Error & { code?: string };
      setError({ message: err.message, code: err.code });
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 120_000);
    const onFocus = () => { if (document.visibilityState === 'visible') void load(true); };
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); };
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const selectedWeek = week ?? data.selectedWeek;
  const weekIndex = data.weeks.findIndex((w) => w.id === selectedWeek);
  const weekName = data.weeks[weekIndex]?.name ?? 'This week';
  const weekMarkets = useMemo(
    () => data.markets.filter((m) => !m.archived && m.week === selectedWeek).sort((a, b) => Date.parse(a.kickoff ?? '9999') - Date.parse(b.kickoff ?? '9999')),
    [data.markets, selectedWeek],
  );
  const days = useMemo(() => {
    const groups = new Map<string, Market[]>();
    for (const m of weekMarkets) {
      const key = kickoffDay(m.kickoff);
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    return [...groups.entries()];
  }, [weekMarkets]);

  const value = portfolioValue(data.account);
  const openCount = openBets(data.account).length;
  const pnl = value - STARTING_CASH;
  const market = ticket ? data.markets.find((m) => m.id === ticket.marketId) : undefined;

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.reload();
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav className="tabs" aria-label="Sections">
            {(['matches', 'bets', 'table'] as Tab[]).map((t) => (
              <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}>
                {t === 'matches' ? 'Matches' : t === 'bets' ? 'My bets' : 'Table'}
                {t === 'bets' && openCount > 0 && <span className="count">{openCount}</span>}
              </button>
            ))}
          </nav>
          <div className="account">
            {data.signedIn ? (
              <>
                <button className="bank" onClick={() => setTab('bets')} title="Your bets">
                  <span className="bank-name">{data.playerName ?? '\u00a0'}</span>
                  <span className="bank-value">{data.fetchedAt ? credit(value) : '$—'}</span>
                </button>
                <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
              </>
            ) : (
              <a className="button small" href="/login">Play free</a>
            )}
          </div>
        </div>
      </header>

      <main className="page">
        {!data.signedIn && !error && (
          <section className="hero">
            <div>
              <p className="eyebrow">Premier League · virtual money</p>
              <h1>Back your football brain.</h1>
              <p className="lede">
                Start with <b>$1,000</b> of play money. Back a home win, draw or away win at fixed odds —
                the odds you take are the odds you get paid at. Beat the bookie and climb the table against your friends.
              </p>
              <div className="hero-actions">
                <a className="button" href="/login">Start playing — it’s free</a>
                <HowItWorks />
              </div>
            </div>
          </section>
        )}

        {error && (
          <div className={error.code === 'storage' ? 'banner warn' : 'banner error'} role="alert">
            <b>{error.code === 'storage' ? 'Almost ready' : 'Couldn’t load'}</b>
            <span>{error.code === 'storage' ? 'This deployment has no database connected yet. The site owner needs to add Postgres (see DEPLOYMENT.md).' : error.message}</span>
            {error.code !== 'storage' && <button className="link" onClick={() => void load()}>Try again</button>}
          </div>
        )}

        {tab === 'matches' && (
          <section aria-label="Matches">
            <div className="week-bar">
              <button className="icon-button" disabled={weekIndex <= 0} onClick={() => setWeek(data.weeks[weekIndex - 1].id)} aria-label="Previous gameweek"><ChevronLeft size={18} /></button>
              <div className="week-title">
                <h2>{weekName}</h2>
                <span>{data.signedIn ? <>Cash <b>{credit(data.account.cash)}</b> · Profit <b className={pnl > 0 ? 'up' : pnl < 0 ? 'down' : ''}>{pnl > 0 ? '+' : ''}{credit(pnl)}</b></> : 'Tap the odds to place a bet'}</span>
              </div>
              <button className="icon-button" disabled={weekIndex < 0 || weekIndex >= data.weeks.length - 1} onClick={() => setWeek(data.weeks[weekIndex + 1].id)} aria-label="Next gameweek"><ChevronRight size={18} /></button>
            </div>

            {loading && !data.fetchedAt ? (
              <div className="skeleton-list">{Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton" />)}</div>
            ) : !weekMarkets.length ? (
              <div className="empty"><h3>No matches here</h3><p>{data.fixturesConnected ? 'Try the next gameweek.' : data.notice || 'Fixtures will appear when the schedule loads.'}</p></div>
            ) : (
              days.map(([day, list]) => (
                <div key={day} className="day">
                  <h3 className="day-title">{day}</h3>
                  <div className="match-list">
                    {list.map((m) => (
                      <MatchCard key={m.id} market={m} account={data.account}
                        format={format} onPick={(outcome) => setTicket({ marketId: m.id, outcome })} />
                    ))}
                  </div>
                </div>
              ))
            )}

            <footer className="source">
              <span>{data.notice}</span>
              <div className="odds-format" role="group" aria-label="Odds format"><span>Odds</span>
                <div className="segmented small">{FORMATS.map((f) => <button key={f.id} className={format === f.id ? 'on' : ''} onClick={() => chooseFormat(f.id)} aria-pressed={format === f.id}>{f.text}</button>)}</div>
              </div>
              <button className="link" disabled={loading} onClick={() => void load()}><RefreshCw size={13} /> Refresh</button>
            </footer>
          </section>
        )}

        {tab === 'bets' && <MyBets data={data} format={format} onRenamed={() => { void load(true); setToast('Name updated.'); }} />}
        {tab === 'table' && <Leaderboard signedIn={data.signedIn} />}
      </main>

      <footer className="site-footer">
        <span>FoBet · faux bets on real football. Virtual money only — no deposits, no prizes, no real bets.</span>
        <span>Not affiliated with the Premier League. <HowItWorks variant="link" /></span>
        <div className="appearance" role="group" aria-label="Appearance"><span>Appearance</span>
          <div className="segmented small">{APPEARANCES.map((a) => <button key={a.id} className={appearance === a.id ? 'on' : ''} onClick={() => chooseAppearance(a.id)} aria-pressed={appearance === a.id}>{a.text}</button>)}</div>
        </div>
      </footer>

      {market && ticket && (
        <BetSlip
          key={`${ticket.marketId}-${ticket.outcome}`}
          market={market} outcome={ticket.outcome} data={data} format={format}
          onClose={() => setTicket(null)}
          onDone={(next, message) => { setData(next); setTicket(null); setToast(message); }}
          onStale={() => void load(true)}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
