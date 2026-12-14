// @ts-nocheck
import {useMemo} from 'react';
import {CN,optimize} from '../lib/nba/model.mjs';
import {matchupProfile} from '../lib/nba/matchups.mjs';
import {playerRankScore,rosterKey} from '../lib/nba/ranking.mjs';
import {RankSummary} from './RecommendationRanking';
import './recommendations.css';

const points = total => total.toFixed(1);
const sum = (players,key) => players.reduce((total,player) => total+player[key],0);

export function PlayerActions({player,locked,excluded,onLock,onExclude}) {
 const isLocked = locked.includes(player.id);
 const isExcluded = excluded.includes(player.id);
 return <div className="button-row player-actions">
  <button className="small" type="button" aria-label={`${isLocked?'解锁':'锁定'}${player.name}`}
   aria-pressed={isLocked} disabled={!isLocked&&(!player.eligible||locked.length>=5)} onClick={()=>onLock(player.id)}>
   {isLocked?'解锁':'锁定'}
  </button>
  <button className="small" type="button" aria-label={`${isExcluded?'恢复':'排除'}${player.name}`}
   aria-pressed={isExcluded} onClick={()=>onExclude(player.id)}>{isExcluded?'恢复':'排除'}</button>
 </div>;
}

function Card({player,Photo,onPlayer,actions,defense}) {
 return <article className="player-card recommendation-card">
  <button type="button" className="recommendation-player" aria-label={`查看${player.name}详情`} onClick={()=>onPlayer(player)}>
   <div className="position"><span>{player.position==='front'?'前场':'后场'} · {CN[player.team]}</span><span>{player.energy} 能量</span></div>
   <span className="roster-portrait"><Photo p={player}/></span>
   <h3>{player.name}</h3>
   <div className="projected"><strong>{points(player.expected)}</strong><small>预期积分</small></div>
   <div className="card-bottom"><span>对{CN[player.opponent]}</span><span>选人评分 {points(playerRankScore(player,defense).score)}</span></div>
   {player.injuryOpportunity?.points>=1&&<small className="subtle value">伤停机会 +{points(player.injuryOpportunity.points)} 分</small>}
  </button>
  <PlayerActions player={player} {...actions}/>
 </article>;
}

function PreferenceList({label,players,action,onChange}) {
 return <div className="preference-list">
  <strong>{label} <span className="subtle">{players.length}</span></strong>
  {players.length>0?<ul>{players.map(player=><li key={player.id}>
   <span>{player.name}</span>
   <button type="button" className="small" aria-label={`${action}${player.name}`} onClick={()=>onChange(player.id)}>{action}</button>
  </li>)}</ul>:<span className="subtle">暂无</span>}
 </div>;
}

