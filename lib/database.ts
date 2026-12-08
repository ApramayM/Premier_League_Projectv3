import { neon } from '@neondatabase/serverless';
import { SCHEMA } from './schema';

export type QueryResult = { rows: Record<string, unknown>[]; rowCount: number };
export type QueryExecutor = (text: string, values: unknown[]) => Promise<QueryResult>;

const numericFields = new Set(['at', 'cash', 'value', 'revision', 'updated', 'bucket', 'expires_at', 'created_at', 'last_trade_at', 'version', 'failed_logins', 'locked_until']);

/** Statements are written with `?` placeholders; Postgres wants `$1, $2…`. */
export function postgresParameters(text: string) {
  let n = 0;
  return text.replace(/\?/g, () => '$' + ++n);
}

function normalize(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => {
    if (numericFields.has(k) && typeof v === 'string' && /^-?\d+$/.test(v)) {
      const number = Number(v);
      if (!Number.isSafeInteger(number)) throw new Error('Stored numeric value exceeds supported range.');
      return [k, number];
    }
    return [k, v];
  }));
}

export function createDatabase(execute: QueryExecutor) {
  class Statement {
    constructor(readonly text: string, readonly values: unknown[] = []) {}
    bind(...values: unknown[]) { return new Statement(this.text, values); }
    async first<T = Record<string, unknown>>(): Promise<T | null> {
      const r = await execute(postgresParameters(this.text), this.values);
      return r.rows[0] ? (normalize(r.rows[0]) as T) : null;
    }
    async all<T = Record<string, unknown>>() {
      const r = await execute(postgresParameters(this.text), this.values);
      return { results: r.rows.map(normalize) as T[] };
    }
    async run() {
      const r = await execute(postgresParameters(this.text), this.values);
      return { meta: { changes: r.rowCount } };
    }
  }
  return {
    prepare: (text: string) => new Statement(text),
    batch: (statements: Statement[]) => Promise.all(statements.map((s) => s.run())),
  };
}

export class StorageNotConfigured extends Error {
  constructor() { super('Storage is not configured. Connect a Postgres database (DATABASE_URL).'); }
}

let ready: Promise<QueryExecutor> | undefined;

/** Connects once per server instance and applies the schema, so no manual migration step is needed. */
async function connect(): Promise<QueryExecutor> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let execute: QueryExecutor;
  if (url) {
    const sql = neon(url);
    execute = async (text, values) => {
      const result = await sql.query(text, values, { fullResults: true });
      return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount ?? 0 };
    };
  } else if (process.env.NODE_ENV !== 'production' || process.env.LOCAL_DATABASE === '1') {
    // Local development: an embedded Postgres saved under .data/ (never used on Vercel).
    const moduleName = '@electric-sql/pglite';
    const { PGlite } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleName);
    const pg = new PGlite(process.env.LOCAL_DATABASE_DIR || './.data/pglite');
    execute = async (text, values) => {
      const r = await pg.query(text, values);
      return { rows: r.rows as Record<string, unknown>[], rowCount: r.affectedRows ?? r.rows.length };
    };
  } else {
    throw new StorageNotConfigured();
  }
  await migrate(execute);
  return execute;
}

async function migrate(execute: QueryExecutor) {
  try {
    const r = await execute("SELECT data FROM feed_cache WHERE id='schema-version'", []);
    if (Number(r.rows[0]?.data) >= SCHEMA.length) return;
  } catch { /* first run: feed_cache does not exist yet */ }
  for (const statement of SCHEMA) {
    try { await execute(statement, []); } catch (e) {
      // Two cold-starting instances can race on CREATE; the loser sees "already exists".
      if (!/already exists|duplicate key/i.test(String(e instanceof Error ? e.message : e))) throw e;
    }
  }
  await execute(
    "INSERT INTO feed_cache (id,updated,data) VALUES ('schema-version',$1,$2) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data",
    [Date.now(), String(SCHEMA.length)],
  );
}

const shared = createDatabase(async (text, values) => {
  if (!ready) ready = connect().catch((e) => { ready = undefined; throw e; });
  return (await ready)(text, values);
});

export const db = () => shared;

export const storageConfigured = () =>
  !!(process.env.DATABASE_URL || process.env.POSTGRES_URL) || process.env.NODE_ENV !== 'production' || process.env.LOCAL_DATABASE === '1';
