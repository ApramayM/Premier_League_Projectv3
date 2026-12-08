'use client';
import { UNIT, isTradable, label, outcomes, type Account, type Market, type Outcome } from '@/lib/market';
import { cents, kickoffTime } from './types';

function Crest({ short, name }: { short?: string; name: string }) {
  const code = (short || name.slice(0, 3)).toUpperCase();
  // A stable hue per club, so badges are recognisable without using club marks.
  const hue = [...code].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return <span className="crest" style={{ background: `hsl(${hue} 45% 92%)`, color: `hsl(${hue} 55% 28%)` }} aria-hidden="true">{code}</span>;
}

export default function MatchCard({ market: m, account, onPick }: { market: Market; account: Account; onPick: (o: Outcome, side?: 'buy' | 'sell') => void }) {
  const tradable = isTradable(m);
  const held = account.positions.filter((p) => p.marketId === m.id);
  const finished = !!m.result;
  const live = !finished && (m.started || (!!m.kickoff && Date.parse(m.kickoff) <= Date.now()));
  const hasScore = Number.isInteger(m.homeScore) && Number.isInteger(m.awayScore);

  return (
    <article className={`match ${finished ? 'finished' : ''}`}>
      <div className="match-head">
        <div className="teams">
          <div className="team"><Crest short={m.homeShort} name={m.home} /><span>{m.home}</span>{hasScore && <b className="score">{m.homeScore}</b>}</div>
          <div className="team"><Crest short={m.awayShort} name={m.away} /><span>{m.away}</span>{hasScore && <b className="score">{m.awayScore}</b>}</div>
        </div>
        <div className="status">
          {finished ? <span className="pill done">Full time</span>
            : live ? <span className="pill live">Live</span>
            : <span className="time">{kickoffTime(m.kickoff)}</span>}
        </div>
      </div>

      <div className="prices" role="group" aria-label={`${m.home} v ${m.away} prices`}>
        {outcomes.map((o, i) => {
          const price = m.prices[i];
          const mine = held.find((p) => p.outcome === o);
          const won = finished && m.result === o;
          const text = o === 'home' ? m.homeShort || m.home : o === 'away' ? m.awayShort || m.away : 'Draw';
          return (
            <button key={o} className={`price ${mine ? 'held' : ''} ${won ? 'won' : ''}`} disabled={!tradable}
              onClick={() => onPick(o)}
              aria-label={`${label(m, o)}${price ? `, ${cents(price, UNIT)} per share` : ''}${mine ? `, you hold ${mine.shares} shares` : ''}`}>
              <span className="price-label">{text}</span>
              <span className="price-value">{won ? '✓ Won' : price ? cents(price, UNIT) : '—'}</span>
              {mine && <span className="price-held">{mine.shares} held</span>}
            </button>
          );
        })}
      </div>
    </article>
  );
}