export default function Recommendations({model,lineup,defense,effectiveExcluded,avoidB2B,setAvoidB2B,actions,onReset,onPlayer,Photo,rank,pending,failed}) {
 const {locked,excluded,onLock,onExclude} = actions;
 const constrained = effectiveExcluded.length>0 || locked.length>0;
 const alternatives = useMemo(()=>{
  const options = {lock:locked,exclude:effectiveExcluded};
  const rosters = new Map();
  const primary = rosterKey(lineup);
  function add(label,players) {
   if(players.length!==5)return;
   const key = rosterKey(players);
   if(!rosters.has(key))rosters.set(key,{key,players,labels:[]});
   rosters.get(key).labels.push(label);
  }
  const fromIds = ids => (ids||[]).map(id=>model.rows.find(p=>p.id===id)).filter(Boolean);
  add('预期最高',optimize(model.rows,options));
  add('稳健',optimize(model.rows,{...options,mode:'steady'}));
  if(defense&&defense.status!=='stale'){
   const scores = Object.fromEntries(model.rows.map(p=>[p.id,p.expected+matchupProfile(p,defense).preference]));
   add('对位优先',optimize(model.rows,{...options,scores}));
  }
  add('差异化',rank?.alternatives?fromIds(rank.alternatives.differential):optimize(model.rows,{...options,mode:'differential'}));
  if(!constrained&&model.survival?.lineup?.length){
   add('大逃杀模拟',model.survival.lineup.map(id=>model.rows.find(p=>p.id===id)).filter(Boolean));
  }
  return {same:rosters.get(primary)?.labels||[],different:[...rosters.values()].filter(r=>r.key!==primary)};
 },[model,lineup,locked,effectiveExcluded,defense,constrained,rank]);
 const byId = new Map(model.rows.map(p=>[p.id,p]));
 const total = sum(lineup,'expected');
 const energy = sum(lineup,'energy');
 return <section className="panel section recommendations">
  <div className="section-head recommendations-heading">
   <h2>推荐阵容</h2>
   <div className="toolbar">
    <label className="risk-filter"><input type="checkbox" checked={avoidB2B} onChange={e=>setAvoidB2B(e.target.checked)}/>规避未确认背靠背</label>
   </div>
  </div>
  <div className="summary-numbers" aria-live="polite">
   <span>{rank?.field?'冲排名 · 预期积分':'预期最高'}<strong className="accent">{lineup.length?points(total):'—'}</strong></span>
   <span>已用能量<strong>{lineup.length?energy:'—'}<small className="subtle"> /150</small></strong></span>
   <RankSummary players={lineup} rank={rank}/>
  </div>
  {lineup.length===5?<div className="lineup">
   {[...lineup].sort((a,b)=>b.position.localeCompare(a.position)||b.expected-a.expected).map(player=><Card key={player.id} player={player} Photo={Photo} onPlayer={onPlayer} actions={actions} defense={defense}/>)}
  </div>:<p className="empty" role="status">当前限制下无法组成合法阵容。请调整锁定、排除或背靠背筛选。</p>}
  {pending&&<p className="section-note" role="status">正在计算冲排名阵容…</p>}
  {failed&&<p className="section-note" role="status">排名情景暂不可用。</p>}
  {lineup.length===5&&alternatives.same.length>0&&<p className="section-note">{alternatives.same.join('、')}与首选相同</p>}
  {alternatives.different.map(({key,players,labels})=><section className="alternative-roster" key={key}>
   <div className="section-head"><h3>{labels.join(' / ')}</h3><span className="subtle">{points(sum(players,'expected'))} 分 · {sum(players,'energy')} 能量</span><RankSummary players={players} rank={rank} showWin={labels.includes('差异化')}/></div>
   <div className="lineup alternative-players">{[...players].sort((a,b)=>b.position.localeCompare(a.position)||b.expected-a.expected).map(player=>
    <div className="alternative-player" key={player.id}>
     <button className="text" type="button" onClick={()=>onPlayer(player)}>
      <span className="roster-portrait"><Photo p={player}/></span>
      <span>{player.name}</span>
     </button>
     <small className="subtle">{player.position==='front'?'前':'后'} · {player.energy} 能量 · {points(player.expected)} 分{player.injuryOpportunity?.points>=1&&<span className="value"> · 伤停 +{points(player.injuryOpportunity.points)}</span>}</small>
     <PlayerActions player={player} {...actions}/>
    </div>
   )}</div>
  </section>)}
  <section className="recommendation-preferences" aria-labelledby="recommendation-preferences-title">
   <div className="section-head">
    <h3 id="recommendation-preferences-title">锁定与排除</h3>
    {(locked.length>0||excluded.length>0)&&<button className="small" type="button" onClick={onReset}>清空全部</button>}
   </div>
   <div className="two-col">
    <PreferenceList label="已锁定" players={locked.map(id=>byId.get(id)).filter(Boolean)} action="解锁" onChange={onLock}/>
    <PreferenceList label="已排除" players={excluded.map(id=>byId.get(id)).filter(Boolean)} action="恢复" onChange={onExclude}/>
   </div>
  </section>
  <details className="method"><summary>排名与选人评分口径</summary>
   <p>阵容排名评分＝70%×进入前7比例＋30%×平均超越对手比例，换算为百分制。对手样本由不同热度的合法阵容组成，模拟35人，同分均分。候选选择与展示使用独立抽样。</p>
   <p>差异化阵容在距最高预期10分以内的候选中，优先考虑拿第1的情景比例。</p>
   <p>选人评分由预期分减能量、热门价值保护、低持有的可用上限和小幅对位加权组成。热门保护只给预期高于身价的球员。评分用于比较价值，阵容按模拟排名评估。持有率和名次是模型情景。</p>
  </details>
  {!constrained&&model.survival?.validation&&<details className="method">
   <summary>大逃杀模拟口径</summary>
   <p>按30–40人、每天淘汰4人计算。模拟组合最不利情景淘汰率 {(model.survival.validation.worst*100).toFixed(1)}%。样本尚未用真实联赛名次校准。</p>
  </details>}
  {constrained&&model.survival?.validation&&<p className="section-note">当前限制下暂无大逃杀模拟结果。</p>}
 </section>;
}
