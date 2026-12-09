import ts from 'typescript';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const url=(code)=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
function compile(name,imports={}){let s=ts.transpileModule(readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;for(const [from,to] of Object.entries(imports))s=s.replaceAll("'"+from+"'",JSON.stringify(to));return url(s);}

// ---- Elo model ----
const model=await import(compile('model'));
const even=model.outcomeProbabilities(1500,1500);
assert.ok(Math.abs(even.reduce((a,b)=>a+b,0)-1)<1e-9);
assert.ok(even[0]>0.43&&even[0]<0.47&&even[1]>0.24&&even[1]<0.28,'equal teams ≈ EPL base rates: '+even.map(p=>p.toFixed(3)));
const big=model.outcomeProbabilities(1700,1350);
assert.ok(big[0]>0.8&&big[2]>=0.02&&big[1]>0.08,'strong home favourite stays plausible: '+big.map(p=>p.toFixed(3)));
const flipped=model.outcomeProbabilities(1350,1700);assert.ok(flipped[2]>flipped[0],'strong away side is favourite');
const teams=[{id:1,strength_overall_home:1350,strength_overall_away:1360},{id:2,strength_overall_home:1050,strength_overall_away:1060}];
const prior=model.priorRatings(teams);assert.ok(prior.get(1)>prior.get(2));assert.equal(Math.round(prior.get(1)+prior.get(2)),3000);
const upset=model.rateTeams(teams,[{home:2,away:1,homeGoals:3,awayGoals:0,kickoff:'2026-08-20T14:00:00Z'}]);
assert.ok(upset.get(2)>prior.get(2)&&upset.get(1)<prior.get(1),'winners gain, losers drop');
assert.ok(Math.abs(upset.get(1)+upset.get(2)-3000)<1e-9,'rating points are conserved');
assert.equal(model.marginMultiplier(1),1);assert.equal(model.marginMultiplier(-2),1.5);assert.equal(model.marginMultiplier(4),15/8);
const tierOnly=model.priorRatings([{id:1,strength:5},{id:2,strength:2}]);assert.ok(tierOnly.get(1)>tierOnly.get(2));
// 2026/27 FPL format: strength null, overall strengths on a 1-5 scale. The spread must not collapse.
const small=model.priorRatings([{id:1,strength:null,strength_overall_home:5,strength_overall_away:5},{id:2,strength:null,strength_overall_home:3,strength_overall_away:3},{id:3,strength:null,strength_overall_home:2,strength_overall_away:2}]);
assert.ok(small.get(1)-small.get(3)>150,'1-5 scale still spreads teams: '+[...small.values()].map(Math.round));
const large=model.priorRatings([{id:1,strength_overall_home:1250,strength_overall_away:1250},{id:2,strength_overall_home:1150,strength_overall_away:1150},{id:3,strength_overall_home:1100,strength_overall_away:1100}]);
assert.ok(Math.abs((large.get(1)-large.get(3))-(small.get(1)-small.get(3)))<1e-6,'scale-free: same ordering pattern gives the same spread');
assert.equal(model.priorRatings([{id:1,strength:null},{id:2,strength:null}]).get(1),1500,'no strength data -> neutral');

// Offered odds sit on the bookmaker ladder (so every format is exact) and follow the probabilities.
const ladder=new Set(model.LADDER.map(([n,d])=>1+n/d));
for(const ps of [even,big,flipped,[0.98,0.01,0.01],[0.02,0.02,0.96]]){const o=model.fairOdds(ps);assert.ok(o.every(x=>ladder.has(x)&&x>=1.01),'ladder odds: '+o);}
assert.deepEqual(model.fairOdds([0.5,0.25,0.25]),[2,4,4]);assert.deepEqual(model.fairOdds([0.545,0.25,0.2]),[1+5/6,4,5]);
const ob=model.fairOdds(big);assert.ok(ob[0]<ob[1]&&ob[1]<ob[2],'favourite has the shortest price');
for(const p of [0.3,0.45,0.6])assert.ok(Math.abs(1/model.fairOdds([p])[0]-p)<0.03,'snapping moves implied probability by under 3 points');

// ---- Schema is idempotent (applied on every cold start) ----
const pg=new PGlite();const {SCHEMA}=await import(compile('schema'));
for(let run=0;run<2;run++)for(const s of SCHEMA)await pg.exec(s);

// ---- Real Postgres behaviour of the session query: quoted camelCase aliases ----
const db=(await import(compile('database',{'@neondatabase/serverless':import.meta.resolve('@neondatabase/serverless'),'./schema':'data:text/javascript,export const SCHEMA=[];'}))).createDatabase(async(t,v)=>{const r=await pg.query(t,v);return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};});
globalThis.__db=db;globalThis.__cookie='';
const headersStub=url('export async function headers(){return new Map([["cookie",globalThis.__cookie]]);}');
const storeStub=url('export const db=()=>globalThis.__db;');
const auth=await import(compile('player-auth',{'jose':import.meta.resolve('jose'),'next/headers':headersStub,'./store':storeStub,'./google-token':url('export const verifyGoogleToken=()=>{throw new Error("unused")};')}));
await db.prepare("INSERT INTO players (id,username,display_name,created_at) VALUES ('p-1','Ann','Ann',0),('p-2','Bob','Bob',0)").run();
const cookie=await auth.startSession('p-1');globalThis.__cookie=cookie.split(';')[0];
const me=await auth.getPlayer();assert.deepEqual(me,{userId:'p-1',displayName:'Ann'},'session resolves to the right player with camelCase keys');
globalThis.__cookie=(await auth.startSession('p-2')).split(';')[0];assert.equal((await auth.getPlayer()).userId,'p-2','different players get different ids');
globalThis.__cookie='__Host-touchline_session='+'0'.repeat(64);assert.equal(await auth.getPlayer(),null);
await assert.rejects(()=>db.prepare("INSERT INTO players (id,username,display_name,created_at) VALUES ('p-3','ANN','x',0)").run(),'usernames are unique case-insensitively');

