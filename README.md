# Touchline

**Premier League picks with play money.** Everyone starts with $1,000 of virtual dollars, buys shares in home / draw / away, and climbs a shared table. A winning share pays $1, a losing one pays $0.

No real money changes hands: no deposits, withdrawals, prizes or bets.

## Ship it (about 10 minutes)

See **[DEPLOYMENT.md](DEPLOYMENT.md)**. You need a free Vercel account and a free Neon Postgres database, and nothing else. No API keys.

## How the pieces fit

| Piece | Source | Needed? |
| --- | --- | --- |
| Fixtures & results | Official Fantasy Premier League API (public, no key) | Yes (automatic) |
| Prices | **House Elo model** (`lib/model.ts`): ratings seeded from FPL team strength, updated after every result, converted to home/draw/away with an ordered logit (Hvattum & Arntzen, 2010) | Yes (automatic) |
| Bookmaker prices | API-Football, once a day, overriding the model where fresh | Optional (`API_FOOTBALL_KEY`) |
| Accounts | Player name + password (scrypt-hashed) | Yes (automatic) |
| Google sign-in | Google Identity Services | Optional (`GOOGLE_CLIENT_ID`) |
| Storage | Postgres (Neon); schema is applied automatically on first use | **Yes** (`DATABASE_URL`) |
| Daily background settlement | Vercel Cron → `/api/cron` | Recommended (`CRON_SECRET`) |

Results also settle whenever a player opens the site, so the cron is a safety net, not a requirement.

## Rules

- Start with $1,000. Prices for the three outcomes always add up to $1.
- Buy or sell at the posted price until kickoff; trading locks at kickoff.
- At most 10% of your bankroll can be committed to any one match.
- Confirmed results pay $1 per winning share.
- The table ranks players who traded in the last 30 days by live portfolio value; ties share a rank.

## Develop

```bash
npm ci
npm test          # rules, pricing model, Postgres behaviour, auth
npm run dev       # http://localhost:3000, with an embedded Postgres in .data/ (no setup)
```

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
