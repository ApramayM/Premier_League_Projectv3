// Pricing backtest: production Elo + ordered logit vs results and bookmaker closing odds.
// Data: football-data.co.uk (results + closing odds). Fit on 2022/23–2024/25, judged on 2025/26.
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const DATA=process.argv[2];
if(!DATA){console.error('Usage: node scripts/backtest.mjs <dir with E0_2122.csv … E0_2526.csv from football-data.co.uk/mmz4281/<season>/E0.csv>');process.exit(1);}
const code=ts.transpileModule(readFileSync(new URL('../lib/model.ts',import.meta.url),'utf8'),{compilerOptions:{target:99,module:99}}).outputText;
const M=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const seasons=['2122','2223','2324','2425','2526'];
const matches=[];
for(const s of seasons){
  const [head,...lines]=readFileSync(`${DATA}/E0_${s}.csv`,'latin1').trim().split(/\r?\n/);
  const h=head.split(',');const ix=n=>h.indexOf(n);
  for(const l of lines){const c=l.split(',');const g=n=>c[ix(n)];
    if(!g('HomeTeam'))continue;
    const [d,mo,y]=g('Date').split('/');
    matches.push({season:s,date:`${y.length===2?'20'+y:y}-${mo}-${d}T${g('Time')||'15:00'}`,home:g('HomeTeam'),away:g('AwayTeam'),hg:+g('FTHG'),ag:+g('FTAG'),
      ps:[+g('PSCH'),+g('PSCD'),+g('PSCA')],avg:[+g('AvgCH'),+g('AvgCD'),+g('AvgCA')]});}
}
matches.sort((a,b)=>a.season.localeCompare(b.season)||a.date.localeCompare(b.date));
// Walk forward with the production rating update; ratings carry across seasons.
const R=new Map();let lastTeams=new Set();
for(const s of seasons){
  const teams=new Set(matches.filter(m=>m.season===s).flatMap(m=>[m.home,m.away]));
  const relegated=[...lastTeams].filter(t=>!teams.has(t)).map(t=>R.get(t));
  const entry=relegated.length?relegated.reduce((a,b)=>a+b,0)/relegated.length:M.BASE_RATING;
  for(const t of teams)if(!R.has(t))R.set(t,s==='2122'?M.BASE_RATING:entry);
  for(const m of matches.filter(m=>m.season===s)){
    m.rh=R.get(m.home);m.ra=R.get(m.away);
    const actual=m.hg>m.ag?1:m.hg===m.ag?0.5:0;
    const delta=M.K_FACTOR*M.marginMultiplier(m.hg-m.ag)*(actual-M.expectedHome(m.rh,m.ra));
    R.set(m.home,m.rh+delta);R.set(m.away,m.ra-delta);
  }
  lastTeams=teams;
}
const outcome=m=>m.hg>m.ag?0:m.hg===m.ag?1:2;
const fair=o=>{const inv=o.map(x=>1/x),s=inv.reduce((a,b)=>a+b,0);return inv.map(x=>x/s);};
const sig=x=>1/(1+Math.exp(-x));
// Generalised ordered logit: slope a, cut c, and optional draw-shape term w (cut widens with |u|).
function probs(m,a=M.LOGIT_SLOPE,c=M.LOGIT_CUT,w=0){
  const u=a*(m.rh+M.HOME_ADVANTAGE-m.ra),cc=c+w*Math.abs(u);
  const raw=[sig(u-cc),0,sig(-u-cc)];raw[1]=1-raw[0]-raw[2];
  const f=raw.map(p=>Math.max(0.02,p)),s=f.reduce((x,y)=>x+y,0);return f.map(p=>p/s);
}
const ll=(set,f)=>set.reduce((s,m)=>s-Math.log(f(m)[outcome(m)]),0)/set.length;
const rps=(set,f)=>set.reduce((s,m)=>{const p=f(m),o=[0,0,0];o[outcome(m)]=1;const c1=p[0]-o[0],c2=p[0]+p[1]-o[0]-o[1];return s+(c1*c1+c2*c2)/2;},0)/set.length;
const evalSet=matches.filter(m=>m.season!=='2122'&&m.avg.every(x=>x>1));
const train=evalSet.filter(m=>m.season!=='2526'),test=evalSet.filter(m=>m.season==='2526');
const pin=m=>fair(m.ps.every(x=>x>1)?m.ps:m.avg);const mkt=m=>fair(m.avg);
// Fit (a,c) and (a,c,w) on train only, by grid search on log loss.
let best2={ll:9},best3={ll:9};
for(let a=0.003;a<=0.009;a+=0.0002)for(let c=0.40;c<=0.75;c+=0.01){
  const l=ll(train,m=>probs(m,a,c));if(l<best2.ll)best2={a,c,ll:l};
  for(const w of [-0.3,-0.2,-0.1,0.1,0.2]){const l3=ll(train,m=>probs(m,a,c,w));if(l3<best3.ll)best3={a,c,w,ll:l3};}}
