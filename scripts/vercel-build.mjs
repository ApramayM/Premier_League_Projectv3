import {spawnSync} from 'node:child_process';
function run(args){const r=spawnSync(process.execPath,args,{stdio:'inherit'});if(r.status!==0)process.exit(r.status??1);}
// The app also migrates itself on first use; this just prepares production ahead of traffic.
if(process.env.VERCEL_ENV==='production'&&(process.env.DATABASE_URL||process.env.POSTGRES_URL))run(['scripts/migrate.mjs']);
run(['node_modules/next/dist/bin/next','build']);
