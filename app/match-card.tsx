'use client';
import { credit, isTradable, label, openBets, outcomes, type Account, type Market, type Outcome } from '@/lib/market';
import { formatOdds, kickoffTime, type OddsFormat } from './types';

function Crest({ short, name }: { short?: string; name: string }) {
  const code = (short || name.slice(0, 3)).toUpperCase();
  // A stable hue per club, so badges are recognisable without using club marks.
  const hue = [...code].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return <span className="crest" style={{ background: `hsl(${hue} 45% 92%)`, color: `hsl(${hue} 55% 28%)` }} aria-hidden="true">{code}</span>;
}

export default function MatchCard({ market: m, account, format, onPick }: { market: Market; account: Account; format: OddsFormat; onPick: (o: Outcome) => void }) {
  const tradable = isTradable(m);
  const mine = openBets(account).filter((b) => b.marketId === m.id);
  const settled = account.bets.filter((b) => b.marketId === m.id && b.status !== 'open');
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

      <div className="prices" role="group" aria-label={`${m.home} v ${m.away} odds`}>
        {outcomes.map((o, i) => {
          const odds = m.odds[i];
          const staked = [...mine, ...settled].filter((b) => b.outcome === o).reduce((s, b) => s + b.stake, 0);
          const won = finished && m.result === o;
          const text = o === 'home' ? m.homeShort || m.home : o === 'away' ? m.awayShort || m.away : 'Draw';
          return (
            // The visible text is the accessible name (so "tap ARS 1.80" works in voice control);
            // screen readers also hear the full outcome.
            <button key={o} className={`price ${staked ? 'held' : ''} ${won ? 'won' : ''}`} disabled={!tradable} onClick={() => onPick(o)}>
              <span className="price-label">{text}</span>
              <span className="price-value">{won ? '✓ Won' : odds ? formatOdds(odds, format) : '—'}</span>
              {staked > 0 && <span className="price-held">{credit(staked)} on</span>}
              <span className="sr-only">{o === 'draw' ? `, draw in ${m.home} v ${m.away}` : `, ${label(m, o)} to win`}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}
