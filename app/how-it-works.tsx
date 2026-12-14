'use client';
import { useState } from 'react';
import { X } from 'lucide-react';

export default function HowItWorks({ variant = 'button' }: { variant?: 'button' | 'link' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={variant === 'link' ? 'link' : 'button ghost'} onClick={() => setOpen(true)}>How it works</button>
      {open && (
        <div className="sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="how-title">
            <div className="sheet-head">
              <h2 id="how-title">How Touchline works</h2>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <ol className="rules">
              <li><b>You get $1,000 of virtual money.</b> It’s play money — there’s nothing to deposit and nothing to cash out.</li>
              <li><b>Every match has odds for a home win, draw and away win.</b> Odds of 2.50 mean a $10 bet returns $25 — your $10 back plus $15 profit.</li>
              <li><b>Your odds are locked when you bet.</b> If the price moves afterwards, you still get paid at the odds you took.</li>
              <li><b>Bets close at kickoff</b> and can’t be cancelled once placed.</li>
              <li><b>Spread your risk.</b> You can stake at most 10% of your bankroll on any one match.</li>
              <li><b>Bets settle automatically</b> on the result at the final whistle — within about three hours of kickoff, or at the latest by the next morning. Winnings land in your cash.</li>
              <li><b>Climb the table.</b> Players are ranked by balance: cash plus stakes still in play. The skill is spotting odds that are too generous.</li>
            </ol>
            <p className="muted small">Odds come from our Elo model (team ratings updated after every result) with no bookmaker margin, so they’re fairer than you’d find at a real bookie. You can switch between decimal, fractional and American odds at the bottom of the Matches page.</p>
          </div>
        </div>
      )}
    </>
  );
}
