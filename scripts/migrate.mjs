// Optional: the app applies this schema on first use. Run it to prepare a database ahead of time.
import {neon} from '@neondatabase/serverless';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const url=process.env.DATABASE_URL||process.env.POSTGRES_URL;
if(!url)throw new Error('DATABASE_URL must be configured before running migrations.');
const code=ts.transpileModule(readFileSync(new URL('../lib/schema.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {SCHEMA}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const sql=neon(url);
await sql.transaction(SCHEMA.map(text=>sql.query(text)));
console.log('Postgres schema is ready.');
