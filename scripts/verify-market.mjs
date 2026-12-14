import ts from 'typescript';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../lib/market.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {UNIT,CENT,examples,freshAccount,placeBet,settle,migrateAccount,pricesFromOdds,matchAllowance,portfolioValue,credit,openBets,isTradable}=await import('data:text/javascript;base64,'+Buffer.from(output).toString('base64'));
const m=examples[0],a=freshAccount(),away=m.odds[2];
assert.equal(pricesFromOdds([1.8,3.8,4.5]).reduce((s,p)=>s+p,0),UNIT);
assert.ok(m.prices[2]<m.prices[0]&&m.odds[2]>m.odds[0],'underdog has longer odds');
// Placing a bet: cash down by the stake, payout = stake × odds, odds locked on the bet.
const bet=placeBet(a,m,'away',10*UNIT,away);
assert.equal(bet.cash,a.cash-10*UNIT);assert.equal(a.bets.length,0,'pure: input untouched');
assert.equal(bet.bets[0].payout,Math.round(10*UNIT*away));assert.equal(bet.bets[0].odds,away);assert.equal(bet.bets[0].status,'open');
assert.equal(portfolioValue(bet),a.cash,'balance counts open stakes at cost');
// Price moves after placement do not change a placed bet.
const moved={...m,odds:[1.5,4,9]};assert.equal(settle(bet,[{...moved,result:'away'}]).cash,bet.cash+Math.round(10*UNIT*away));
// Validation.
assert.throws(()=>placeBet(a,m,'away',10*UNIT,away+0.01),/odds changed/);
assert.throws(()=>placeBet(a,m,'away',UNIT/2,away),/minimum stake/);
assert.throws(()=>placeBet(a,m,'away',10*UNIT+1,away),/dollars and cents/);
assert.throws(()=>placeBet(a,m,'away',-5*UNIT,away),/minimum stake|dollars and cents/);
assert.throws(()=>placeBet(a,m,'away',1.5,away),/dollars and cents/);
assert.throws(()=>placeBet(a,m,'nope',5*UNIT,away),/home, draw or away/);
assert.throws(()=>placeBet({...a,cash:3*UNIT},m,'away',5*UNIT,away),/Not enough/);
assert.throws(()=>placeBet(a,{...m,kickoff:'2020-01-01T00:00:00Z'},'away',5*UNIT,away),/kickoff/);
assert.throws(()=>placeBet(a,{...m,closed:true},'away',5*UNIT,away),/kickoff/);
assert.throws(()=>placeBet(a,{...m,started:true},'away',5*UNIT,away),/kickoff/);
assert.throws(()=>placeBet(a,{...m,quoted:false},'away',5*UNIT,away),/not available/);
assert.throws(()=>placeBet(a,{...m,odds:[]},'away',5*UNIT,away),/not available/);
assert.throws(()=>placeBet(a,{...m,odds:[1,1,1]},'away',5*UNIT,1),/not available/);
assert.equal(isTradable(m),true);assert.equal(isTradable({...m,result:'home'}),false);
// Settlement: win pays stake × odds once; loss pays nothing; unresolved stays open.
const win=settle(bet,[{...m,result:'away'}]);assert.equal(win.cash,bet.cash+bet.bets[0].payout);assert.equal(win.bets[0].status,'won');assert.equal(openBets(win).length,0);
assert.deepEqual(settle(win,[{...m,result:'away'}]),win,'settling twice pays once');
const loss=settle(bet,[{...m,result:'home'}]);assert.equal(loss.cash,bet.cash);assert.equal(loss.bets[0].status,'lost');assert.equal(portfolioValue(loss),a.cash-10*UNIT);
assert.deepEqual(settle(bet,[m]),bet);
const drawn=settle(placeBet(a,m,'draw',5*UNIT,m.odds[1]),[{...m,result:'draw'}]);assert.equal(drawn.cash,a.cash-5*UNIT+Math.round(5*UNIT*m.odds[1]));
console.log('PASS: fixed-odds placement, locked odds, stake validation, odds-change refusal, insufficient funds, kickoff lock, win/loss/draw settlement, duplicate settlement.');
// 10% match limit.
assert.equal(credit(1000*UNIT),'$1,000.00');
assert.equal(matchAllowance(a,m.id).remaining,100*UNIT);
const full=placeBet(a,m,'home',100*UNIT,m.odds[0]);assert.equal(matchAllowance(full,m.id).remaining,0);
assert.throws(()=>placeBet(full,m,'draw',1*UNIT,m.odds[1]),/10% match limit/);
assert.throws(()=>placeBet(a,m,'home',100*UNIT+CENT,m.odds[0]),/10% match limit/);
const split=placeBet(placeBet(a,m,'home',60*UNIT,m.odds[0]),m,'draw',40*UNIT,m.odds[1]);assert.equal(matchAllowance(split,m.id).committed,100*UNIT);
const other=examples[1];assert.doesNotThrow(()=>placeBet(full,other,'home',90*UNIT,other.odds[0]));
assert.equal(matchAllowance({...a,cash:1500*UNIT},m.id).limit,150*UNIT);
assert.equal(matchAllowance(settle(full,[{...m,result:'home'}]),m.id).committed,0,'settled stakes free the limit');
console.log('PASS: exact 10% boundary, combined outcomes on one match, per-match separation, bankroll scaling, release on settlement.');
// Migration from the share-trading version: nobody's money changes.
const legacy={cash:900*UNIT,revision:7,positions:[{marketId:m.id,outcome:'away',shares:250,cost:100*UNIT},{marketId:other.id,outcome:'home',shares:0,cost:0}],
  trades:[{id:'t2',at:'2026-12-07T10:00:00Z',label:`${m.home} v ${m.away} · ${m.away}`,kind:'buy',shares:150,amount:-60*UNIT},{id:'t1',at:'2026-12-06T10:00:00Z',label:`${m.home} v ${m.away} · ${m.away}`,kind:'buy',shares:100,amount:-40*UNIT}],settled:[]};
