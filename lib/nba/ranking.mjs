import {generator,normal} from './forecast.mjs';
import {scoreSampler} from './survival.mjs';
import {matchupProfile} from './matchups.mjs';
import {optimize} from './model.mjs';

export const rosterKey = ids => ids.map(item=>typeof item==='object'?item.id:item).sort().join(',');
const average = values => values.reduce((sum,value)=>sum+value,0)/values.length;
const FIELD = 35;
const TOP = 7;

export function defaultComparison(rows) {
 const eligible = rows.filter(player=>player.eligible);
 const example = ['1630567','1630532'];
 if(example.every(id=>eligible.some(player=>player.id===id)))return example;
 const first = eligible[0];
 const second = first&&eligible.filter(player=>player.id!==first.id&&player.position===first.position)
  .sort((a,b)=>Math.abs(a.energy-first.energy)-Math.abs(b.energy-first.energy)||b.expected-a.expected)[0];
 return second?[first.id,second.id]:[];
}

export function playerRankScore(player,defense) {
 const ownership = (player.predictedOwnership??0)/100;
 const available = player.availability??1;
 const surplus = player.expected-player.energy;
 const conditionalMean = available?player.expected/available:0;
 const upside = Math.sqrt(Math.max(0,((player.sd??0)**2-available*(1-available)*conditionalMean**2)/(available||1)));
 const cover = .30*ownership*Math.max(0,surplus);
 const leverage = .28*(1-ownership)*available*upside;
 const matchup = matchupProfile(player,defense).preference;
 return {score:surplus+cover+leverage+matchup, surplus,cover,leverage,matchup,ownership};
}

