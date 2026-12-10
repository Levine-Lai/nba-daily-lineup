// @ts-nocheck
import {useEffect,useState} from 'react';
import {rosterKey} from '../lib/nba/ranking.mjs';

export function useRankings(model,excluded,locked){
 const key = JSON.stringify([model.date,model.meta.fetchedAt,excluded,locked]);
 const [state,setState] = useState(null);
 const stored = !excluded.length&&!locked.length?model.ranking:null;
 useEffect(()=>{
  if(stored)return;
  const worker = new Worker(new URL('./ranking.worker.js',import.meta.url),{type:'module'});
  worker.onmessage = ({data})=>setState({key,...data});
  worker.onerror = ()=>setState({key,error:true});
  worker.postMessage({model,options:{exclude:excluded,lock:locked}});
  return ()=>worker.terminate();
 },[model,key,stored,excluded,locked]);
 const current = state?.key===key?state:null;
 return {rank:stored||current?.result||null,pending:!stored&&!current,failed:current?.error};
}

const pct = n => Number.isFinite(n)?`${Math.round(n*100)}%`:'—';
const number = n => Number.isFinite(n)?n.toFixed(1):'—';

export function RankSummary({players,rank,showWin=false}){
 const metric = rank?.metrics[rosterKey(players)];
 if(!metric)return null;
 return <span className="subtle">排名评分 {number(metric.score)} · 前{rank.top}情景 {pct(metric.top)}{showWin&&` · 第1情景 ${pct(metric.win)}`}</span>;
}
