'use client';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CENT, MIN_STAKE, UNIT, credit, isTradable, label, matchAllowance, openBets, outcomes, type Market, type Outcome } from '@/lib/market';
import { api, formatOdds, kickoffDay, kickoffTime, percent, type OddsFormat, type Snapshot } from './types';

type Props = {
  market: Market; outcome: Outcome; data: Snapshot; format: OddsFormat;
  onClose: () => void; onDone: (next: Snapshot, message: string) => void; onStale: () => void;
};

/** Bet slip: choose an outcome, enter a stake, see the return, place the bet at locked odds. */
export default function BetSlip({ market: m, outcome: initialOutcome, data, format, onClose, onDone, onStale }: Props) {
  const [outcome, setOutcome] = useState(initialOutcome);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const odds = m.odds[outcomes.indexOf(outcome)] ?? 0;
  const pick = outcome === 'draw' ? 'Draw' : `${label(m, outcome)} to win`;
  const allowance = matchAllowance(data.account, m.id, data.markets);
  const tradable = isTradable(m);
  const already = openBets(data.account).filter((b) => b.marketId === m.id);

  const n = Number(amount);
  const stakeCents = Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  const stake = stakeCents * CENT;
  const payout = Math.round(stake * odds); // same rounding as the server
  const valid = tradable && stake >= MIN_STAKE && stake <= allowance.remaining;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    input.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<Snapshot>('/api/market', {
        method: 'POST',
        body: JSON.stringify({ action: 'bet', marketId: m.id, outcome, stakeCents, odds, revision: data.account.revision }),
      });
      onDone(next, `Bet placed — ${credit(stake)} on ${pick} at ${formatOdds(odds, format)}. Returns ${credit(payout)} if it wins.`);
    } catch (err) {
      const e2 = err as Error & { status?: number };
      setError(e2.message);
      if (e2.status === 409 || /odds/i.test(e2.message)) onStale();
    } finally {
      setBusy(false);
    }
  }

  const presets = [5, 10, 25, 50].filter((v) => v * UNIT <= allowance.remaining).map((v) => ({ text: `$${v}`, value: String(v) }))
    .concat(allowance.remaining >= MIN_STAKE ? [{ text: 'Max', value: (Math.floor(allowance.remaining / CENT) / 100).toFixed(2) }] : []);

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div className="sheet-head">
          <div>
            <p className="eyebrow">{kickoffDay(m.kickoff)} · {kickoffTime(m.kickoff)}</p>
            <h2 id="sheet-title">{m.home} <span className="v">v</span> {m.away}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="outcome-picker" role="radiogroup" aria-label="Pick">
          {outcomes.map((o, j) => (
            <button key={o} role="radio" aria-checked={o === outcome} className={o === outcome ? 'selected' : ''} onClick={() => { setOutcome(o); setError(''); }}>
              <span>{o === 'draw' ? 'Draw' : label(m, o)}</span>
              <b>{formatOdds(m.odds[j], format)}</b>
            </button>
          ))}
        </div>

        {!data.signedIn ? (
          <div className="sheet-cta">
            <p>Make a free account to start with <b>$1,000</b> of virtual money and place bets.</p>
            <a className="button wide" href="/login">Create account</a>
            <a className="link" href="/login?mode=login">I already have one</a>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label className="amount">
              <span>Stake</span>
              <div className="amount-input">
                <i>$</i>
                <input ref={input} inputMode="decimal" placeholder="0.00" value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} aria-describedby="sheet-summary" />
              </div>
            </label>
            {presets.length > 0 && (
              <div className="presets">{presets.map((p) => <button type="button" key={p.text} onClick={() => setAmount(p.value)}>{p.text}</button>)}</div>
            )}

            <div className="summary" id="sheet-summary">
              <div><span>{pick}</span><b>{formatOdds(odds, format)}{format !== 'decimal' && <small> ({odds.toFixed(2)})</small>}</b></div>
              <div><span>Stake</span><b>{credit(stake)}</b></div>
              <div className="payout"><span>Returns if it wins</span><b>{credit(payout)}{stake > 0 && <small> (+{credit(payout - stake)} profit)</small>}</b></div>
            </div>

            <p className="limit-note">
              Odds lock when you place the bet. Implied chance {m.prices[outcomes.indexOf(outcome)] ? percent(m.prices[outcomes.indexOf(outcome)], UNIT) : '—'}.
              {' '}Match limit {credit(allowance.limit)} (10% of your {credit(allowance.bankroll)} balance){already.length ? `; ${credit(allowance.committed)} already on this match` : ''}.
            </p>
            {!tradable && <p className="form-error">Betting on this match has closed.</p>}
            {tradable && stake > 0 && stake < MIN_STAKE && <p className="form-error">The minimum stake is {credit(MIN_STAKE)}.</p>}
            {tradable && stake > allowance.remaining && <p className="form-error">You can stake at most {credit(allowance.remaining)} more on this match.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}

            <button className="button wide" disabled={!valid || busy}>
              {busy ? 'Placing bet…' : stake ? `Place bet · ${credit(stake)}` : 'Enter a stake'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
