'use client';
import { useEffect, useState } from 'react';
import { credit } from '@/lib/market';
import { api } from './types';

type Entry = { rank: number; name: string; value: number; returnPercent: number; isYou: boolean };
type Rankings = { players: Entry[]; yourRank: Entry | null; total: number; updatedAt: number };

export default function Leaderboard({ signedIn }: { signedIn: boolean }) {
  const [data, setData] = useState<Rankings | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api<Rankings>('/api/leaderboard').then((d) => alive && setData(d)).catch((e: Error) => alive && setError(e.message));
    return () => { alive = false; };
  }, []);

  const youShown = data?.players.some((p) => p.isYou);
  return (
    <section className="panel">
      <div className="panel-head">
        <div><h2>The table</h2><p className="muted">Everyone starts on $1,000. Ranked by balance — cash plus stakes in play. Shows players who bet in the last 30 days.</p></div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!data && !error && <div className="skeleton-list">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton short" />)}</div>}
      {data && !data.players.length && <p className="muted">No one on the table yet — place the first bet and you’re top of the league.</p>}
      {data && data.players.length > 0 && (
        <table className="table">
          <thead><tr><th>#</th><th>Player</th><th className="num">Balance</th><th className="num">Return</th></tr></thead>
          <tbody>
            {data.players.map((p) => <Row key={p.rank + p.name} p={p} />)}
            {!youShown && data.yourRank && <><tr className="gap"><td colSpan={4}>⋯</td></tr><Row p={data.yourRank} /></>}
          </tbody>
        </table>
      )}
      {data && !signedIn && <p className="muted"><a className="link" href="/login">Join the table →</a></p>}
    </section>
  );
}

function Row({ p }: { p: Entry }) {
  return (
    <tr className={p.isYou ? 'you' : ''}>
      <td className="rank">{p.rank}</td>
      <td>{p.name}{p.isYou && <span className="you-tag">you</span>}</td>
      <td className="num">{credit(p.value)}</td>
      <td className={`num ${p.returnPercent > 0 ? 'up' : p.returnPercent < 0 ? 'down' : ''}`}>{p.returnPercent > 0 ? '+' : ''}{p.returnPercent.toFixed(1)}%</td>
    </tr>
  );
}
