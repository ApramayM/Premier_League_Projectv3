// Idempotent schema. Applied automatically on the first query of each server instance
// (lib/database.ts) and by `npm run db:migrate`. Only ever add statements; never edit old ones.
export const SCHEMA: string[] = [
  'CREATE TABLE IF NOT EXISTS portfolios (id TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS feed_cache (id TEXT PRIMARY KEY, updated BIGINT NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portfolio_history (portfolio_id TEXT NOT NULL, bucket BIGINT NOT NULL, at BIGINT NOT NULL, cash BIGINT NOT NULL, value BIGINT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY (portfolio_id,bucket))',
  'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, google_sub TEXT UNIQUE, display_name TEXT NOT NULL, created_at BIGINT NOT NULL, last_trade_at BIGINT NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS players_active ON players(last_trade_at)',
  'CREATE TABLE IF NOT EXISTS player_sessions (token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), expires_at BIGINT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_expiry ON player_sessions(expires_at)',
  'CREATE TABLE IF NOT EXISTS login_challenges (token_hash TEXT PRIMARY KEY, expires_at BIGINT NOT NULL)',
  // v2: name + password accounts (Google sign-in becomes optional).
  'ALTER TABLE players ALTER COLUMN google_sub DROP NOT NULL',
  'ALTER TABLE players ADD COLUMN IF NOT EXISTS username TEXT',
  'ALTER TABLE players ADD COLUMN IF NOT EXISTS password_hash TEXT',
  'ALTER TABLE players ADD COLUMN IF NOT EXISTS failed_logins INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE players ADD COLUMN IF NOT EXISTS locked_until BIGINT NOT NULL DEFAULT 0',
  'CREATE UNIQUE INDEX IF NOT EXISTS players_username ON players (lower(username))',
];
