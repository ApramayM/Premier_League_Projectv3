# FoBet

**Premier League betting with play money.** Everyone starts with $1,000 of virtual dollars, backs home / draw / away at fixed odds, and climbs a shared table. A winning bet pays stake × odds; a losing one pays nothing.

No real money changes hands: no deposits, withdrawals or prizes. Every bet is virtual.

## Ship it (about 10 minutes)

See **[DEPLOYMENT.md](DEPLOYMENT.md)**. You need a free Vercel account and a free Neon Postgres database, and nothing else. No API keys.

## How the pieces fit

| Piece | Source | Needed? |
| --- | --- | --- |
| Fixtures & results | Official Fantasy Premier League API (public, no key) | Yes (automatic) |
| Odds | **House Elo model** (`lib/model.ts`): ratings seeded from FPL team strength, updated after every result, converted to home/draw/away probabilities with an ordered logit (Hvattum & Arntzen, 2010), quoted as fair decimal odds (no margin) | Yes (automatic) |
| Bookmaker odds | [The Odds API](https://the-odds-api.com): margin-free median of ~20 UK bookmakers and exchanges, on the price ladder. Refreshed three times per matchweek gap (after the last match, midway, 90 min before the next kickoff), ~13 of the free plan's 500 monthly requests. The model fills any gap | Optional (`THE_ODDS_API_KEY`) |
| Accounts | Player name + password (scrypt-hashed) | Yes (automatic) |
| Google sign-in | Google Identity Services | Optional (`GOOGLE_CLIENT_ID`) |
| Storage | Postgres (Neon); schema is applied automatically on first use | **Yes** (`DATABASE_URL`) |
| Daily background settlement | Vercel Cron → `/api/cron` | Recommended (`CRON_SECRET`) |

Results also settle whenever a player opens the site, so the cron is a safety net, not a requirement.

## Rules

- Start with $1,000. Minimum stake $1.
- Odds are locked when the bet is placed; bets close at kickoff and cannot be cancelled.
- At most 10% of your bankroll can be staked on any one match.
- A winning bet pays stake × odds (rounded to the micro-dollar); settlement is automatic and idempotent.
- The table ranks players who bet in the last 30 days by balance (cash + open stakes); ties share a rank.
- Accounts from the earlier share-trading version convert losslessly: each holding becomes a bet with stake = what was paid and returns = shares × $1, so the odds are exactly the average price paid.

## Design

"Programme": the matchday programme you kept in a drawer. Cream stock, claret, gold; Source Serif
headlines over Lato, both self-hosted by `next/font`. Every colour is a CSS token in
`app/globals.css`; `[data-theme='dark']` is Programme at night (oxblood and gold). The theme follows
the device setting unless the player picks Light or Dark in the footer.

Standards it is held to (re-check after visual changes):

- WCAG AA contrast for every token pair in both themes (text 4.5:1, input borders and focus rings 3:1).
- Lighthouse: accessibility, best practices and SEO at 100; performance 95+ on the mobile preset.
- No layout shift on load (the server tells the page whether a session cookie exists, so the
  signed-in or signed-out layout is right on first paint).
- 44px touch targets on touch screens; odds buttons' accessible names start with their visible text.
- Link previews (`public/og.jpg`), home-screen icons and a web manifest (`app/manifest.ts`).

## Develop

```bash
npm ci
npm test          # rules, pricing model, Postgres behaviour, auth
npm run dev       # http://localhost:3000, with an embedded Postgres in .data/ (no setup)
```

**Pricing backtest.** Download `https://football-data.co.uk/mmz4281/<season>/E0.csv` for seasons 2122–2526 into one folder (as `E0_<season>.csv`), then run `node scripts/backtest.mjs <folder>`. It replays the Elo model over every match, fits on 2022/23–2024/25, scores 2025/26 against results and against bookmaker closing odds, and reports how many of our prices a player copying the bookmakers could exploit.

Node 22. Without `DATABASE_URL`, development uses an embedded Postgres (PGlite) saved under `.data/`. To work offline, point `FPL_API_BASE` at a mock of the FPL API.

```
app/            UI (game.tsx is the main screen) and API routes
lib/market.ts   game rules: pure functions, integer micro-dollars
lib/model.ts    Elo pricing model
lib/fixtures.ts merges the schedule, results, bookmaker quotes and model prices
lib/live-feed.ts, lib/feed.ts   data fetching and caching
lib/schema.ts   database schema (append-only)
scripts/        tests and build helpers
```
