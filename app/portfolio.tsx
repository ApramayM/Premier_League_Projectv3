'use client';
import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STARTING_CASH, UNIT, credit, isTradable, label, outcomes, portfolioValue, type Outcome } from '@/lib/market';
import { cents, kickoffDay, kickoffTime, type Snapshot } from './types';

export default function Portfolio({ data, onPick }: { data: Snapshot; onPick: (marketId: string, o: Outcome, side: 'buy' | 'sell') => void }) {
  const [days, setDays] = useState(30);
  if (!data.signedIn) {
    return (
      <section className="panel center">
        <h2>Your picks live here</h2>
        <p className="muted">Create a free account to get $1,000 of virtual money and track every pick.</p>
        <a className="button" href="/login">Create account</a>
      </section>
    );
  }

  const value = portfolioValue(data.account, data.markets);
  const pnl = value - STARTING_CASH;
  const invested = value - data.account.cash;
  const latest = data.history.at(-1)?.at ?? Date.now();
  const points = data.history.filter((p) => p.at >= latest - days * 86400000).map((p) => ({ at: p.at, value: p.value / UNIT }));

  return (
    <section className="stack">
      <div className="stats">
        <div className="stat hero-stat"><span>Portfolio value</span><b>{credit(value)}</b></div>
        <div className="stat"><span>Cash</span><b>{credit(data.account.cash)}</b></div>
        <div className="stat"><span>In play</span><b>{credit(invested)}</b></div>
        <div className="stat"><span>Return</span><b className={pnl > 0 ? 'up' : pnl < 0 ? 'down' : ''}>{pnl > 0 ? '+' : ''}{credit(pnl)} <small>({((pnl / STARTING_CASH) * 100).toFixed(1)}%)</small></b></div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Value over time</h2>
          <div className="segmented small">{[7, 30, 90].map((d) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d}D</button>)}</div>
        </div>
        {points.length < 2 ? (
          <p className="muted">Your chart starts today. Each hour you play adds a point.</p>
        ) : (
          <div className="chart">
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#1f7a55" stopOpacity={0.25} /><stop offset="100%" stopColor="#1f7a55" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#e6ebe8" />
                <XAxis dataKey="at" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} tick={{ fontSize: 11, fill: '#6b7a74' }} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis width={56} tickFormatter={(v) => `$${Math.round(v)}`} tick={{ fontSize: 11, fill: '#6b7a74' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                <Tooltip formatter={(v) => [credit(Number(v) * UNIT), 'Value']} labelFormatter={(t) => new Date(Number(t)).toLocaleString()} />
                <Area dataKey="value" stroke="#1f7a55" strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Open picks</h2>
        {!data.account.positions.length ? (
          <p className="muted">No open picks. Head to Matches and tap a price.</p>
        ) : (
          <ul className="positions">
            {data.account.positions.map((p) => {
              const m = data.markets.find((x) => x.id === p.marketId);
              const price = m?.prices[outcomes.indexOf(p.outcome)];
              const worth = m?.result ? (m.result === p.outcome ? p.shares * UNIT : 0) : Number.isFinite(price) ? p.shares * (price as number) : p.cost;
              const change = worth - p.cost;
              return (
                <li key={`${p.marketId}-${p.outcome}`}>
                  <div className="pos-main">
                    <b>{m ? (p.outcome === 'draw' ? 'Draw' : `${label(m, p.outcome)} win`) : 'Match'}</b>
                    <span className="muted">{m ? `${m.home} v ${m.away} · ${kickoffDay(m.kickoff)}, ${kickoffTime(m.kickoff)}` : ''}</span>
                    <span className="muted">{p.shares} shares · cost {credit(p.cost)}{price ? ` · now ${cents(price, UNIT)}` : ''} · pays {credit(p.shares * UNIT)}</span>
                  </div>
                  <div className="pos-side">
                    <b>{credit(worth)}</b>
                    <small className={change > 0 ? 'up' : change < 0 ? 'down' : ''}>{change >= 0 ? '+' : ''}{credit(change)}</small>
                    {m && isTradable(m) && <button className="link" onClick={() => onPick(m.id, p.outcome, 'sell')}>Sell</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="panel">
        <h2>Activity</h2>
        {!data.account.trades.length ? <p className="muted">Your trades and payouts will show up here.</p> : (
          <ul className="activity">
            {data.account.trades.slice(0, 50).map((t) => (
              <li key={t.id}>
                <span className={`tag ${t.kind === 'settle' && !t.amount ? 'lost' : t.kind}`}>{t.kind === 'settle' ? (t.amount ? 'Won' : 'Lost') : t.kind === 'buy' ? 'Bought' : 'Sold'}</span>
                <div><b>{t.label}</b><small>{t.kind === 'settle' ? (t.amount ? `${t.shares} winning shares × $1` : 'Your pick didn’t come in') : `${t.shares} shares`} · {new Date(t.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
                <strong className={t.kind === 'buy' || !t.amount ? 'muted' : 'up'}>{t.kind === 'buy' ? '−' : t.amount ? '+' : ''}{credit(t.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