const migrated=migrateAccount(legacy,[m]);
assert.equal(migrated.version,2);assert.equal(migrated.cash,900*UNIT);assert.equal(migrated.revision,7);assert.equal(migrated.bets.length,1,'empty positions dropped');
const mb=migrated.bets[0];assert.equal(mb.stake,100*UNIT);assert.equal(mb.payout,250*UNIT);assert.equal(mb.odds,2.5);assert.equal(mb.status,'open');assert.equal(mb.placedAt,'2026-12-06T10:00:00Z');
assert.equal(portfolioValue(migrated),1000*UNIT,'value preserved at cost');
assert.equal(settle(migrated,[{...m,result:'away'}]).cash,1150*UNIT,'pays exactly what the shares would have paid');
assert.equal(settle(migrated,[{...m,result:'home'}]).cash,900*UNIT);
assert.equal(migrateAccount(migrated,[m]),migrated,'already-migrated accounts pass through');
assert.deepEqual(migrateAccount({cash:1000*UNIT,positions:[],trades:[],settled:[],revision:0}),freshAccount());
assert.equal(migrateAccount({cash:5*UNIT,positions:[{marketId:'gone',outcome:'draw',shares:3,cost:UNIT}]}).bets[0].label,'Earlier pick');
console.log('PASS: share-era accounts convert losslessly (stake = cost, returns = shares × $1, cash and revision kept, idempotent).');
const fixtureSource=readFileSync(new URL('../lib/fixtures.ts',import.meta.url),'utf8');
const marketModule='data:text/javascript;base64,'+Buffer.from(output).toString('base64');
const modelCode=ts.transpileModule(readFileSync(new URL('../lib/model.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const modelModule='data:text/javascript;base64,'+Buffer.from(modelCode).toString('base64');
const fixtureCode=ts.transpileModule(fixtureSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replaceAll("'./market'",JSON.stringify(marketModule)).replaceAll("'./model'",JSON.stringify(modelModule));
const NOW=Date.parse('2026-10-01T12:00:00Z');
const {mapFixtures,teamKey}=await import('data:text/javascript;base64,'+Buffer.from(fixtureCode).toString('base64'));
const bootstrap={teams:[{id:1,name:'Man City'},{id:2,name:'Spurs'}],events:[{id:6,name:'Gameweek 6',is_current:true,is_next:false},{id:7,name:'Gameweek 7',is_current:false,is_next:true}]};
const fixture={id:1,code:9876,event:6,team_h:1,team_a:2,kickoff_time:'2026-10-10T15:00:00Z',started:false,finished:false,finished_provisional:false,team_h_score:null,team_a_score:null};
const quote={...m,prices:[500000,250000,250000],odds:[2,4,4],id:'odds-id',home:'Manchester City',away:'Tottenham Hotspur',kickoff:fixture.kickoff_time};
const mapped=mapFixtures(bootstrap,[fixture],[],[quote],NOW);assert.equal(mapped.markets[0].quoted,true);assert.equal(mapped.markets[0].source,quote.source);assert.equal(mapped.selectedWeek,6);
// No bookmaker quote: the house model prices the match, so it is still tradable before kickoff.
const modelled=mapFixtures(bootstrap,[fixture],[],[],NOW).markets[0];assert.equal(modelled.quoted,true);assert.equal(modelled.source,'model');assert.equal(modelled.prices.reduce((a,b)=>a+b,0),UNIT);assert.equal(modelled.closed,false);
// A stale (closed) bookmaker quote is ignored in favour of the model.
assert.equal(mapFixtures(bootstrap,[fixture],[],[{...quote,closed:true}],NOW).markets[0].source,'model');
// Kickoff passed or no date: not tradable.
assert.equal(mapFixtures(bootstrap,[fixture],[],[],Date.parse(fixture.kickoff_time)+1).markets[0].quoted,false);
assert.equal(mapFixtures(bootstrap,[{...fixture,kickoff_time:null}],[],[],NOW).markets[0].quoted,false);
const provisional=mapFixtures(bootstrap,[{...fixture,started:true,finished:false,finished_provisional:true,team_h_score:2,team_a_score:1}],[],[],NOW);assert.equal(provisional.markets[0].result,undefined,'provisional flag before kickoff+2.5h is ignored');assert.equal(provisional.markets[0].quoted,false);
// Final whistle: FPL marks finished_provisional; settle once 2.5h have passed since kickoff, without waiting for its end-of-week check.
const KO=Date.parse(fixture.kickoff_time),ft={...fixture,started:true,finished:false,finished_provisional:true,team_h_score:0,team_a_score:6};
assert.equal(mapFixtures(bootstrap,[ft],[],[],KO+2.5*3600000).markets[0].result,'away');assert.equal(mapFixtures(bootstrap,[ft],[],[],KO+2*3600000).markets[0].result,undefined);
assert.equal(mapFixtures(bootstrap,[{...ft,started:false}],[],[],KO+3*3600000).markets[0].result,undefined,'never settles a match marked not started');
assert.equal(mapFixtures(bootstrap,[{...ft,finished_provisional:false}],[],[],KO+3*3600000).markets[0].result,undefined,'still in play');
const finished=mapFixtures(bootstrap,[{...fixture,started:true,finished:true,finished_provisional:true,team_h_score:2,team_a_score:1}],[],[],NOW);assert.equal(finished.markets[0].result,'home');assert.equal(finished.selectedWeek,7);
const draw=mapFixtures(bootstrap,[{...fixture,finished:true,finished_provisional:true,team_h_score:1,team_a_score:1}],[],[],NOW);assert.equal(draw.markets[0].result,'draw');
const missingScore=mapFixtures(bootstrap,[{...fixture,finished:true,finished_provisional:true,team_h_score:null,team_a_score:1}],[],[],NOW);assert.equal(missingScore.markets[0].result,undefined);
const rescheduled=mapFixtures(bootstrap,[{...fixture,kickoff_time:'2026-10-12T15:00:00Z'}],mapped.markets,[quote],NOW);assert.equal(rescheduled.markets[0].id,mapped.markets[0].id);assert.equal(rescheduled.markets[0].source,'model','moved fixture no longer matches the old quote');
// Matches keep their last odds after kickoff so open bets still show what they were placed against.
const kicked=mapFixtures(bootstrap,[{...fixture,started:true}],[modelled],[],NOW).markets[0];assert.deepEqual(kicked.prices,modelled.prices);assert.deepEqual(kicked.odds,modelled.odds);assert.ok(modelled.odds.every(o=>o>=1.01));assert.equal(kicked.closed,true);
assert.equal(teamKey("Nott'm Forest"),'nottingham forest');
console.log('PASS: fixture matching, missing odds, final-only results, draws, weekly rollover, rescheduling, model pricing fallback and kickoff locks.');
