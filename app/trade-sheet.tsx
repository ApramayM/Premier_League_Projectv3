'use client';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { UNIT, credit, isTradable, label, matchAllowance, outcomes, type Market, type Outcome } from '@/lib/market';
import { api, cents, kickoffDay, kickoffTime, type Snapshot } from './types';

type Props = {
  market: Market; outcome: Outcome; initialSide: 'buy' | 'sell'; data: Snapshot;
  onClose: () => void; onDone: (next: Snapshot, message: string) => void; onStale: () => void;
};

export default function TradeSheet({ market: m, outcome: initialOutcome, initialSide, data, onClose, onDone, onStale }: Props) {
  const [outcome, setOutcome] = useState(initialOutcome);
  const [side, setSide] = useState(initialSide);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const i = outcomes.indexOf(outcome);
  const price = m.prices[i] ?? 0;
  const pick = label(m, outcome);
  const owned = data.account.positions.find((p) => p.marketId === m.id && p.outcome === outcome)?.shares ?? 0;
  const allowance = matchAllowance(data.account, m.id, data.markets);
  const maxBuyShares = price > 0 ? Math.floor(allowance.remaining / price) : 0;
  const tradable = isTradable(m);

  const n = Number(amount);
  // Whole cents -> integer micro-dollars, so share counts never suffer float rounding.
  const spend = Number.isFinite(n) && n > 0 ? Math.round(n * 100) * (UNIT / 100) : 0;
  const shares = side === 'buy' ? (price > 0 ? Math.floor(spend / price) : 0) : Number.isInteger(n) && n > 0 ? n : 0;
  const cost = shares * price;
  const valid = tradable && shares > 0 && (side === 'buy' ? shares <= maxBuyShares : shares <= owned);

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
        body: JSON.stringify({ action: 'trade', marketId: m.id, outcome, side, shares, price, revision: data.account.revision }),
      });
      onDone(next, side === 'buy' ? `Done — ${shares} × ${pick} for ${credit(cost)}.` : `Sold ${shares} × ${pick} for ${credit(cost)}.`);
    } catch (err) {
      const e2 = err as Error & { status?: number };
      setError(e2.message);
      if (e2.status === 409 || /price/i.test(e2.message)) onStale();
    } finally {
      setBusy(false);
    }
  }

  const presets = side === 'buy'
    ? [10, 25, 50].filter((v) => v * UNIT <= allowance.remaining).map((v) => ({ text: `$${v}`, value: String(v) }))
        .concat(maxBuyShares > 0 ? [{ text: 'Max', value: (Math.ceil((maxBuyShares * price) / (UNIT / 100)) / 100).toFixed(2) }] : [])
    : owned > 0 ? [{ text: 'Half', value: String(Math.max(1, Math.floor(owned / 2))) }, { text: 'All', value: String(owned) }] : [];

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

        <div className="outcome-picker" role="radiogroup" aria-label="Outcome">
          {outcomes.map((o, j) => (
            <button key={o} role="radio" aria-checked={o === outcome} className={o === outcome ? 'selected' : ''} onClick={() => { setOutcome(o); setAmount(''); setError(''); }}>
              <span>{o === 'draw' ? 'Draw' : `${label(m, o)} win`}</span>
              <b>{m.prices[j] ? cents(m.prices[j], UNIT) : '—'}</b>
            </button>
          ))}
        </div>

        {!data.signedIn ? (
          <div className="sheet-cta">
            <p>Make a free account to start with <b>$1,000</b> of virtual money and save your picks.</p>
            <a className="button wide" href="/login">Create account</a>
            <a className="link" href="/login?mode=login">I already have one</a>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="segmented" role="tablist">
              <button type="button" role="tab" aria-selected={side === 'buy'} className={side === 'buy' ? 'on' : ''} onClick={() => { setSide('buy'); setAmount(''); }}>Buy</button>
              <button type="button" role="tab" aria-selected={side === 'sell'} className={side === 'sell' ? 'on' : ''} disabled={!owned} onClick={() => { setSide('sell'); setAmount(''); }}>Sell{owned ? ` (${owned})` : ''}</button>
            </div>

            <label className="amount">
              <span>{side === 'buy' ? 'Amount to spend' : 'Shares to sell'}</span>
              <div className="amount-input">
                {side === 'buy' && <i>$</i>}
                <input ref={input} inputMode={side === 'buy' ? 'decimal' : 'numeric'} placeholder={side === 'buy' ? '25' : String(owned)} value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(side === 'buy' ? /[^0-9.]/g : /[^0-9]/g, ''))} aria-describedby="sheet-summary" />
              </div>
            </label>
            {presets.length > 0 && (
              <div className="presets">{presets.map((p) => <button type="button" key={p.text} onClick={() => setAmount(p.value)}>{p.text}</button>)}</div>
            )}

            <div className="summary" id="sheet-summary">
              {side === 'buy' ? (
                <>
                  <div><span>Shares at {cents(price, UNIT)}</span><b>{shares.toLocaleString()}</b></div>
                  <div><span>Cost</span><b>{credit(cost)}</b></div>
                  <div className="payout"><span>Pays if {outcome === 'draw' ? 'it’s a draw' : `${pick} win`}</span><b>{credit(shares * UNIT)}{shares > 0 && <small> (+{credit(shares * UNIT - cost)})</small>}</b></div>
                </>
              ) : (
                <>
                  <div><span>You hold</span><b>{owned.toLocaleString()} shares</b></div>
                  <div className="payout"><span>You receive now</span><b>{credit(cost)}</b></div>
                </>
              )}
            </div>

            {side === 'buy' && (
              <p className="limit-note">
                Match limit: {credit(allowance.limit)} (10% of your {credit(allowance.bankroll)} bankroll). {credit(allowance.remaining)} left for this match.
              </p>
            )}
            {!tradable && <p className="form-error">Trading on this match has closed.</p>}
            {side === 'buy' && shares > maxBuyShares && tradable && <p className="form-error">That’s more than the {credit(allowance.remaining)} you can still put on this match.</p>}
            {side === 'sell' && shares > owned && <p className="form-error">You only hold {owned} shares.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}

            <button className="button wide" disabled={!valid || busy}>
              {busy ? 'Saving…' : side === 'buy' ? `Buy ${pick}${shares ? ` · ${credit(cost)}` : ''}` : `Sell ${shares || ''} shares`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
