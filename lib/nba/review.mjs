import {fantasy,optimize} from './model.mjs';
import {generator} from './forecast.mjs';
const sum=a=>a.reduce((s,x)=>s+x,0),mean=a=>a.length?sum(a)/a.length:null;
const validPrice=p=>Number.isInteger(p.energy)&&p.energy>0&&['front','back'].includes(p.position);
export function legal(a){return a.length===5&&new Set(a.map(p=>p.id)).size===5&&sum(a.map(p=>p.energy))<=150&&[2,3].includes(a.filter(p=>p.position==='front').length);}

// Highest-ranked feasible choice at each step. Lookahead prevents spending
// enough on the first four that no legal fifth player can ever be selected.
export function popularityLineup(rows,metric='predictedOwnership'){
 const pool=rows.filter(p=>p.eligible&&validPrice(p)&&Number.isFinite(p[metric])).sort((a,b)=>b[metric]-a[metric]||b.expected-a.expected||a.id.localeCompare(b.id));
 if(optimize(pool).length!==5)return [];
 const lock=[];
 for(const p of pool){
  if(optimize(pool,{lock:[...lock,p.id]}).length===5)lock.push(p.id);
  if(lock.length===5)break;
 }
 return lock.map(id=>pool.find(p=>p.id===id));
}
function evaluation(players,label,objective=null){
 if(!legal(players))return {label,available:false,reason:'公开候选不足以组成150能量、3+2阵容',players:[]};
 const complete=players.every(p=>Number.isFinite(p.actual));
 return {label,available:complete,reason:complete?null:'缺少已确认技术统计，未按0分填补',energy:sum(players.map(p=>p.energy)),predicted:sum(players.map(p=>p.expected)),actual:complete?sum(players.map(p=>p.actual)):null,objective:objective?sum(players.map(objective)):null,players:players.map(p=>({id:p.id,name:p.name,team:p.team,position:p.position,energy:p.energy,expected:p.expected,sd:p.sd,actual:p.actual,actualMinutes:p.actualMinutes,projectedMinutes:p.projectedMinutes,ownership:p.predictedOwnership,measuredOwnership:p.measuredOwnership,headshot:p.headshot}))};
}
export function reviewDay(forecast,result){
 if(!(Date.parse(forecast.publishedAt)<Date.parse(forecast.deadline))||!(Date.parse(forecast.fetchedAt)<Date.parse(forecast.deadline)))throw Error('拒绝赛后生成的预测');
 if(!forecast.games.every(g=>result.box.games.some(q=>q.id===g.id&&q.status===3)))throw Error('拒绝未完赛或缺失比赛的复盘');
 const hot=[...(result.heat?.hot?.front||[]),...(result.heat?.hot?.back||[])];
 const heat=new Map(hot.map(p=>[String(p.id),p.percent]));
 const rows=forecast.rows.map(p=>{
  const supplement=result.supplemental?.[p.id],candidate=result.box.players[p.id]||supplement?.stats;
  const box=candidate&&['points','rebounds','assists','steals','blocks','turnovers','minutes'].every(k=>Number.isFinite(candidate[k]))?candidate:null,actual=box?fantasy(box):null;
  return {...p,actual,actualMinutes:box?box.minutes/60:null,actualEvidence:result.box.players[p.id]?'完赛技术统计':supplement?.evidence,measuredOwnership:heat.has(p.id)?heat.get(p.id):null};
 });
 const available=rows.filter(p=>validPrice(p)&&Number.isFinite(p.actual));
 const byId=new Map(rows.map(p=>[p.id,p]));
 const recorded=ids=>ids.map(id=>byId.get(id)).filter(Boolean);
 const scores=Object.fromEntries(available.map(p=>[p.id,p.actual]));
 const oracle=optimize(available.map(p=>({...p,eligible:true})),{scores});
 const cap=p=>Math.min(p.actual,p.expected+1.645*p.sd);
 const cappedPool=available.filter(p=>p.eligible&&Number.isFinite(p.sd));
 const capped=optimize(cappedPool,{scores:Object.fromEntries(cappedPool.map(p=>[p.id,cap(p)]))});
 const strategies={
  model:evaluation(recorded(forecast.lineup),'留存推荐'),
  mean:evaluation(recorded(forecast.meanLineup),'预期优先'),
  predictedHot:evaluation(popularityLineup(rows),'预估持有率优先'),
  actualHot:evaluation(popularityLineup(rows.map(p=>({...p,eligible:validPrice(p)})),'measuredOwnership'),'赛后真实HOT优先'),
  oracle:evaluation(oracle,'已核验池理论最佳'),
  capped:evaluation(capped,'封顶最佳参考',cap)
 };
 strategies.carryGuard=evaluation(optimize(rows.filter(p=>!p.status?.carry)),'剔除沿用状态（试验）');
 if(!rows.some(p=>Number.isFinite(p.predictedOwnership)))strategies.predictedHot.reason='历史版本未留存预估持有率';
 for(const weight of [5,10]){
  const pool=rows.filter(p=>p.eligible&&Number.isFinite(p.predictedOwnership));
  strategies['tilt'+weight]=evaluation(optimize(pool,{scores:Object.fromEntries(pool.map(p=>[p.id,p.expected+weight*p.predictedOwnership/100]))}),`持有率偏好 +${weight}`);
 }
 const assessed=rows.filter(p=>p.eligible&&Number.isFinite(p.actual));
 const observations=assessed.map(p=>({id:p.id,name:p.name,energy:p.energy,expected:p.expected,sd:p.sd,actual:p.actual,projectedMinutes:p.projectedMinutes,actualMinutes:p.actualMinutes,availability:p.availability,ownership:p.predictedOwnership,measuredOwnership:p.measuredOwnership,error:p.expected-p.actual,minutesError:Number.isFinite(p.projectedMinutes)?p.projectedMinutes-p.actualMinutes:null,surprise:p.actual>p.expected+1.645*p.sd,trendStatus:p.trends?.version===1&&p.trends.asOf===forecast.date?(p.trends.windows?.['5']?.status??null):null}));
 return {date:forecast.date,version:forecast.version,deadline:forecast.deadline,publishedAt:forecast.publishedAt,fetchedAt:forecast.fetchedAt,resultAt:result.fetchedAt,leadHours:(Date.parse(forecast.deadline)-Date.parse(forecast.fetchedAt))/3600000,coverage:{priced:rows.filter(validPrice).length,confirmed:available.length,eligible:rows.filter(p=>p.eligible).length,assessed:assessed.length,hotPublished:hot.length,hotMatched:rows.filter(p=>Number.isFinite(p.measuredOwnership)).length},strategies,observations,rankingAvailable:false};
}
function metrics(observations){
 const errors=observations.map(p=>p.error),minutes=observations.map(p=>p.minutesError).filter(Number.isFinite),playing=observations.filter(p=>p.actualMinutes>0);
 return {n:errors.length,mae:mean(errors.map(Math.abs)),rmse:errors.length?Math.sqrt(mean(errors.map(x=>x*x))):null,bias:mean(errors),minutesMae:mean(minutes.map(Math.abs)),playingMae:mean(playing.map(p=>Math.abs(p.error))),dnp:observations.filter(p=>p.actualMinutes===0).length,interval90Coverage:mean(observations.map(p=>Number(Math.abs(p.error)<=1.645*p.sd))),surprises:observations.filter(p=>p.surprise).length};
}
export function pairedComparison(days,key,baseline='model'){
 const paired=days.filter(d=>d.strategies[key]?.available&&d.strategies[baseline]?.available);
 const diffs=paired.map(d=>d.strategies[key].actual-d.strategies[baseline].actual),n=diffs.length;
 if(!n)return {n:0};
 const random=generator(543782),bootstrap=[];
 for(let i=0;i<5000;i++)bootstrap.push(mean(Array.from({length:n},()=>diffs[Math.floor(random()*n)])));
 bootstrap.sort((a,b)=>a-b);
 const wins=diffs.filter(x=>x>1e-8).length,ties=diffs.filter(x=>Math.abs(x)<=1e-8).length;
 return {n,meanDifference:mean(diffs),totalDifference:sum(diffs),wins,ties,losses:n-wins-ties,dayBootstrap95:[bootstrap[125],bootstrap[4874]],meanScore:mean(paired.map(d=>d.strategies[key].actual))};
}
// A calibration trial learns only from earlier completed slates. It stays in
// shadow mode: this short and selected history cannot justify automatic tuning.
export function rollingCalibration(days){
 const ordered=[...days].sort((a,b)=>a.date.localeCompare(b.date)),past=[],trials=[];
 for(const day of ordered){
  if(past.length>=3){
   const train=past.flatMap(d=>d.observations),options=[.85,.9,.95,1,1.05];
   const factor=options.map(f=>({f,mae:mean(train.map(p=>Math.abs(p.expected*f-p.actual)))})).sort((a,b)=>a.mae-b.mae||Math.abs(a.f-1)-Math.abs(b.f-1))[0].f;
   trials.push({date:day.date,factor,trainingDates:past.map(d=>d.date),n:day.observations.length,baselineMae:mean(day.observations.map(p=>Math.abs(p.expected-p.actual))),trialMae:mean(day.observations.map(p=>Math.abs(p.expected*factor-p.actual)))});
  }
  past.push(day);
 }
 return {mode:'影子试验，未修改线上预期',minimumTrainingDays:3,trials};
}
export function buildReview(history){
 const days=[],errors=[];
 for(const f of Object.values(history.forecasts))if(history.results[f.date]){
  try{days.push(reviewDay(f,history.results[f.date]));}catch(e){errors.push(f.date+': '+e.message);}
 }
 days.sort((a,b)=>a.date.localeCompare(b.date));
 const cohorts=[...new Set(days.map(d=>d.version))].sort().map(version=>{
  const sample=days.filter(d=>d.version===version),obs=sample.flatMap(d=>d.observations);
  const ownership=obs.filter(p=>Number.isFinite(p.measuredOwnership)&&Number.isFinite(p.ownership));
  const compared=['model','mean','predictedHot','actualHot','tilt5','tilt10','carryGuard'];
  const trendTracking=[...new Set(obs.map(p=>p.trendStatus).filter(Boolean))].map(status=>{
   const a=obs.filter(p=>p.trendStatus===status),dates=sample.filter(d=>d.observations.some(p=>p.trendStatus===status)).map(d=>d.date);
   return {status,n:a.length,days:dates.length,dates,meanNextGap:mean(a.map(p=>p.actual-p.energy)),nextHitRate:mean(a.map(p=>Number(p.actual>p.energy))),dnp:a.filter(p=>p.actualMinutes===0).length};
  });
  return {version,days:sample.length,dates:sample.map(d=>d.date),metrics:metrics(obs),comparisons:Object.fromEntries(compared.map(k=>[k,pairedComparison(sample,k)])),comparisonsWithMean:Object.fromEntries(compared.map(k=>[k,pairedComparison(sample,k,'mean')])),trendTracking,ownership:{n:ownership.length,mae:mean(ownership.map(p=>Math.abs(p.ownership-p.measuredOwnership))),scope:'仅公开HOT5，存在截断偏差；未上榜不是0%'},calibration:rollingCalibration(sample),largestMisses:obs.map(p=>({...p,absoluteError:Math.abs(p.error)})).sort((a,b)=>b.absoluteError-a.absoluteError).slice(0,12)};
 });
 return {schemaVersion:1,generatedAt:new Date().toISOString(),sourceAttemptedAt:history.attemptedAt,resultLatestAt:days.map(d=>d.resultAt).sort().at(-1)||null,errors:[...(history.errors||[]),...errors],pendingDates:Object.values(history.forecasts).filter(f=>!history.results[f.date]).map(f=>f.date).sort(),cohorts,days,ranking:{available:false,reason:'未取得每日排行榜及完整参赛阵容，不能报告真实名次、淘汰率或排名上涨概率'},rules:{budget:150,players:5,positions:'3+2',cap:'min(实际积分, 赛前预期+1.645×赛前标准差)',prices:'采用各自留存快照的能量，不能声称均为锁定时最终价格',actualOwnership:'赛后公开HOT5，只作事后对照，不能当作赛前已知策略',sample:'仅纳入有赛前留存证据且已完赛的日期；缺失比赛日不补造预测'}};
}
