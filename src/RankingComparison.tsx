// @ts-nocheck
import {useEffect,useMemo,useState} from 'react';
import {defaultComparison,playerRankScore,rosterKey} from '../lib/nba/ranking.mjs';
import Select from './Select';

export function useRankings(model,excluded,locked,pair){
 const key = JSON.stringify([model.date,model.meta.fetchedAt,excluded,locked,pair]);
 const [state,setState] = useState(null);
 const hasMatchingPair = (model.ranking?.comparison?.map(entry=>entry.id).join(',')||'')===pair.join(',');
 const stored = !excluded.length&&!locked.length&&hasMatchingPair?model.ranking:null;
 useEffect(()=>{
  if(stored)return;
  const worker = new Worker(new URL('./ranking.worker.js',import.meta.url),{type:'module'});
  worker.onmessage = ({data})=>setState({key,...data});
  worker.onerror = ()=>setState({key,error:true});
  worker.postMessage({model,options:{exclude:excluded,lock:locked,pair}});
  return ()=>worker.terminate();
 },[model,key,stored,excluded,locked,pair]);
 const current = state?.key===key?state:null;
 return {rank:stored||current?.result||null,pending:!stored&&!current,failed:current?.error};
}

export function useComparisonPair(model){
 const fallback = useMemo(()=>defaultComparison(model.rows),[model.rows]);
 const [selection,setSelection] = useState(null);
 const pair = selection?.date===model.date&&selection.ids.every(id=>model.rows.some(p=>p.id===id&&p.eligible))?selection.ids:fallback;
 return [pair,ids=>setSelection({date:model.date,ids})];
}

const pct = n => Number.isFinite(n)?`${Math.round(n*100)}%`:'—';
const number = n => Number.isFinite(n)?n.toFixed(1):'—';

export function RankSummary({players,rank,showWin=false}){
 const metric = rank?.metrics[rosterKey(players)];
 if(!metric)return null;
 return <span className="subtle">排名评分 {number(metric.score)} · 前{rank.top}情景 {pct(metric.top)}{showWin&&` · 第1情景 ${pct(metric.win)}`}</span>;
}

export default function RankingComparison({model,defense,pair,setPair,rank,pending,onPlayer}){
 const choices = model.rows.filter(p=>p.eligible);
 const byId = new Map(choices.map(p=>[p.id,p]));
 const first = byId.get(pair[0]);
 const second = byId.get(pair[1]);
 if(!first||!second)return null;
 const results = rank?.comparison||[];
 return <details className="method section rank-comparison" open={pair.includes('1630567')&&pair.includes('1630532')?true:undefined}>
  <summary>同价球员比较 · {first.name} / {second.name}</summary>
  <div className="filter-row">
   {pair.map((id,i)=><Select key={i} aria-label={`比较球员 ${i+1}`} value={id} onChange={e=>setPair(pair.map((value,j)=>j===i?e.target.value:value))}>
    {choices.filter(p=>p.id!==pair[1-i]).map(p=><option key={p.id} value={p.id}>{`${p.name} · ${p.energy} 能量`}</option>)}
   </Select>)}
  </div>
  {pending&&<p className="section-note" role="status">正在比较两套阵容…</p>}
  {!pending&&results.length<2&&<p className="section-note">当前条件下至少一方无法组成可比较的阵容。</p>}
  <div className="two-col">
   {[first,second].map(player=>{
    const score = playerRankScore(player,defense);
    const result = results.find(entry=>entry.id===player.id);
    return <div className="comparison-side" key={player.id}>
     <h3><button className="text" onClick={()=>onPlayer(player)}>{player.name}</button></h3>
     <p>{player.energy} 能量 · 预期 {number(player.expected)} 分 · 预估持有 {pct(score.ownership)}</p>
     <p>选人评分 {number(score.score)} · 超价 {number(score.surplus)} · 热门保护 {number(score.cover)} · 差异上限 {number(score.leverage)}</p>
     {result&&<><p>含该球员的组合 · 排名评分 {number(result.score)} · 前{rank.top}情景 {pct(result.top)}</p>
      <p className="section-note">{result.lineup.map(id=>byId.get(id)?.name).filter(Boolean).join('、')}</p></>}
    </div>;
   })}
  </div>
  {rank?.counterfactuals?.length>0&&<div className="table-wrap"><table className="mini-table rank-stress">
   <thead><tr><th>持有率情景</th><th>选{first.name} · 前{rank.top}</th><th>选{second.name} · 前{rank.top}</th></tr></thead>
   <tbody>{rank.counterfactuals.map(field=><tr key={field.id}><td>{byId.get(field.id)?.name}持有率升至 {pct(field.ownership)}</td>
    {pair.map(id=><td key={id}>{pct(field.results.find(result=>result.id===id)?.top)}</td>)}</tr>)}</tbody>
  </table></div>}
 </details>;
}
