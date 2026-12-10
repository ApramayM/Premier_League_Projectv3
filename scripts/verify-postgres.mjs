import ts from 'typescript';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
function compile(name,imports={}){let s=ts.transpileModule(readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;for(const [from,to] of Object.entries(imports))s=s.replaceAll("'"+from+"'",JSON.stringify(to));return 'data:text/javascript;base64,'+Buffer.from(s).toString('base64');}
const pg=new PGlite();const {SCHEMA}=await import(compile('schema'));for(const statement of SCHEMA)await pg.exec(statement);
const databaseUrl=compile('database',{'@neondatabase/serverless':import.meta.resolve('@neondatabase/serverless'),'./schema':'data:text/javascript,export const SCHEMA=[];'});const {createDatabase}=await import(databaseUrl);
const database=createDatabase(async(text,values)=>{const r=await pg.query(text,values);return {rows:r.rows,rowCount:r.affectedRows??r.rows.length};});
globalThis.__touchlineTestDb=database;
const mockDatabase='data:text/javascript,export const db=()=>globalThis.__touchlineTestDb;';
const marketUrl=compile('market'),historyUrl=compile('history',{'./market':marketUrl});
const storeUrl=compile('store',{'./database':mockDatabase,'./market':marketUrl,'./history':historyUrl});const store=await import(storeUrl);
const {freshAccount,examples,placeBet,UNIT}=await import(marketUrl);const m=examples[0];
let account=await store.loadAccount('test:live');assert.equal(account.cash,1000*UNIT);assert.equal(account.version,2);
const bought=await store.saveAccount('test:live',placeBet(account,m,'home',40*UNIT,m.odds[0]));
await assert.rejects(()=>store.saveAccount('test:live',account),/another request/);
await store.recordHistory('test:live',bought,[m]);await store.recordHistory('test:live',account,[m]);
let history=await store.readHistory('test:live');assert.equal(history.length,1);assert.equal(history[0].revision,1);assert.equal(history[0].cash,bought.cash);
const finals=[{...m,result:'home'}];await store.settleLivePortfolios(finals);await store.settleLivePortfolios(finals);
const settled=await store.loadAccount('test:live');assert.equal(settled.bets[0].status,'won');assert.equal(settled.cash,bought.cash+Math.round(40*UNIT*m.odds[0]),'paid once');
history=await store.readHistory('test:live');assert.equal(history[0].value,settled.cash);
// A share-era row converts on read, is saved once, and settles at exactly $1 per share.
const legacy={cash:900*UNIT,revision:3,positions:[{marketId:m.id,outcome:'away',shares:250,cost:100*UNIT}],trades:[],settled:[]};
await pg.query("INSERT INTO portfolios (id,data,version) VALUES ('old:live',$1,3)",[JSON.stringify(legacy)]);
const converted=await store.loadAccount('old:live',[m]);assert.equal(converted.bets[0].payout,250*UNIT);assert.equal(converted.revision,3);
let r=await store.settleAccount('old:live',[m]);assert.equal(r.changed,true,'legacy row persisted');
let row=(await pg.query("SELECT version,data FROM portfolios WHERE id='old:live'")).rows[0];assert.equal(JSON.parse(row.data).version,2);assert.equal(row.version,4);
r=await store.settleAccount('old:live',[m]);assert.equal(r.changed,false,'no rewrite once converted');
r=await store.settleAccount('old:live',[{...m,result:'away'}]);assert.equal(r.account.cash,1150*UNIT);
await store.settleAccount('old:live',[{...m,result:'away'}]);assert.equal((await store.loadAccount('old:live')).cash,1150*UNIT,'settles once');
const policyUrl=compile('odds-policy');const {ODDS_REFRESH_MS,snapshotIsFresh}=await import(policyUrl);assert.equal(snapshotIsFresh(Date.now()-ODDS_REFRESH_MS),false);assert.equal(snapshotIsFresh(Date.now()-3600000),true);
const modelUrl=compile('model');
const feed=await import(compile('feed',{'./store':storeUrl,'./market':marketUrl,'./odds-policy':policyUrl,'./model':modelUrl}));
const {LADDER}=await import(modelUrl);const ladder=new Set(LADDER.map(([n,d])=>1+n/d));
// Consensus pricing: margin removed per book, median per outcome, renormalised, quoted on the ladder.
const T0=Date.parse('2026-12-10T12:00:00Z');
const book=(key,h,d,a,home='Fulham',away='Brentford')=>({key,markets:[{key:'h2h',outcomes:[{name:away,price:a},{name:home,price:h},{name:'Draw',price:d}]}]});
const event=(id,books,home='Fulham',away='Brentford',at='2026-12-12T15:00:00Z')=>({id,commence_time:at,home_team:home,away_team:away,bookmakers:books});
const ev=event('e1',[book('a',2.7,3.5,2.1),book('b',2.75,3.6,2.05),book('c',2.6,3.4,2.2),book('outlier',9,9,1.05)]);
const [c]=feed.consensusMarkets([ev],T0);
assert.equal(c.id,'toa:e1');assert.equal(c.source,'bookmakers:4');assert.ok(c.odds.every(o=>ladder.has(o)),'ladder odds '+c.odds);
assert.equal(c.prices.reduce((a,b)=>a+b,0),UNIT);assert.ok(c.prices[2]>c.prices[0],'away favourite');
const p=c.prices.map(x=>x/UNIT);assert.ok(Math.abs(p[1]-0.25)<0.01,'draw ≈ consensus, outlier ignored: '+p);
assert.equal(feed.consensusMarkets([event('e2',[book('a',2,3,4),book('b',2,3,4)])],T0).length,0,'needs 3 books');
assert.equal(feed.consensusMarkets([event('e3',[book('a',2,3,4),book('b',2,3,4),book('c',2,3,4)],'Fulham','Brentford','2026-12-10T11:00:00Z')],T0).length,0,'kicked off');
assert.equal(feed.consensusMarkets([event('e4',[book('a',2,3,4),book('b',2,3,4),{key:'bad',markets:[{key:'h2h',outcomes:[{name:'Fulham',price:2}]}]}])],T0).length,0,'malformed book ignored');
// Schedule: three refreshes per matchweek gap — after the last match, midway, and 90 minutes before the next.
const policy=await import(policyUrl);const H=3600000;
const gw=(...ks)=>ks.map(k=>new Date(Date.parse(k)).toISOString());
// Weekend round Sat–Mon, a midweek round Wed, then a weekend round, plus a postponed match moved months later.
const kicks=[...gw('2026-12-12T12:30Z','2026-12-12T15:00Z','2026-12-13T16:30Z','2026-12-14T20:00Z'),...gw('2026-12-16T19:30Z','2026-12-17T20:00Z'),...gw('2026-12-20T15:00Z','2026-12-21T16:30Z'),'2027-03-10T19:30Z',null];
const weeks=policy.matchweeks(kicks);assert.equal(weeks.length,4,'Sat–Mon is one matchweek; postponed match is its own');
const sched=policy.refreshSchedule(kicks);const at=t=>sched.includes(Date.parse(t));
assert.ok(at('2026-12-12T11:00Z'),'before the first matchweek');
assert.ok(at('2026-12-14T22:30Z')&&at('2026-12-16T18:00Z'),'after Monday night and before the midweek round');
assert.ok(at('2026-12-15T20:15Z'),'midway between them');
assert.ok(at('2026-12-17T22:30Z')&&at('2026-12-19T06:00Z')&&at('2026-12-20T13:30Z'),'after midweek, midway, before the weekend');
assert.ok(sched.every((t,i)=>i===0||t-sched[i-1]>=3*H),'never two refreshes within three hours');
const tight=policy.refreshSchedule(gw('2026-12-12T15:00Z','2026-12-14T00:00Z'));assert.ok(tight.every((t,i)=>i===0||t-tight[i-1]>=3*H));
assert.equal(policy.dueSlot(sched,Date.parse('2026-12-12T10:59Z')),null);assert.equal(policy.dueSlot(sched,Date.parse('2026-12-15T21:00Z')),Date.parse('2026-12-15T20:15Z'));
// Provider guard: one request per due slot across concurrent callers; caps; key kept server-side.
process.env.THE_ODDS_API_KEY='test-only-key';let requests=0;const originalFetch=globalThis.fetch;
const body=[event('e1',[book('a',2.7,3.5,2.1),book('b',2.75,3.6,2.05),book('c',2.6,3.4,2.2)],'Fulham','Brentford',new Date(Date.now()+2*86400000).toISOString())];
globalThis.fetch=async(url)=>{requests++;const u=new URL(url);assert.equal(u.host,'api.the-odds-api.com');assert.equal(u.searchParams.get('apiKey'),'test-only-key');assert.equal(u.searchParams.get('markets'),'h2h');return Response.json(body,{headers:{'x-requests-remaining':'480'}});};
try{
 await Promise.all(Array.from({length:25},()=>feed.oddsMarkets()));assert.equal(requests,0,'cache reads never call the provider');
 const now=Date.now(),day=86400000;
 // Matchweeks two days ago and in three days: the "after" slot is due now, the midpoint tomorrow-ish.
 const k=[new Date(now-2*day).toISOString(),new Date(now+3*day).toISOString()];const s2=policy.refreshSchedule(k);
 await feed.refreshOdds([new Date(now+10*day).toISOString()],now);assert.equal(requests,0,'nothing due before the first slot');
 await Promise.all(Array.from({length:10},()=>feed.refreshOdds(k,now)));assert.equal(requests,1,'one request per due slot across concurrent callers');
 const first=await feed.oddsMarkets();assert.equal(first.markets.length,1);assert.ok(feed.fresh(first.markets[0]));
 for(let i=1;i<50;i++)await feed.refreshOdds(k,now+i*60000);assert.equal(requests,1,'visits within the same slot make no requests');
 assert.equal(s2.length,4,'before the earlier matchweek, then after / midway / before');assert.ok(s2[1]<=now&&s2[2]>now,'the after-slot is the one due now');
 await feed.refreshOdds(k,s2[2]+1);assert.equal(requests,2,'midweek slot refreshes');
 await feed.refreshOdds(k,s2[3]+1);assert.equal(requests,3,'pre-kickoff slot refreshes');
 await feed.refreshOdds(k,s2[3]+day);assert.equal(requests,3,'nothing more until the next matchweek ends');
 // Caps hold even if the schedule misbehaves (every call a new slot).
 const r1=requests;for(let i=0;i<10;i++)await feed.refreshOdds([new Date(now-i*60000-day*30).toISOString(),new Date(now+day*30).toISOString()],now+i);
 assert.ok(requests-r1<=feed.DAILY_REQUEST_LIMIT,'daily cap holds: '+(requests-r1));
 await pg.query("UPDATE feed_cache SET data=$1 WHERE id LIKE 'odds-month:%'",[String(feed.MONTHLY_REQUEST_LIMIT)]);await pg.exec("DELETE FROM feed_cache WHERE id LIKE 'odds-budget:%'");
 const before=requests;await feed.refreshOdds([new Date(now-40*day).toISOString(),new Date(now+40*day).toISOString()],now);assert.equal(requests,before,'monthly cap stops requests');
 assert.match((await feed.oddsMarkets()).notice,/Monthly/);
 await pg.exec("DELETE FROM feed_cache WHERE id LIKE 'odds-month:%' OR id LIKE 'odds-budget:%'");
 globalThis.fetch=async()=>{requests++;return new Response('{}',{status:401});};await feed.refreshOdds([new Date(now-50*day).toISOString(),new Date(now+50*day).toISOString()],now);
 assert.match((await feed.oddsMarkets()).notice,/rejected the key/);assert.equal((await feed.oddsMarkets()).markets.length,1,'last prices kept on failure');
 globalThis.fetch=async()=>{requests++;throw new Error('Simulated outage');};await feed.refreshOdds([new Date(now-60*day).toISOString(),new Date(now+60*day).toISOString()],now);assert.match((await feed.oddsMarkets()).notice,/failed/);
 const expired={...first.markets[0],snapshotAt:Date.now()-ODDS_REFRESH_MS-1};await database.prepare('UPDATE feed_cache SET data=? WHERE id=?').bind(JSON.stringify({markets:[expired]}),'bookmaker-odds-v1').run();
 assert.equal((await feed.oddsMarkets()).markets[0].closed,true,'expired quotes close so the model takes over');
 delete process.env.THE_ODDS_API_KEY;const r0=requests;await feed.refreshOdds([new Date(now-70*day).toISOString()],now);assert.equal(requests,r0,'no key, no request');
 console.log('PASS: PostgreSQL balances, concurrency, settlement, share-era conversion; bookmaker consensus (margin removal, median, outliers, min books, ladder); matchweek refresh schedule (after, midway, before; postponements; spacing); cache-only reads; one request per due slot; daily and monthly caps; key rejection; outages keep last prices; expired-quote closure.');
}finally{globalThis.fetch=originalFetch;delete process.env.THE_ODDS_API_KEY;await pg.close();}
