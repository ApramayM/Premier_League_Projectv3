# Deploying Touchline

The only thing you must set up is a database. Everything else is optional.

## 1. Import the repository into Vercel

1. Go to **vercel.com/new** and import `ApramayM/Premier_League_Projectv3`.
2. Leave every setting at its default. `vercel.json` already sets the build command and the daily cron.
3. Click **Deploy**. The first deploy builds fine, but the site will say *"Almost ready — no database connected"*. That's expected.

## 2. Add a free Postgres database

1. In the Vercel project open **Storage → Create Database → Neon** (free plan) and connect it to this project, for **Production** at least.
2. This adds `DATABASE_URL` to the project automatically. Tables are created on the first request; there's no migration step.

## 3. Add a cron secret (recommended)

In **Settings → Environment Variables** add:

| Name | Value |
| --- | --- |
| `CRON_SECRET` | Any random string of 16+ characters (for example the output of `openssl rand -hex 24`) |

Vercel sends it automatically with the daily job (03:05 UTC), which settles every portfolio and keeps the table current even on days nobody visits.

## 4. Redeploy and share

**Deployments → ⋯ → Redeploy.** Then open the site, create an account, place a bet and check it appears under *My bets* and on *Table*. Send the URL to your friends.

---

## Optional extras

| Variable | What it adds |
| --- | --- |
| `THE_ODDS_API_KEY` | Bookmaker odds from The Odds API (free plan: 500 requests/month). Refreshes three times per matchweek gap, about 13 requests a month; capped in code at 3/day and 40/month. Without it, the house Elo model prices every match. API-Football's free plan does **not** cover the current season (verified 10 Dec 2026), so it is no longer used. |
| `GOOGLE_CLIENT_ID` | A "Continue with Google" button. Create an OAuth *Web* client in Google Cloud and add your site URL to its *Authorized JavaScript origins*. |
| `APP_ORIGIN` | Pins the allowed origin (e.g. `https://touchline.vercel.app`). Without it, requests are checked against the host they were sent to. |

## Verified in production (8 Dec 2026)

- The Fantasy Premier League feed loads from Vercel; 240 upcoming matches are priced and open.
- The database migrated in place over the earlier schema; existing data was kept.
- Sign-up, log-in, sign-out, wrong-password rejection, trade validation, the table, and the cron guard were tested against the live site.
- Model check: on 140 finished 2026/27 matches, walk-forward log-loss was 1.018, against 1.086 for constant base rates. Arsenal v Bournemouth was 65/20/15 against a margin-free Bet365 AU line of 59/24/18.

Still unverified: a real Google sign-in. The production `GOOGLE_CLIENT_ID` has its domain suffix pasted twice (the code now repairs this), and the Google Cloud client must list `https://premierleagueprojectv3.vercel.app` under *Authorized JavaScript origins*.

## Operations

- Preview deployments should use a separate Neon branch, never the production database.
- Neon handles backups on its own terms; take a `pg_dump` before big changes.
- Players who forget their password can't reset it by email. Make a new account, or update `password_hash` in the database by hand.