if(best2.ll<best3.ll)best3={...best2,w:0};
const variants={
  'Production model':m=>probs(m),
  [`Refit slope+cut (a=${best2.a.toFixed(4)}, c=${best2.c.toFixed(2)})`]:m=>probs(m,best2.a,best2.c),
  [`Refit + draw shape (w=${best3.w})`]:m=>probs(m,best3.a,best3.c,best3.w),
  'Market-average closing (fair)':mkt,
  'Pinnacle closing, or market avg after 17 Jan 2026':pin,
};
const pct=x=>(100*x).toFixed(1)+'%';
console.log(`Matches: train ${train.length} (2022/23–2024/25), test ${test.length} (2025/26)`);
console.log(`Actual draw rate: train ${pct(train.filter(m=>outcome(m)===1).length/train.length)}, test ${pct(test.filter(m=>outcome(m)===1).length/test.length)}`);
console.log('\nModel'.padEnd(46),'train LL  test LL   test RPS  mean P(draw) test');
for(const [k,f] of Object.entries(variants))console.log(k.padEnd(45),ll(train,f).toFixed(4),'  ',ll(test,f).toFixed(4),'  ',rps(test,f).toFixed(4),'  ',pct(test.reduce((s,m)=>s+f(m)[1],0)/test.length));
// Draw calibration by how lopsided the market thinks the match is (a neutral axis for every model).
const wilson=(k,n)=>{const z=1.96,p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return `${pct(c-h)}–${pct(c+h)}`;};
for(const [name,set] of [['ALL FOUR SEASONS',evalSet],['TEST SEASON 2025/26',test]]){
  console.log(`\nDraw calibration, ${name}\nMarket favourite    n     actual draws (95% CI)        Market    Production  Refit+shape`);
  for(const [lo,hi] of [[0,0.45],[0.45,0.55],[0.55,0.65],[0.65,0.75],[0.75,1]]){
    const g=set.filter(m=>{const p=mkt(m);const f=Math.max(p[0],p[2]);return f>=lo&&f<hi;});if(!g.length)continue;
    const k=g.filter(m=>outcome(m)===1).length,mean=f=>pct(g.reduce((s,m)=>s+f(m)[1],0)/g.length);
    console.log(`${pct(lo).padStart(6)}–${pct(hi).padEnd(7)} ${String(g.length).padStart(4)}   ${pct(k/g.length).padStart(6)} (${wilson(k,g.length)})`.padEnd(54),mean(mkt).padStart(7),mean(variants['Production model']).padStart(10),mean(Object.values(variants)[2]).padStart(11));
  }
}
console.log('\nFitted:',JSON.stringify({best2,best3}));
// Exploitability: a player who knows the market price backs every outcome where our (ladder) odds
// beat the market's fair odds by 5%+. Positive ROI = we are giving money away.
console.log('\nSharp-player test on 2025/26: back every outcome where our ladder odds beat market-fair odds by 5%+');
console.log('Model'.padEnd(46),'bets  ROI     draw bets  draw ROI   draws in mismatches (fav>65%): bets ROI');
const fmt=x=>(x>=0?'+':'')+(100*x).toFixed(1)+'%';
for(const [k,f] of Object.entries(variants).slice(0,3)){
  let n=0,ret=0,dn=0,dret=0,mn=0,mret=0;
  for(const m of test){const ours=M.fairOdds(f(m)),fairP=mkt(m),o=outcome(m);const fav=Math.max(fairP[0],fairP[2]);
    for(let i=0;i<3;i++){if(ours[i]*fairP[i]<1.05)continue;const r=(o===i?ours[i]:0)-1;n++;ret+=r;if(i===1){dn++;dret+=r;if(fav>0.65){mn++;mret+=r;}}}}
  console.log(k.padEnd(45),String(n).padStart(4),fmt(ret/n).padStart(7),String(dn).padStart(8),fmt(dret/dn).padStart(9),String(mn).padStart(14),mn?fmt(mret/mn).padStart(8):'     —');
}
console.log('\nExpected edge (market-fair probabilities as truth), all four seasons, same 5% rule:');
for(const [k,f] of Object.entries(variants).slice(0,3)){let n=0,ev=0,dn=0,dev=0,tot=0;
  for(const m of evalSet){const ours=M.fairOdds(f(m)),p=mkt(m);for(let i=0;i<3;i++){tot++;if(ours[i]*p[i]<1.05)continue;n++;ev+=ours[i]*p[i]-1;if(i===1){dn++;dev+=ours[i]*p[i]-1;}}}
  console.log(k.padEnd(45),`${(100*n/tot).toFixed(0)}% of prices exploitable, avg edge ${fmt(ev/n)}; draws: ${dn} bets, avg edge ${fmt(dev/dn)}`);}

