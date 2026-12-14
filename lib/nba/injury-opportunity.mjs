import {playerDvpPositions} from './dvp.mjs';
import {recencyWeights} from './forecast.mjs';

const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const day = log => log.dateCN || log.date;
const sum = values => values.reduce((total,value) => total+value,0);
const mean = values => values.length ? sum(values)/values.length : 0;
const numeric = value => Number.isFinite(value) ? value : 0;
// Use box scores as a proxy for possessions used and playmaking.
const finishes = log => numeric(log.fga)+.44*numeric(log.fta)+numeric(log.turnovers);
const assists = log => numeric(log.assists);
const weighted = (logs,weights,stat) => sum(logs.map((log,i) => stat(log)*weights[i]));

function teamHistory(player,logs,games,date) {
 const byDate = new Map(logs.map(log => [day(log),log]));
 const appearances = new Map();
 const identified = [];
 for(const game of games){
  const log = byDate.get(game.date);
  if(log && (log.opp!==game.opponent || log.home!==game.home))break;
  if(log)appearances.set(game.date,log);
  identified.push(game.date);
 }
 const played = [...appearances.values()];
 const oldest = day(played.at(-1)||{});
 const hasCompleteLogs = logs.length >= player.gamesPlayed || logs.length >= 24;
 // Dates before the first verified game with this team can predate a trade.
 const covered = new Set(hasCompleteLogs ? identified.filter(date => date>=oldest) : []);
 const recent = played.slice(0,12);
 const weights = recencyWeights(recent,date,14);
 const minutes = weighted(recent,weights,log=>log.min);
 const attempts = weighted(recent,weights,finishes);
 const creation = weighted(recent,weights,assists);
 const officialUsage = player.usage;
 const usage = minutes ? attempts/minutes*36 : 0;
 const netPoints = weighted(recent,weights,log=>numeric(log.points)-numeric(log.turnovers));
 return {
  played,appearances,covered,positions:playerDvpPositions(player),
  minutes:sum(weights)?minutes/sum(weights):0,
  finishes36:usage,
  usage:officialUsage>=5&&officialUsage<=45 ? .75*usage+.25*officialUsage*.75 : usage,
  assists36:minutes?creation/minutes*36:0,
  conversion:clamp((netPoints+20*.85)/(attempts+20),.55,1.15)
 };
}

function observedRole(baselineLogs,recipient,donor,date){
 const withPlayer=[],withoutPlayer=[];
 for(const game of recipient.played){
  const key=day(game);
  if(donor.appearances.has(key))withPlayer.push(game);
  else if(donor.covered.has(key))withoutPlayer.push(game);
 }
 const absorbed = halfLife => {
  const weights = recencyWeights(baselineLogs,date,halfLife);
  const total = sum(weights);
  return total ? sum(baselineLogs.map((log,i) => {
   const key = day(log);
   return recipient.appearances.has(key)&&donor.covered.has(key)&&!donor.appearances.has(key)?weights[i]:0;
  }))/total : 0;
 };
 const confidence = Math.min(1,Math.min(withPlayer.length,withoutPlayer.length)/6);
 const split = (stat,scale) => {
  if(withPlayer.length<2 || withoutPlayer.length<2)return 1;
  const delta = mean(withoutPlayer.map(stat))-mean(withPlayer.map(stat));
  return 1+confidence*clamp(delta/scale,-.65,1);
 };
 return {minutes:absorbed(7),offense:absorbed(14),withGames:withPlayer.length,withoutGames:withoutPlayer.length,
  minuteFit:split(log=>log.min,5),usageFit:split(log=>36*finishes(log)/log.min,4),assistFit:split(log=>36*assists(log)/log.min,2)};
}

function distribute(pool,candidates,weight,cap,apply){
 const eligible = candidates.filter(candidate => weight(candidate)>0 && cap(candidate)>0);
 const total = sum(eligible.map(weight));
 if(total<=0 || pool<=0)return;
 for(const candidate of eligible)apply(candidate,Math.min(cap(candidate),pool*weight(candidate)/total));
}

