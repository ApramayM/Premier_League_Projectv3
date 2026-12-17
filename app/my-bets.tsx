'use client';
import { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STARTING_CASH, UNIT, credit, openBets, portfolioValue, type Bet } from '@/lib/market';
import { api, formatOdds, kickoffDay, kickoffTime, type OddsFormat, type Snapshot } from './types';

export default function MyBets({ data, format, onRenamed }: { data: Snapshot; format: OddsFormat; onRenamed: () => void }) {
  const [days, setDays] = useState(30);
  if (!data.signedIn) {
    return (
      <section className="panel center">
        <h2>Your bets live here</h2>
        <p className="muted">Create a free account to get $1,000 of virtual money and track every bet.</p>
        <a className="button" href="/login">Create account</a>
      </section>
    );
  }

  const open = openBets(data.account);
  const settled = data.account.bets.filter((b) => b.status !== 'open');
  const balance = portfolioValue(data.account);
  const pnl = balance - STARTING_CASH;
  const inPlay = open.reduce((s, b) => s + b.stake, 0);
  const potential = open.reduce((s, b) => s + b.payout, 0);
  const won = settled.filter((b) => b.status === 'won').length;
  const latest = data.history.at(-1)?.at ?? 0;
  const points = data.history.filter((p) => p.at >= latest - days * 86400000).map((p) => ({ at: p.at, value: p.value / UNIT }));

  return (
    <section className="stack">
      <div className="stats">
        <div className="stat hero-stat"><span>Balance</span><b>{credit(balance)}</b><small className="muted">cash + stakes in play</small></div>
        <div className="stat"><span>Cash to bet</span><b>{credit(data.account.cash)}</b></div>
        <div className="stat"><span>In play</span><b>{credit(inPlay)}</b>{open.length > 0 && <small className="muted">could return {credit(potential)}</small>}</div>
        <div className="stat"><span>Profit</span>
          <b className={pnl > 0 ? 'up' : pnl < 0 ? 'down' : ''}>{pnl > 0 ? '+' : ''}{credit(pnl)} <small>({((pnl / STARTING_CASH) * 100).toFixed(1)}%)</small></b>
          {settled.length > 0 && <small className="muted">{won} of {settled.length} bets won</small>}
        </div>
      </div>

      <div className="panel">
        <h2>Open bets</h2>
        {!open.length ? <p className="muted">No open bets. Head to Matches and tap the odds.</p> : (
          <ul className="bets">{open.map((b) => <BetRow key={b.id} bet={b} data={data} format={format} />)}</ul>
        )}
      </div>

      {settled.length > 0 && (
        <div className="panel">
          <h2>Settled</h2>
          <ul className="bets">{settled.slice(0, 50).map((b) => <BetRow key={b.id} bet={b} data={data} format={format} />)}</ul>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h2>Balance over time</h2>
          <div className="segmented small">{[7, 30, 90].map((d) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d}D</button>)}</div>
        </div>
        {points.length < 2 ? (
          <p className="muted">Your chart starts today. A point is added each hour you play.</p>
        ) : (
          <div className="chart">
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity={0.25} /><stop offset="100%" stopColor="var(--green)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="at" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis width={56} tickFormatter={(v) => `$${Math.round(v)}`} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                <Tooltip formatter={(v) => [credit(Number(v) * UNIT), 'Balance']} labelFormatter={(t) => new Date(Number(t)).toLocaleString()} />
                <Area dataKey="value" stroke="var(--green)" strokeWidth={2} fill="url(#fill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <TableName current={data.playerName ?? ''} onRenamed={onRenamed} />
    </section>
  );
}

function BetRow({ bet: b, data, format }: { bet: Bet; data: Snapshot; format: OddsFormat }) {
  const m = data.markets.find((x) => x.id === b.marketId);
  const fixture = m ? `${m.home} v ${m.away}` : b.label.split(' · ')[0];
  const team = b.outcome === 'home' ? m?.home : b.outcome === 'away' ? m?.away : undefined;
  const pick = b.outcome === 'draw' ? 'Draw' : `${team ?? b.label.split(' · ').pop()} to win`;
  const score = m && Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore) ? ` · ${m.homeScore}–${m.awayScore}` : '';
  const when = m?.kickoff && b.status === 'open' ? ` · ${kickoffDay(m.kickoff)}, ${kickoffTime(m.kickoff)}` : '';
  return (
    <li className={`bet ${b.status}`}>
      <div className="bet-main">
        <b>{pick} <span className="odds-chip">{formatOdds(b.odds, format)}</span></b>
        <span className="muted">{fixture}{score}{when}</span>
        <span className="muted">Stake {credit(b.stake)} · {b.status === 'won' ? 'returned' : b.status === 'lost' ? 'would have returned' : 'returns'} {credit(b.payout)}</span>
      </div>
      <div className="bet-side">
        {b.status === 'open' ? <span className="tag open">Open</span> : b.status === 'won' ? <span className="tag won">Won</span> : <span className="tag lost">Lost</span>}
        <b className={b.status === 'won' ? 'up' : b.status === 'lost' ? 'down' : ''}>
          {b.status === 'won' ? `+${credit(b.payout - b.stake)}` : b.status === 'lost' ? `−${credit(b.stake)}` : credit(b.payout)}
        </b>
      </div>
    </li>
  );
}

function TableName({ current, onRenamed }: { current: string; onRenamed: () => void }) {
  const placeholder = /^Player [0-9a-f]{6}$/i.test(current);
  const [editing, setEditing] = useState(placeholder);
  const [name, setName] = useState(placeholder ? '' : current);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/api/account', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setEditing(false);
      onRenamed();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h2>Name on the table</h2>
          <p className="muted">{placeholder ? 'You’re showing as a placeholder name. Pick one your friends will recognise.' : <>Showing as <b>{current}</b>.</>}</p>
        </div>
        {!editing && <button className="link" onClick={() => setEditing(true)}>Change</button>}
      </div>
      {editing && (
        <form className="rename" onSubmit={save}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gaffer99" maxLength={20} aria-label="Name on the table" />
          <button className="button" disabled={busy || name.trim().length < 3}>{busy ? 'Saving…' : 'Save'}</button>
        </form>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
