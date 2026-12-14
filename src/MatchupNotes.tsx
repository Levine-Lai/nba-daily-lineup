// @ts-nocheck
import {useMemo} from 'react';
import {CN} from '../lib/nba/model.mjs';
import {DVP_POSITION_NAMES, DVP_METRICS, matchupCell} from '../lib/nba/dvp.mjs';
import {gameNotes} from '../lib/nba/matchups.mjs';
import './matchup-notes.css';

const fmt = value => Number.isFinite(value)?value.toFixed(1):'—';
const percent = value => `${Math.round(value*100)}%`;

function TeamNotes({side,defense,onPlayer}) {
 const {team,opponent,offense,offenseLevel,positions,watch,rotation} = side;
 return <section className="matchup-side">
  <h3>{CN[team]}</h3>
  <p>{offenseLevel?`${CN[team]}预估每百回合得 ${fmt(offense)} 分，${offenseLevel}。`:'暂无本场进攻效率数据。'}{' '}
   {positions.length?`${CN[opponent]}让对手的${positions.map(pos=>`${DVP_POSITION_NAMES[pos.position]}（+${percent(pos.delta)}）`).join('、')}打出高于同位置均值的BAO5积分。`
    :defense?'对手没有明显偏弱的位置。':'暂无可用的位置防守数据。'}
  </p>
  {watch.length>0&&<ul className="matchup-watch">{watch.map(({player,profile,form,positionEdge})=>{
   const position = profile.strongest?.position;
   const stat = positionEdge&&position?['points','rebounds','assists','steals','blocks']
    .map(metric=>({metric,...matchupCell(defense,opponent,position,metric)}))
    .filter(cell=>cell.delta>=.08).sort((a,b)=>b.delta-a.delta)[0]:null;
   return <li key={player.id}>
    <button className="text" onClick={()=>onPlayer(player)}>{player.name}</button>
    <span> · {player.energy} 能量 · 预期 {fmt(player.expected)} 分。</span>
    {player.injuryOpportunity?.points>=1&&<span> 受{player.injuryBeneficiaries.join('、')}的伤停情景影响，预期增加 {fmt(player.injuryOpportunity.points)} 分。</span>}
    {positionEdge&&position&&<span> {profile.broad||profile.positions.length>1?`登记 ${player.positionRaw}，${DVP_POSITION_NAMES[position]}对位可参考。`:`对应${DVP_POSITION_NAMES[position]}对位。`}
     {stat&&` 该位置的${DVP_METRICS[stat.metric].label}产出高于均值 ${percent(stat.delta)}。`}
    </span>}
    {form?.status==='持续超价'&&<span> 近{form.count}次出场均分 {fmt(form.mean)}，{form.overCount}次超过当前能量。</span>}
    {form?.status==='近期低于身价'&&<span> 近{form.count}次出场均分 {fmt(form.mean)}，低于当前能量。</span>}
   </li>;
  })}</ul>}
  {rotation.map(player=><p className="section-note" key={player.id}><button className="text" onClick={()=>onPlayer(player)}>{player.name}</button>近{player.rotation.games}场球队比赛，有{player.rotation.meaningful}场出场至少12分钟，暂列观察。</p>)}
 </section>;
}

export default function MatchupNotes({model,defense,onPlayer}) {
 const notes = useMemo(()=>gameNotes(model,defense),[model,defense]);
 return <section className="section matchup-notes">
  <div className="section-head"><h2>逐场分析</h2><span className="subtle">{defense?.sourceDate?`位置数据 ${defense.sourceDate}${defense.status==='stale'?' · 沿用快照':''}`:'位置数据待更新'}</span></div>
  <div className="two-col">{notes.map(({game,sides})=><article className="panel" key={game.id}>
   <div className="section-head"><h2>{CN[game.away]} @ {CN[game.home]}</h2><span className="subtle">{game.time}</span></div>
   {sides.map(side=><TeamNotes key={side.team} side={side} defense={defense} onPlayer={onPlayer}/>)}
   <details className="method">
    <summary>节奏与分差</summary>
    <div className="factor-line"><span>预计回合 / 总得分</span><b>{fmt(game.pace)} / {fmt(game.total)}</b></div>
    <div className="factor-line"><span>主队相对优势</span><b>{fmt(game.margin)} 分</b></div>
    <div className="factor-line"><span>分差至少15分的模型情景</span><b>{Number.isFinite(game.blowout)?percent(game.blowout):'—'}</b></div>
   </details>
  </article>)}</div>
  <details className="method section"><summary>逐场分析口径</summary><p>结合球队效率、对手按登记位置的每48分钟BAO5产出、球员近期趋势与预计分钟生成。对位数字是位置组历史产出差，具体盯防与临场轮换待确认。对位优先阵容只用当季可用位置数据，按球员登记位置平均后小幅调整排序。</p></details>
 </section>;
}