export function injuryOpportunities(rows,logs,teamGames,date){
 const adjustments = new Map();
 for(const [team,games] of teamGames){
  const roster = rows.filter(player=>player.team===team);
  const absent = roster.filter(player=>player.injuriesFresh && ['out','doubtful','questionable'].includes(player.status.key) &&
   (!player.status.t || [player.team,player.teamName].includes(player.status.t)))
   .sort((a,b)=>a.injuryAvailability-b.injuryAvailability || b.minutes-a.minutes);
  if(!absent.length)continue;
  const history = new Map(roster.map(player=>[player.id,teamHistory(player,logs.get(player.id)||[],games,date)]));
  for(const player of absent){
   const probability = 1-player.injuryAvailability;
   const donor = history.get(player.id);
   if(probability<=0 || donor.played.length<3 || !games.slice(0,6).some(game=>donor.appearances.has(game.date)))continue;
   if(donor.minutes<24 && (donor.minutes<20 || (donor.usage<20 && donor.assists36<5)))continue;

   const candidates = roster.filter(teammate=>teammate.id!==player.id && teammate.eligible && teammate.projectedMinutes>=12 && teammate.expected>0)
    .map(p=>{
     const role = history.get(p.id);
     const evidence = observedRole(logs.get(p.id)||[],role,donor,date);
     const overlap = role.positions.some(position=>donor.positions.includes(position));
     const compatibility = overlap ? 1 : p.position===player.position ? .50 : .20;
     const baseMinutes = p.minutes*(p.rotation?.minuteFactor??1);
     const used = adjustments.get(p.id)||{minutes:0,finishes:0,assists:0,points:0,variance:0,sources:[]};
     const missingMinutes = Math.max(0,probability-evidence.minutes);
     const missingOffense = Math.max(0,probability-evidence.offense);
     return {p,role,evidence,used,missingMinutes,missingOffense,compatibility,baseMinutes,minutes:0,finishes:0,assists:0};
    }).filter(candidate=>candidate.role.played.length>=3);

   // Allocate finite team pools. Shooting and creation opportunities include
   // the work generated by the extra minutes, so subtract that work first.
   const finishVolume = donor.minutes*donor.finishes36/36;
   const assistVolume = donor.minutes*donor.assists36/36;
   distribute(donor.minutes*.34,candidates,
    c=>c.compatibility**2*c.evidence.minuteFit*Math.min(c.baseMinutes,26),
    c=>Math.min(7-c.used.minutes,38-c.baseMinutes-c.used.minutes),
    (c,minutes)=>{c.minutes=minutes*c.missingMinutes;});
   distribute(finishVolume*.58-sum(candidates.map(c=>c.minutes*c.role.finishes36/36)),candidates,
    c=>Math.max(0,c.role.usage-11)**1.5*(.7+.3*c.compatibility)*c.evidence.usageFit,
    c=>Math.min(5-c.used.finishes,1+c.role.finishes36*c.baseMinutes/144),
    (c,count)=>{c.finishes=count*c.missingOffense;});
   distribute(assistVolume*.68-sum(candidates.map(c=>c.minutes*c.role.assists36/36)),candidates,
    c=>Math.max(0,c.role.assists36-1.4)**2*c.evidence.assistFit,
    c=>2.5-c.used.assists,
    (c,count)=>{c.assists=count*c.missingOffense;});

   for(const c of candidates){
    const {p,role,used,minutes,evidence} = c;
    const minutePoints = p.expected/p.projectedMinutes*minutes;
    const ratePoints = p.availability*(c.finishes*role.conversion+c.assists*1.35)*p.factors.pace*p.factors.defense;
    const fullPoints = minutePoints+ratePoints;
    const points = Math.min(fullPoints,Math.max(0,Math.min(10,.32*p.expected)-used.points));
    if(points<.05)continue;
    const scale = points/fullPoints;
    used.minutes+=minutes*scale;
    used.finishes+=c.finishes*scale;
    used.assists+=c.assists*scale;
    used.points+=points;
    used.variance+=points**2*(.25**2+(1-probability)/probability);
    used.sources.push({id:player.id,name:player.name,status:player.status.key,probability,points,withGames:evidence.withGames,withoutGames:evidence.withoutGames});
    adjustments.set(p.id,used);
   }
  }
 }
 return adjustments;
}
