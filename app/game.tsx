'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut, RefreshCw } from 'lucide-react';
import { STARTING_CASH, credit, freshAccount, portfolioValue, type Market, type Outcome } from '@/lib/market';
import { api, kickoffDay, type Snapshot } from './types';
import MatchCard from './match-card';
import TradeSheet from './trade-sheet';
import Portfolio from './portfolio';
import Leaderboard from './leaderboard';
import HowItWorks from './how-it-works';
import Brand from './brand';

type Tab = 'matches' | 'portfolio' | 'table';
const EMPTY: Snapshot = {
  signedIn: false, playerName: null, googleEnabled: false, account: freshAccount(), history: [],
  settlementStatus: { completedAt: null, healthy: false }, markets: [], weeks: [], selectedWeek: 0, notice: '', fetchedAt: 0, fixturesConnected: false,
};

export default function Game() {
  const [data, setData] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState<Tab>('matches');
  const [week, setWeek] = useState<number | null>(null);
  const [ticket, setTicket] = useState<{ marketId: string; outcome: Outcome; side: 'buy' | 'sell' } | null>(null);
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

  const value = portfolioValue(data.account, data.markets);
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
            {(['matches', 'portfolio', 'table'] as Tab[]).map((t) => (
              <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}>
                {t === 'matches' ? 'Matches' : t === 'portfolio' ? 'My picks' : 'Table'}
                {t === 'portfolio' && data.account.positions.length > 0 && <span className="count">{data.account.positions.length}</span>}
              </button>
            ))}
          </nav>
          <div className="account">
            {data.signedIn ? (
              <>
                <button className="bank" onClick={() => setTab('portfolio')} title="Your portfolio">
                  <span className="bank-name">{data.playerName}</span>
                  <span className="bank-value">{credit(value)}</span>
                </button>
                <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
              </>
            ) : (
              <a className="button small" href="/login">{loading ? '…' : 'Play free'}</a>
            )}
          </div>
        </div>
      </header>

      <main className="page">
        {!data.signedIn && !loading && !error && (
          <section className="hero">
            <div>
              <p className="eyebrow">Premier League · virtual money</p>
              <h1>Back your football brain.</h1>
              <p className="lede">
                Start with <b>$1,000</b> of play money. Buy shares in a win, draw or loss — each pays <b>$1</b> if you’re right.
                Prices come from the form book; beat them and climb the table against your friends.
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
                <span>{data.signedIn ? <>Cash <b>{credit(data.account.cash)}</b> · Return <b className={pnl > 0 ? 'up' : pnl < 0 ? 'down' : ''}>{pnl > 0 ? '+' : ''}{credit(pnl)}</b></> : 'Tap a price to make a pick'}</span>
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
                        onPick={(outcome, side = 'buy') => setTicket({ marketId: m.id, outcome, side })} />
                    ))}
                  </div>
                </div>
              ))
            )}

            <footer className="source">
              <span>{data.notice}</span>
              <button className="link" disabled={loading} onClick={() => void load()}><RefreshCw size={13} /> Refresh</button>
            </footer>
          </section>
        )}

        {tab === 'portfolio' && <Portfolio data={data} onPick={(marketId, outcome, side) => setTicket({ marketId, outcome, side })} />}
        {tab === 'table' && <Leaderboard signedIn={data.signedIn} />}
      </main>

      <footer className="site-footer">
        <span>Touchline · a free fan game. Virtual money only — no deposits, no prizes, no real bets.</span>
        <span>Not affiliated with the Premier League. <HowItWorks variant="link" /></span>
      </footer>

      {market && ticket && (
        <TradeSheet
          key={`${ticket.marketId}-${ticket.outcome}-${ticket.side}`}
          market={market} outcome={ticket.outcome} initialSide={ticket.side} data={data}
          onClose={() => setTicket(null)}
          onDone={(next, message) => { setData(next); setTicket(null); setToast(message); }}
          onStale={() => void load(true)}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
