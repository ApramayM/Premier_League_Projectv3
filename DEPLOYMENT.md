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

**Deployments → ⋯ → Redeploy.** Then open the site, create an account, make a pick and check it appears under *My picks* and on *Table*. Send the URL to your friends.

---

## Optional extras

| Variable | What it adds |
| --- | --- |
| `API_FOOTBALL_KEY` | Bookmaker odds once a day (max 10 requests/day, enforced in code). Without it, the house Elo model prices every match. Whether the free API-Football plan covers the current season is **unverified**. If it doesn't, the app silently keeps using the model. |
| `GOOGLE_CLIENT_ID` | A "Continue with Google" button. Create an OAuth *Web* client in Google Cloud and add your site URL to its *Authorized JavaScript origins*. |
| `APP_ORIGIN` | Pins the allowed origin (e.g. `https://touchline.vercel.app`). Without it, requests are checked against the host they were sent to. |

## Things to verify after the first deploy

- **The fixture feed loads on Vercel.** It uses the public Fantasy Premier League API, and Touchline has not yet been tested from Vercel's network. If the Matches page says the feed is unavailable, check the function logs for the status code.
- **Prices look sensible.** Compare a few against a bookmaker. The model is calibrated to long-run Premier League averages, not to this week's odds, so the gaps between the two are the skill element of the game.

## Operations

- Preview deployments should use a separate Neon branch, never the production database.
- Neon handles backups on its own terms; take a `pg_dump` before big changes.
- Players who forget their password can't reset it by email. Make a new account, or update `password_hash` in the database by hand.
