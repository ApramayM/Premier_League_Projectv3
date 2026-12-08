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
              <li><b>Every match has three prices:</b> home win, draw, away win. They add up to $1 and read like probabilities: 62¢ means “about a 62% chance”.</li>
              <li><b>Buy shares in the result you believe in.</b> A winning share pays $1, a losing one pays nothing. Buy Wolves at 15¢ and they win? Each share returns $1.</li>
              <li><b>Change your mind before kickoff.</b> You can sell shares back at the current price until the match starts.</li>
              <li><b>Spread your risk.</b> You can put at most 10% of your bankroll on any one match.</li>
              <li><b>Results settle automatically</b> once the official result is confirmed — usually within a few hours of full time.</li>
              <li><b>Climb the table.</b> Players are ranked by portfolio value. The skill is spotting prices that are wrong.</li>
            </ol>
            <p className="muted small">Prices come from our Elo model (team ratings updated after every result) or, when connected, from bookmaker odds with the margin removed.</p>
          </div>
        </div>
      )}
    </>
  );
}