// ---- Passwords and names ----
const hash=await auth.hashPassword('correct horse');assert.match(hash,/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
assert.equal(await auth.verifyPassword('correct horse',hash),true);assert.equal(await auth.verifyPassword('wrong horse',hash),false);
assert.notEqual(await auth.hashPassword('correct horse'),hash,'salted');
assert.equal(auth.cleanUsername('  Gaffer  99 '),'Gaffer 99');
for(const bad of ['ab','<script>','a'.repeat(21),' _x_ ',42,'-lead'])assert.equal(auth.cleanUsername(bad),null,String(bad));
assert.equal(auth.validPassword('1234567'),false);assert.equal(auth.validPassword('12345678'),true);

// ---- Same-origin guard works without APP_ORIGIN ----
delete process.env.APP_ORIGIN;
const req=(origin,host='touchline.example')=>new Request('http://internal/api',{method:'POST',headers:{origin,host,'x-forwarded-proto':'https'}});
assert.equal(auth.sameOrigin(req('https://touchline.example')),true);assert.equal(auth.sameOrigin(req('https://evil.example')),false);
assert.equal(auth.sameOrigin(new Request('http://x/',{method:'POST'})),false,'missing Origin is rejected');
process.env.APP_ORIGIN='https://play.example';assert.equal(auth.sameOrigin(req('https://touchline.example')),false);assert.equal(auth.sameOrigin(req('https://play.example')),true);delete process.env.APP_ORIGIN;
// ---- Google client ID repair ----
assert.equal(auth.googleClientId('123-abc.apps.googleusercontent.com.apps.googleusercontent.com'),'123-abc.apps.googleusercontent.com');
assert.equal(auth.googleClientId(' 123-abc.apps.googleusercontent.com '),'123-abc.apps.googleusercontent.com');
assert.equal(auth.googleClientId(''),null);
await pg.close();
console.log('PASS: Elo pricing shape and conservation, bookmaker-ladder odds, idempotent schema, per-player sessions (alias regression), case-insensitive names, salted scrypt passwords, name rules, origin guard, Google client ID repair.');
