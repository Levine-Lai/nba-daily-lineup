import {moments,recencyWeights} from './forecast.mjs';

export const trendConfig={version:1,windows:[3,5,10],priorGames:3,halfLifeDays:14,minEdge:3,minRelativeEdge:.15,minMinutes:18,maxIdleDays:7,minSpanLimitDays:14,maxSpanDays:28};
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const fields=['points','rebounds','assists','steals','blocks','turnovers'];
const fp=g=>fields.every(k=>Number.isFinite(g[k]))?fields.reduce((s,k,i)=>s+g[k]*[1,1.2,1.5,3,3,-1][i],0):Number.isFinite(g.fantasy)?g.fantasy:null;
const days=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
function cleanLogs(logs,date,season,observedDate){
 const unique=new Map();
 for(const g of logs||[]){
  const d=g.dateCN||g.date;
  if(!d||!Number.isFinite(Date.parse(d))||d>=date||d>observedDate||g.seasonType!=='regular'||(season&&g.seasonLabel!==season)||!Number.isFinite(+g.min)||+g.min<=0||fp(g)===null)continue;
  const id=g.id||`${d}:${g.opp}`;
  if(!unique.has(id))unique.set(id,{...g,day:d,min:+g.min,fp:fp(g)});
 }
 return [...unique.values()].sort((a,b)=>b.day.localeCompare(a.day));
}
function describe(a){
 const minutes=mean(a.map(g=>g.min)),score=mean(a.map(g=>g.fp));
 return {count:a.length,mean:score,minutes,rate:minutes?score/minutes:null};
}
function oneWindow(p,logs,date,n,windows){
 const a=logs.slice(0,n),older=logs.slice(n,n*2),recent=describe(a),previous=describe(older),count=a.length;
 const energy=Number.isFinite(p.energy)&&p.energy>0?p.energy:null;
 if(!count||energy===null)return {window:n,count,status:'样本不足',rankScore:null,flags:[]};
 const values=a.map(g=>g.fp),weights=recencyWeights(a,date,trendConfig.halfLifeDays),stats=moments(values,weights);
 const priceGap=recent.mean-energy,weightedGap=stats.mean-energy;
 // Shrink the excess towards the price, rather than towards another estimate
 // that has already used the same recent games. These are screening scores,
 // not calibrated posterior probabilities or next-game confidence intervals.
 const minutesScale=previous.minutes?recent.minutes/previous.minutes:1;
 const priorVariance=older.length>=3?moments(older.map(g=>g.fp),older.map(()=>1)).variance*minutesScale**2:Math.max(8,energy*.35)**2;
 const variance=Math.max(64,(stats.effectiveN*stats.variance+3*priorVariance)/(stats.effectiveN+3));
 const shrunkGap=weightedGap*stats.effectiveN/(stats.effectiveN+3),se=Math.sqrt(variance/(stats.effectiveN+3));
 const conservativeGap=shrunkGap-se,upperGap=shrunkGap+se;
 const best=Math.max(...values),worst=Math.min(...values);
 const withoutBest=count>1?(values.reduce((s,x)=>s+x,0)-best)/(count-1)-energy:null;
 const withoutWorst=count>1?(values.reduce((s,x)=>s+x,0)-worst)/(count-1)-energy:null;
 const overCount=values.filter(x=>x>energy).length,hitRate=overCount/count;
 const spanDays=days(a[0].day,a.at(-1).day),idleDays=days(date,a[0].day),spanLimit=Math.min(28,Math.max(14,n*3)),stale=idleDays>7||spanDays>spanLimit;
 const minutesDelta=previous.count>=3?recent.minutes-previous.minutes:null;
 const rateDelta=previous.count>=3?recent.rate-previous.rate:null;
 // Exact descriptive identity: score change = minutes effect + rate effect.
 // It describes what changed, not the tactical/injury cause of the change.
 const minutesEffect=minutesDelta===null?null:minutesDelta*previous.rate;
 const rateEffect=rateDelta===null?null:recent.minutes*rateDelta;
 const flags=[];
 if(count<n)flags.push(`仅${count}/${n}次出场`);
 if(stale)flags.push(idleDays>7?'近期缺少出场':'样本跨度较长');
 if(!p.injuriesFresh||p.status?.carry)flags.push('伤病待确认');
 if(!p.eligible)flags.push('当前不可推荐');
 if(minutesDelta>=3)flags.push('分钟增加');
 if(minutesDelta!==null&&minutesDelta<=-3)flags.push('分钟减少');
 if(rateDelta!==null&&rateDelta>=.15)flags.push('每分钟产出提高');
 if(previous.count<3)flags.push('缺少前段对照');
 if(older.length>=3){
  const attempts=a.reduce((s,g)=>s+(g.tpa||0),0),made=a.reduce((s,g)=>s+(g.tpm||0),0);
  const priorAttempts=older.reduce((s,g)=>s+(g.tpa||0),0),priorMade=older.reduce((s,g)=>s+(g.tpm||0),0);
  if(attempts>=15&&priorAttempts>=15&&made/attempts-priorMade/priorAttempts>=.12)flags.push('三分手感升温');
  const stocks=x=>mean(x.map(g=>3*((g.steals||0)+(g.blocks||0))));
  if(stocks(a)-stocks(older)>=4)flags.push('抢断盖帽产出增加');
 }
 if(p.injuryBeneficiaries?.length)flags.push('新增伤停机会');
 const cutoff=Math.max(3,energy*.15),historyEnough=logs.length>=5&&count>=3;
 const confirm5=windows['5'].count>=5?windows['5'].mean-energy:null;
 const confirm3=windows['3'].count>=3?windows['3'].mean-energy:null;
 const confirm5Fresh=logs.length>=5&&days(logs[0].day,logs[4].day)<=15;
 let status='常规波动';
 if(count<3)status='样本不足';
 else if(stale)status='跨期样本';
 else if(priceGap>=cutoff){
  if(historyEnough&&confirm5Fresh&&conservativeGap>0&&withoutBest>0&&hitRate>=.6&&recent.minutes>=18&&confirm5>0&&confirm3>0)status='持续超价';
  else if(withoutBest<=0||hitRate<.6)status='爆分驱动';
  else status='升温待确认';
 }else if(priceGap<=-cutoff){
  if(historyEnough&&upperGap<0&&withoutWorst<0&&hitRate<=.4&&confirm5<0&&confirm3<0)status='近期低于身价';
  else status='回落待确认';
 }
 return {window:n,count,mean:recent.mean,weightedMean:stats.mean,minutes:recent.minutes,rate:recent.rate,sd:Math.sqrt(variance),priceGap,ratio:recent.mean/energy,overCount,hitRate,shrunkGap,se,conservativeGap,withoutBest,withoutWorst,effectiveN:stats.effectiveN,rankScore:count>=3&&!stale?conservativeGap/energy:null,spanDays,idleDays,firstDate:a[0].day,lastDate:a.at(-1).day,comparisonCount:previous.count,previousMean:previous.mean,previousMinutes:previous.minutes,minutesDelta,rateDelta,minutesEffect,rateEffect,status,flags};
}
export function playerTrends(p,logs,date,{season,observedAt}={}){
 if(!Number.isFinite(Date.parse(date)))throw Error('趋势比赛日无效');
 const observedDate=Number.isFinite(Date.parse(observedAt))?new Date(observedAt).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}):date;
 const referenceDate=observedDate<date?observedDate:date;
 const cleaned=cleanLogs(logs,date,season,referenceDate),windows=Object.fromEntries([3,5,10].map(n=>[n,describe(cleaned.slice(0,n))]));
 return {version:1,asOf:date,observedDate:referenceDate,scope:'常规赛实际出场；未出场不补0，需另看出场风险',windows:Object.fromEntries([3,5,10].map(n=>[n,oneWindow(p,cleaned,referenceDate,n,windows)]))};
}