// Simulated recommendations are judged against legal opponent rosters.
// All managers share the same player outcome in each trial.
export function rankLineups(model,defense,{exclude=[],lock=[],pair=[],screen=180,validation=850}={}) {
 const rows = model.rows.filter(player=>player.eligible);
 const byId = new Map(rows.map(player=>[player.id,player]));
 const index = new Map(rows.map((player,i)=>[player.id,i]));
 const draw = scoreSampler(rows);
 const profiles = (model.ownership?.profiles||[]).map(profile=>({
  label:`热度 ${profile.attention}`,
  portfolios:profile.portfolios.filter(ids=>ids.length===5&&ids.every(id=>index.has(id)))
 })).filter(profile=>profile.portfolios.length);
 const options = {exclude,lock};
 const mean = optimize(rows,options);
 if (!profiles.length||mean.length!==5)return {lineup:mean.map(player=>player.id),metrics:{}};

 const candidates = new Map();
 function add(players) {
  if(players.length!==5||!players.every(Boolean)||exclude.some(id=>players.some(p=>p.id===id))||lock.some(id=>!players.some(p=>p.id===id)))return;
  candidates.set(rosterKey(players),players);
 }
 const scores = new Map(rows.map(p=>[p.id,playerRankScore(p,defense)]));
 const matchup = optimize(rows,{...options,scores:Object.fromEntries(rows.map(p=>[p.id,p.expected+scores.get(p.id).matchup]))});
 const steady = optimize(rows,{...options,mode:'steady'});
 const upsideScores = Object.fromEntries(rows.map(p=>[p.id,p.expected+2*scores.get(p.id).leverage+scores.get(p.id).matchup]));
 const upside = optimize(rows,{...options,scores:upsideScores});
 const survival = !exclude.length&&!lock.length&&model.survival?.lineup?.map(id=>byId.get(id));
 for(const roster of [mean,steady,matchup,upside,survival||[]])add(roster);
 for(const profile of profiles)for(const ids of profile.portfolios)add(ids.map(id=>byId.get(id)));
 const random = generator(11788);
 for(let i=0;i<24;i++){
  const lean = i/23;
  add(optimize(rows,{...options,scores:Object.fromEntries(rows.map(p=>{
   const s = scores.get(p.id);
   return [p.id,p.expected+s.matchup+lean*2*s.leverage+(1-lean)*s.cover+normal(random)*p.sd*.16];
  }))}));
 }
 const compared = pair.map(id=>byId.get(id)).filter(Boolean).map(p=>{
  const forced = {exclude:[...new Set([...exclude,...pair.filter(id=>id!==p.id)])],lock:[...new Set([...lock,p.id])]};
  const roster = optimize(rows,forced);
  return {id:p.id,roster};
 }).filter(entry=>entry.roster.length===5);
 for(const {roster} of compared)add(roster);

 function simulate(rosters,trials,seed,fields=profiles) {
  const random = generator(seed);
  const encoded = rosters.map(roster=>roster.map(player=>index.get(player.id)));
  return fields.map(field=>{
   const pool = field.portfolios.map(ids=>ids.map(id=>index.get(id)));
   const totals = rosters.map(()=>({beat:0,top:0,win:0}));
   for(let i=0;i<trials;i++){
    const points = draw(random);
    const total = ids => ids.reduce((sum,id)=>sum+points[id],0);
    const opposing = Array.from({length:FIELD-1},()=>total(pool[Math.floor(random()*pool.length)]));
    for(let j=0;j<rosters.length;j++){
     const score = total(encoded[j]);
     let better=0,tied=0;
     for(const value of opposing){
      if(value>score+1e-7)better++;
      else if(Math.abs(value-score)<=1e-7)tied++;
     }
     totals[j].beat+=(FIELD-1-better-.5*tied)/(FIELD-1);
     totals[j].top+=Math.min(1,Math.max(0,(TOP-better)/(tied+1)));
     if(!better)totals[j].win+=1/(1+tied);
    }
   }
   return totals.map(({beat,top,win})=>({beat:beat/trials,top:top/trials,win:win/trials}));
  });
 }
 function summarize(results,i) {
  const beat=average(results.map(field=>field[i].beat));
  const top=average(results.map(field=>field[i].top));
  const win=average(results.map(field=>field[i].win));
  return {beat,top,win,score:100*(.7*top+.3*beat)};
 }
 const all = [...candidates.values()];
 const screening = simulate(all,screen,231147);
 const screened = all.map((roster,i)=>({roster,...summarize(screening,i)})).sort((a,b)=>b.score-a.score);
 const finalists = [...new Map([...screened.slice(0,8).map(entry=>entry.roster),mean].map(roster=>[rosterKey(roster),roster])).values()];
 const selection = simulate(finalists,validation,123227);
 const winner = finalists.map((roster,i)=>({roster,...summarize(selection,i)})).sort((a,b)=>b.score-a.score)[0].roster;
 const winnerIds = new Set(winner.map(p=>p.id));
 const ceiling = roster=>roster.reduce((sum,p)=>sum+upsideScores[p.id],0);
 const meanTotal = mean.reduce((sum,p)=>sum+p.expected,0);
 const breakout = new Map(all.map(roster=>[rosterKey(roster),roster]));
 const unlocked = winner.filter(p=>!lock.includes(p.id));
 for(const player of unlocked){
  const roster = optimize(rows,{...options,exclude:[...exclude,player.id],scores:upsideScores});
  if(roster.length===5)breakout.set(rosterKey(roster),roster);
 }
 const differentiated = [...breakout.values()].filter(roster=>roster.some(p=>!winnerIds.has(p.id))&&
  roster.reduce((sum,p)=>sum+p.expected,0)>=meanTotal-10)
  .sort((a,b)=>ceiling(b)-ceiling(a)).slice(0,8);
 const breakoutTrial = differentiated.length?simulate(differentiated,validation,683724):[];
 const differential = differentiated.map((roster,i)=>({roster,...summarize(breakoutTrial,i)}))
  .sort((a,b)=>b.win-a.win||b.top-a.top||ceiling(b.roster)-ceiling(a.roster))[0]?.roster||[];
 const audit = [...new Map([winner,mean,steady,matchup,differential,survival||[],...compared.map(entry=>entry.roster)]
  .filter(roster=>roster.length===5).map(roster=>[rosterKey(roster),roster])).values()];
 const result = simulate(audit,validation,635821);
 const metrics = Object.fromEntries(audit.map((roster,i)=>[rosterKey(roster),summarize(result,i)]));
 const counterfactuals = compared.length===2&&compared[0].id!==compared[1].id?compared.map(({id})=>{
  const field = profiles.flatMap(profile=>profile.portfolios);
  const copies = field.filter(ids=>ids.includes(id));
  const popularity = copies.length/field.length;
  // Increase ownership of the chosen player by mixing legal rosters that
  // include him, with a legal forced roster if the estimated sample has none.
  const concentration = copies.length?copies:[compared.find(entry=>entry.id===id).roster.map(p=>p.id)];
  const added = Math.round(field.length*.5);
  const mixed = [...field,...Array.from({length:added},(_,i)=>concentration[i%concentration.length])];
  const stress = simulate(compared.map(entry=>entry.roster),validation,635821,[{portfolios:mixed}]);
  return {id,ownership:(popularity*field.length+added)/mixed.length,results:compared.map((entry,i)=>({id:entry.id,...summarize(stress,i)}))};
 }):[];
 return {
  lineup:winner.map(p=>p.id),metrics,field:FIELD,top:TOP,
  alternatives:{mean:mean.map(p=>p.id),steady:steady.map(p=>p.id),matchup:matchup.map(p=>p.id),differential:differential.map(p=>p.id)},
  comparison:compared.map(({id,roster})=>({id,lineup:roster.map(p=>p.id),...metrics[rosterKey(roster)]})),
  counterfactuals
 };
}
