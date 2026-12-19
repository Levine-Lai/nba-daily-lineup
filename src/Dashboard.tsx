// @ts-nocheck
'use client';
import {useState,useMemo,useEffect,useRef} from 'react';
import {loadModel} from './data.mjs';
import {CN,optimize,beijing} from '../lib/nba/model.mjs';
import Scatter from './Scatter';
import PositionDefense from './PositionDefense';
import Review from './Review';
import Trends from './Trends';
import Select from './Select';
import Recommendations,{PlayerActions} from './Recommendations';
import MatchupNotes from './MatchupNotes';
import {useRankings} from './RecommendationRanking';
import {playerRankScore} from '../lib/nba/ranking.mjs';
import {prepareDefense} from '../lib/nba/dvp.mjs';
import EnergyFilter,{matchesEnergy} from './EnergyFilter';
import './controls.css';
import './scatter.css';

const fmt=(v,d=1)=>v===null||v===undefined||!Number.isFinite(+v)?'—':Number(v).toFixed(d);
const pct=(v,d=0)=>v===null||v===undefined?'—':fmt(v,d)+'%';
const teamName=t=>CN[t]||t;
function Logo({p}){return <img className="team-logo" src={p.teamLogo||`https://cdn.nba.com/logos/nba/${p.teamId||p.team_id}/primary/L/logo.svg`} alt="" loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>;}
function Photo({p}){const [failed,setFailed]=useState(false);return failed?<span className="photo-fallback">{p.name.slice(-2)}</span>:<img className="player-photo" src={p.headshot} alt="" onError={()=>setFailed(true)}/>;}
function Risk({p}){return <span className={'badge '+(p.risk==='谨慎弃选'?'warn':p.risk==='可考虑对冲'?'good':'')}>{p.risk||'待比较'}</span>;}

function Shortlist({title,rows,onPlayer}){return <section className="panel"><div className="section-head"><h2>{title}</h2><span className="subtle">按预期积分 / 能量</span></div><table className="mini-table"><thead><tr><th>球员 / 对阵</th><th>能量</th><th>预期</th><th>性价比</th></tr></thead><tbody>{rows.map((p,i)=><tr key={p.id}><td><div className="name-cell"><span className="rank">{i+1}</span><Logo p={p}/><div style={{minWidth:0}}><button className="text" onClick={()=>onPlayer(p)}>{p.name}</button><div className="subtle">{teamName(p.team)} · 对{teamName(p.opponent)}</div></div></div></td><td>{p.energy}</td><td>{fmt(p.expected)}</td><td className="value">{fmt(p.value,2)}</td></tr>)}</tbody></table></section>;}

function PlayerTable({model,lineup,actions,onPlayer,energyRange,setEnergyRange,defense}){
 const [search,setSearch]=useState(''),[position,setPosition]=useState('all'),[team,setTeam]=useState('all'),[eligible,setEligible]=useState(true),[sort,setSort]=useState('expected'),[desc,setDesc]=useState(true),[page,setPage]=useState(0);
 const scored=useMemo(()=>model.rows.map(p=>({...p,rankScore:p.eligible?playerRankScore(p,defense).score:null})),[model.rows,defense]);
 const rows=useMemo(()=>scored.filter(p=>matchesEnergy(p.energy,energyRange)&&(!eligible||p.eligible)&&(position==='all'||p.position===position)&&(team==='all'||p.team===team)&&`${p.name} ${p.englishName} ${teamName(p.team)}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>{const av=a[sort],bv=b[sort];return av===null?1:bv===null?-1:(av-bv)*(desc?-1:1);}),[scored,search,position,team,eligible,sort,desc,energyRange]);
 useEffect(()=>setPage(0),[search,position,team,eligible,sort,desc,energyRange]);
 const columns=[['energy','能量'],['average','实际场均积分'],['expected','预期积分'],['value','性价比'],['rankScore','选人评分'],['minutes','近期分钟'],['usage','USG%'],['ts','TS%']];
 function changeSort(k){if(sort===k)setDesc(!desc);else{setSort(k);setDesc(true);}}
 return <section className="section"><div className="section-head"><h2>球员数据</h2><span className="subtle">{rows.length} 人</span></div><div className="filter-row"><input className="search" aria-label="搜索球员" placeholder="搜索球员 / 球队" value={search} onChange={e=>setSearch(e.target.value)}/><Select aria-label="位置筛选" value={position} onChange={e=>setPosition(e.target.value)}><option value="all">全部位置</option><option value="front">前场</option><option value="back">后场</option></Select><Select aria-label="球队筛选" value={team} onChange={e=>setTeam(e.target.value)}><option value="all">全部球队</option>{[...new Set(model.rows.map(p=>p.team))].sort().map(t=><option key={t} value={t}>{teamName(t)}</option>)}</Select><label><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/>只看可推荐</label></div>
 <EnergyFilter range={energyRange} onChange={setEnergyRange} prefix="列表"/><div className="table-wrap"><table className="data-table"><thead><tr><th>球员</th><th>位置 / 对阵</th>{columns.map(([k,t])=><th key={k}><button className="sort-btn" onClick={()=>changeSort(k)}>{t}{sort===k?(desc?' ↓':' ↑'):''}</button></th>)}<th>操作</th></tr></thead><tbody>{rows.slice(page*15,page*15+15).map(p=><tr key={p.id} className={lineup.includes(p.id)?'selected-row':''}><td><div className="name-cell"><Logo p={p}/><button className="text table-name" onClick={()=>onPlayer(p)}>{p.name}</button></div></td><td>{p.position==='front'?'前':'后'} · {p.match.time} 对{teamName(p.opponent)}</td>{columns.map(([k])=><td key={k} className={k==='value'?'value':''}>{k==='ts'?p[k]===null?'—':pct(p[k]*100,1):k==='usage'?pct(p[k],1):fmt(p[k],k==='energy'?0:k==='value'?2:1)}</td>)}<td><PlayerActions player={p} {...actions}/></td></tr>)}</tbody></table>{!rows.length&&<p className="empty">没有符合筛选条件的球员</p>}</div><div className="pagination"><span>第 {Math.min(page+1,Math.max(1,Math.ceil(rows.length/15)))} / {Math.max(1,Math.ceil(rows.length/15))} 页</span><div className="button-row"><button className="small" disabled={page===0} onClick={()=>setPage(page-1)}>上一页</button><button className="small" disabled={(page+1)*15>=rows.length} onClick={()=>setPage(page+1)}>下一页</button></div></div></section>;
}

function Ownership({model,onPlayer}){
 const rows=model.rows.filter(p=>p.eligible).sort((a,b)=>b.predictedOwnership-a.predictedOwnership).slice(0,24);
 return <section className="panel section"><div className="section-head"><h2>持有率与对冲</h2><span className="badge">模型预估 · 未校准</span></div><div className="risk-list"><div className="risk-row risk-header subtle"><div>球员</div><div>预估持有率</div><div>最近真实持有率</div><div>波动 / 下限</div><div>弃选比较</div></div>{rows.map(p=><div className="risk-row" key={p.id}><div className="name-cell"><Logo p={p}/><div><button className="text" onClick={()=>onPlayer(p)}>{p.name}</button><small>{teamName(p.team)} · {p.energy} 能量 · 预期 {fmt(p.expected)}</small></div></div><div><strong>{pct(p.predictedOwnership)}</strong><small>情景 {pct(p.ownershipLow)}–{pct(p.ownershipHigh)}</small></div><div><strong>{p.historical?pct(p.historical.percent):'—'}</strong><small>{p.historical?p.historical.date.slice(5)+' 历史HOT5':'未公开'}</small></div><div><strong>σ {fmt(p.sd)}</strong><small>下限参考 {fmt(p.floor10)}</small></div><div><Risk p={p}/><small>弃选代价 {fmt(p.omitCost)} 分</small></div></div>)}</div><details className="method section"><summary>持有率口径</summary><p>从{model.ownership?.samples||0}个合法五人阵容估计持有率，考虑价格、近期表现、分钟变化、新增伤停机会、对阵与历史HOT5。区间是三种关注热度假设的范围，未用真实完整持有率校准。未上历史HOT5不视为0%。点击球员查看信号。</p></details></section>;
}

function Sources({model}){const m=model.meta;return <><div className="section-head"><h2>数据来源与口径</h2><span className="subtle">抓取时间和源数据时间分别保留</span></div><div className="panel source-grid"><article><h3>BAO5 · 价格、赛程、逐场、伤病</h3><a href="https://nbabao5.top/" target="_blank" rel="noreferrer">查看源站 ↗</a><p className="subtle">球员源时间 {m.playersAt?beijing(m.playersAt):'—'}</p><p className="subtle">伤病目标日期 {model.date} / 返回日期 {m.injuryDate}</p><p className="subtle">报告标记 {m.injuryAt||'—'}；旧状态不等于当天确认。</p></article><article><h3>俗人的篮球场 · 球队与球员高阶</h3><a href="https://www.surennba.com/NBA/" target="_blank" rel="noreferrer">查看源站 ↗</a><p className="subtle">球队源时间 {m.teamsAt?beijing(m.teamsAt):'—'}</p><p className="subtle">球员源时间 {m.advancedAt?beijing(m.advancedAt):'—'}</p><p className="subtle">使用率、TS按NBA球员ID及球队精确匹配；缺失不填零。</p></article></div><Methods/><div className="panel section"><h3>刷新状态</h3><p className="section-note">{m.fallback?'部分来源沿用快照':'每30分钟尝试更新，调度可能延迟'} · 采集完成 {m.fetchedAt?beijing(m.fetchedAt):'—'}</p>{m.errors?.length?<details className="method"><summary>{m.errors.length} 条来源回退记录</summary><ul>{m.errors.map((e,i)=><li key={i}>{e}</li>)}</ul></details>:null}</div></>;}
function Methods(){return <details className="method section"><summary>展开模型与统计口径</summary><ul>
<li>积分＝得分＋1.2×篮板＋1.5×助攻＋3×抢断＋3×盖帽－失误；150能量选5人，3前2后或2前3后。</li>
<li>积分权重随时间指数衰减，半衰期14天；上场时间半衰期7天。历史积分按对手防守和节奏归一化，以近期每分钟产出×近期分钟预测。往季每分钟表现按有效样本数/(有效样本数+5)平滑，避免少样本过度反应。</li>
<li>加权方差使用有效自由度修正，再与往季方差平滑；预测标准差包含少样本不确定性，条件出场时最低8分。场次中的分钟与状态波动已包含在逐场方差，不再重复相加。下限参考＝max(0,预期−1.282σ)，是正态近似10%分位，不是保底保证。</li>
<li>预期＝中性基线×对手防守×节奏×背靠背×分钟×伤停调整×出场情景。球队数据按本季场次/(场次+12)与上季融合。防守与节奏各限±6%，背靠背0.97，大分差下调高分钟球员的出场时间。</li>
<li>伤停调整用当日报告，分别估计可接手的分钟、进攻终结与助攻。终结以投篮、折算罚球和失误估计，组织以助攻估计。参考同队有无该主力时的角色变化，按缺阵概率加权，并扣掉近期数据已体现的机会。</li>
<li>伤病日期按比赛所在地与北京时间对应。采用源站出场概率；缺阵、出战成疑与小概率出战不入默认阵容。近8场已完赛球队比赛用于核对轮换。边缘球员的出场折算计入期望和方差，出场分钟样本不稳时向此前表现收缩。近8场至少3次、近4场至少2次打满12分钟才确认轮换，已建立长期轮换的球员保留资格。</li>
<li>预估持有率来自三种关注热度情景，每种60个合法五人阵容，混合赛季场均、当前预期和稳健偏好；价格、近期表现、角色分钟、伤停机会、对阵和历史热度影响选人。系数是初始假设，尚未用完整真实持有率训练；情景范围不是置信区间。持有率不会直接增加预期积分。</li>
<li>生存策略比较预估持有率形成的对手阵容，在30、35、40人及三种热度情景下搜索最小最坏淘汰风险。球员结果对所有持有人共享，方差10%比赛共同项、15%球队共同项，其余为个体项；个体项混合近期加权残差与正态分布。候选筛选、风险比较与最终验证使用三个不同随机种子；仅在比较阶段改善超过抽样误差时替换最高预期组合；同分按随机淘汰。候选搜索不保证全局最优，情景概率未经现实校准。</li>
<li>自定义锁定、排除或规避背靠背时，生存策略退回稳健评分，页面不展示原阵容淘汰率。稳健评分扣1倍标准差及未确认背靠背风险；差异策略提高低预估持有率球员上限权重。评分与预期总分分别展示。</li>
<li>弃选代价为含该球员与不含他的最高预期阵容之差。40次分数扰动的模型频率仍单独保留于导出，不代表持有率。缺失数据不填零；预测尚未经过严格历史滚动回测。</li>
</ul></details>;}

function Drawer({p,model,onClose}){
 const ref=useRef(null);
 useEffect(()=>{const previous=document.activeElement;ref.current?.querySelector('button')?.focus();const listener=e=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const list=[...ref.current.querySelectorAll('button,a[href],summary,[tabindex="0"]')];if(!list.length)return;const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};document.addEventListener('keydown',listener);const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',listener);document.body.style.overflow=old;previous?.focus?.();};},[onClose]);
 const peers=model.rows.filter(x=>x.position===p.position&&x.eligible);
 const metrics=[['预期积分',p.expected,'expected'],['性价比',p.value,'value'],['近期上场分钟',p.minutes,'minutes'],['使用率 %',p.usage,'usage'],['真实命中率 %',p.ts===null?null:p.ts*100,'ts'],['预估持有率 %',p.predictedOwnership,'predictedOwnership'],['波动 σ',p.sd,'sd']];
 return <div className="dialog-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><aside ref={ref} className="drawer" role="dialog" aria-modal="true" aria-labelledby="player-title"><div className="drawer-head"><div><div className="subtle">{teamName(p.team)} · {p.position==='front'?'前场':'后场'} · {p.englishName}</div><h2 id="player-title">{p.name}</h2></div><button onClick={onClose} aria-label="关闭球员详情">关闭 ×</button></div><div className="drawer-summary"><div><strong>{p.energy}</strong><small>当前能量</small></div><div><strong>{fmt(p.expected)}</strong><small>预期积分</small></div><div><strong>{fmt(p.value,2)}</strong><small>性价比</small></div><div><strong>{p.n}</strong><small>本季样本</small></div></div><section><h3>{p.match.time} 对{teamName(p.opponent)}</h3><p className="status">{p.status.label} · {p.injuriesFresh?'当日报告':'待当日确认'} {p.status.asOf||''}<br/>{p.status.detail||'无已确认的伤病说明'}</p><div className="factor-list"><div className="factor-line"><span>中性基线</span><b>{fmt(p.baseline)} 分</b></div>{[['defense','对手防守'],['pace','比赛节奏'],['rest','背靠背'],['minutes','大分差分钟'],['injury','新增伤停机会'],['rotation','轮换分钟']].map(([k,label])=><div className="factor-line" key={k}><span>{label}</span><b>{fmt(p.factors[k],3)}×</b></div>)}{p.rotation&&<div className="factor-line"><span>近{p.rotation.games}场球队比赛</span><b>出场 {p.rotation.played} 场 · 12分钟以上 {p.rotation.meaningful} 场</b></div>}{p.rotation?.watchOnly&&<p className="section-note">近期出场与分钟尚未稳定，暂列观察。</p>}<div className="factor-line"><span>预计分钟 / 大分差扣减</span><b>{fmt(p.projectedMinutes)} / −{fmt(p.lostMinutes)}</b></div><div className="factor-line"><span>近期加权波动 σ / 方差</span><b>{fmt(p.sd)} / {fmt(p.variance)}</b></div><div className="factor-line"><span>下限参考（近似10%分位）</span><b>{fmt(p.floor10)} 分</b></div><div className="factor-line"><span>有效样本 / 分钟波动 σ</span><b>{fmt(p.effectiveN)} / {fmt(p.minutesSd)}</b></div><div className="factor-line"><span>参考波动区间</span><b>{fmt(p.low)}–{fmt(p.high)} 分</b></div></div><InjuryOpportunityDetails player={p}/></section><section><h3>同位置画像</h3>{metrics.map(([title,value,key])=>{const valid=peers.filter(x=>x[key]!==null),v=key==='ts'?p.ts:value;const rank=value===null?null:valid.filter(x=>x[key]<=v).length/Math.max(1,valid.length)*100;return <div className="metric-bar" key={key}><div className="label"><span>{title}</span><b>{fmt(value,key==='value'?2:1)} · {rank===null?'缺失':`百分位 ${fmt(rank,0)}`}</b></div><div className="bar-track"><div className="bar-fill" style={{width:`${rank||0}%`}}/></div></div>;})}</section><section><h3>选中率与弃选代价</h3><div className="factor-line"><span>预估持有率 / 当日真实</span><b>{pct(p.predictedOwnership)} / {pct(p.todayOwnership)}</b></div><div className="factor-line"><span>最近公开真实HOT5</span><b>{p.historical?`${p.historical.date.slice(5)} · ${pct(p.historical.percent)}`:'未公开'}</b></div><div className="factor-line"><span>弃选预期代价</span><b>{fmt(p.omitCost)} 分</b></div>{p.alternative?.length>0&&<p className="section-note">不含他的最佳阵容：{p.alternative.map(id=>model.rows.find(q=>q.id===id)?.name).join('、')}</p>}</section><section><h3>持有率信号</h3><p className="section-note">情景范围 {pct(p.ownershipLow)}–{pct(p.ownershipHigh)}；不是置信区间。</p>{Object.entries({value:"性价比",form:"近期表现",role:"分钟变化",opportunity:"新增伤停机会",matchup:"对阵",history:"历史热度"}).map(([k,label])=><div className="factor-line" key={k}><span>{label}</span><b>{fmt(p.ownershipSignals?.[k],2)}</b></div>)}</section><section><h3>本季逐场表现</h3><table className="mini-table"><thead><tr><th>日期 / 对手</th><th>分钟</th><th>积分</th></tr></thead><tbody>{p.logs.map(g=><tr key={g.id}><td>{g.dateCN?.slice(5)} · {teamName(g.opp)}</td><td>{g.min}</td><td>{fmt(g.fantasy)}</td></tr>)}</tbody></table>{!p.logs.length&&<p className="empty">暂无本季逐场数据</p>}</section><p className="section-note">同位置百分位仅比较当日可推荐球员；缺失值排除。</p></aside></div>;
}

function InjuryOpportunityDetails({player}){
 const opportunity=player.injuryOpportunity;
 if(!opportunity)return player.injuryBeneficiaries?.length?<p className="section-note">机会来源 {player.injuryBeneficiaries.join('、')}</p>:null;
 const sources=opportunity.sources.map(source=>source.status==='out'?`${source.name}缺阵`:`${source.name}缺阵情景 ${pct(source.probability*100)}`);
 return <div className="factor-list">
  <div className="factor-line"><span>伤停增加的预期积分</span><b className="value">+{fmt(opportunity.points)} 分</b></div>
  {opportunity.minutes>=.1&&<div className="factor-line"><span>预计增加上场时间</span><b>+{fmt(opportunity.minutes)} 分钟</b></div>}
  {(opportunity.finishes>=.1||opportunity.assists>=.1)&&<div className="factor-line"><span>额外终结回合 / 助攻</span><b>+{fmt(opportunity.finishes)} / +{fmt(opportunity.assists)}</b></div>}
  <p className="section-note">{sources.join('、')}</p>
 </div>;
}

export default function Home({initial}){
 const [energyRange,setEnergyRange]=useState({min:'',max:''});
 const [model,setModel]=useState(initial),[date,setDate]=useState(initial.date),[tab,setTab]=useState(()=>{const view=new URLSearchParams(window.location.search).get('view');return ['overview','players','matchups','positions','ownership','trends','review','sources'].includes(view)?view:'overview';}),[excluded,setExcluded]=useState([]),[locked,setLocked]=useState([]),[player,setPlayer]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [avoidB2B,setAvoidB2B]=useState(()=>new URLSearchParams(window.location.search).get('avoidB2B')==='1');
 const effectiveExcluded=useMemo(()=>[...new Set([...excluded,...(avoidB2B?model.rows.filter(p=>p.b2b&&!p.injuriesFresh).map(p=>p.id):[])])],[excluded,avoidB2B,model]);
 const requestId=useRef(0); const selection=useRef({date:initial.date,deadline:initial.deadline});
 const defense=useMemo(()=>prepareDefense(model.positionDefense,model.season),[model.positionDefense,model.season]);
 const {rank,pending,failed}=useRankings(model,effectiveExcluded,locked);
 const lineup=useMemo(()=>{
  if(rank?.lineup?.length===5)return rank.lineup.map(id=>model.rows.find(p=>p.id===id));
  return optimize(model.rows,{exclude:effectiveExcluded,lock:locked});
 },[model.rows,effectiveExcluded,locked,rank]);
 const ids=lineup.map(p=>p.id),total=lineup.reduce((s,p)=>s+p.expected,0);
 const onLock=id=>{
  setLocked(previous=>previous.includes(id)?previous.filter(value=>value!==id):[...previous,id]);
  setExcluded(previous=>previous.filter(value=>value!==id));
 };
 const onExclude=id=>{
  setExcluded(previous=>previous.includes(id)?previous.filter(value=>value!==id):[...previous,id]);
  setLocked(previous=>previous.filter(value=>value!==id));
 };
 const actions={locked,excluded,onLock,onExclude};
 async function refresh(target){const id=++requestId.current;setBusy(true);setError('');try{const requested=target??(Date.parse(selection.current.deadline)>Date.now()?selection.current.date:undefined);const data=await loadModel(requested);if(id===requestId.current){const changed=selection.current.date!==data.date;selection.current={date:data.date,deadline:data.deadline};setModel(data);setDate(data.date);if(changed){setExcluded([]);setLocked([]);}else{setExcluded(xs=>xs.filter(id=>data.rows.some(p=>p.id===id)));setLocked(xs=>xs.filter(id=>data.rows.some(p=>p.id===id&&p.eligible)));}setPlayer(p=>p?(data.rows.find(q=>q.id===p.id)||null):null);}}catch(e){if(id===requestId.current){setError(e.message);setDate(selection.current.date);}}finally{if(id===requestId.current)setBusy(false);}}
 useEffect(()=>{const timer=setInterval(()=>refresh(),300000);return()=>clearInterval(timer);},[]);
 function exportCSV(){const header=['球员','球队','位置','能量','预期积分','性价比','赛季场均','使用率','TS','模型频率','预估持有率','波动标准差','方差','下限参考','当日真实持有率','历史持有率日期','历史持有率','伤病'];const rows=model.rows.map(p=>[p.name,teamName(p.team),p.position==='front'?'前场':'后场',p.energy,p.expected,p.value,p.average,p.usage,p.ts,p.modelSelection,p.predictedOwnership,p.sd,p.variance,p.floor10,p.todayOwnership,p.historical?.date,p.historical?.percent,p.status.label]);const csv='\uFEFF'+[header,...rows].map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`NBA-${model.date}.csv`;a.click();URL.revokeObjectURL(url);}
 const tabs=[['overview','每日选阵'],['players','球员数据'],['trends','趋势球员'],['matchups','对阵分析'],['positions','位置攻防'],['ownership','持有率 / 对冲'],['review','预测复盘'],['sources','数据口径']];
 return <div className="shell"><header className="mast"><a className="brand" href={import.meta.env.BASE_URL} aria-label="NBA每日选阵首页"><span className="brand-mark">NBA</span><div><h1>每日选阵</h1><small>BAO5 · {model.season}</small></div></a><div className="mast-actions"><div className="sync-text subtle">快照 {model.meta.fetchedAt?beijing(model.meta.fetchedAt).slice(5,16):'—'}<br/>北京时间</div><button onClick={exportCSV}>导出 CSV</button><button className="primary" onClick={()=>refresh()} disabled={busy} aria-busy={busy}>{busy?'正在刷新…':'刷新数据'}</button></div></header>
 <div className="datebar"><div className="date-control"><h2>{model.date.replaceAll('-','.')}</h2><Select aria-label="选择比赛日" value={date} disabled={busy} onChange={e=>{setDate(e.target.value);refresh(e.target.value);}}>{model.availableDates.map(d=><option key={d} value={d}>{d}</option>)}</Select><span className="badge blue">{model.games.length} 场比赛</span></div><div className="subtle">提交截止 <b>{beijing(model.deadline).slice(5,16)}</b> · 150 能量 / 5 人</div></div>
 {error&&<div className="notice error" role="alert">{error}</div>}{busy&&<div className="notice" role="status">正在读取最新已发布数据…</div>}
 {model.meta.collectionWarning&&<div className="notice" role="status">{model.meta.collectionWarning} · 原始采集 {beijing(model.meta.fetchedAt).slice(5,16)}</div>}
 {!model.rows.some(p=>p.injuriesFresh)&&<div className="notice">预选版 · 伤病接口返回 {model.meta.injuryDate}，当日状态尚未齐全；赛前刷新确认。</div>}
 <div className="tabs"><a style={{flexShrink:0,whiteSpace:'nowrap',fontWeight:650}} href={`${import.meta.env.BASE_URL}?view=bo5`}>BO5 比分</a><nav className="tabs" style={{margin:0,border:0}} role="tablist" aria-label="选阵视图">{tabs.map(([id,label])=><button role="tab" key={id} aria-selected={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav></div>
 <main>
 {tab==='overview'&&<>
 <Recommendations model={model} lineup={lineup} defense={defense} effectiveExcluded={effectiveExcluded}
  avoidB2B={avoidB2B} setAvoidB2B={setAvoidB2B} actions={actions}
  onReset={()=>{setExcluded([]);setLocked([]);}} onPlayer={setPlayer} Photo={Photo} rank={rank} pending={pending} failed={failed}/>
 <div className="two-col section"><Shortlist title="前场性价比 TOP 5" rows={model.rows.filter(p=>p.eligible&&p.position==='front').sort((a,b)=>b.value-a.value).slice(0,5)} onPlayer={setPlayer}/><Shortlist title="后场性价比 TOP 5" rows={model.rows.filter(p=>p.eligible&&p.position==='back').sort((a,b)=>b.value-a.value).slice(0,5)} onPlayer={setPlayer}/></div>
 <section className="section"><div className="section-head"><h2>当日对阵</h2><button className="text" onClick={()=>setTab('matchups')}>查看攻防与分差 →</button></div><div className="games-strip">{model.games.map(g=><article className="game-tile" key={g.id}><div className="match"><span>{teamName(g.away)} @ {teamName(g.home)}</span><span className="time">{g.time}</span></div><div className="game-metrics"><span>回合 {fmt(g.pace)}</span><span>大分差 {g.blowout===null?'—':pct(g.blowout*100)}</span></div></article>)}</div></section>
 <Scatter energyRange={energyRange} setEnergyRange={setEnergyRange} rows={model.rows} lineup={ids} onPlayer={setPlayer}/><PlayerTable energyRange={energyRange} setEnergyRange={setEnergyRange} model={model} lineup={ids} actions={actions} onPlayer={setPlayer} defense={defense}/><Methods/>
 </>}
 {tab==='players'&&<><Scatter energyRange={energyRange} setEnergyRange={setEnergyRange} rows={model.rows} lineup={ids} onPlayer={setPlayer}/><PlayerTable energyRange={energyRange} setEnergyRange={setEnergyRange} model={model} lineup={ids} actions={actions} onPlayer={setPlayer} defense={defense}/><div className="section-note">{locked.length} 人锁定 · {excluded.length} 人排除 · 当前组合预期 {fmt(total)} 分。返回“每日选阵”查看阵容。</div></>}
 {tab==='positions'&&<PositionDefense model={model} onPlayer={setPlayer} energyRange={energyRange} setEnergyRange={setEnergyRange}/>}
 {tab==='matchups'&&<><MatchupNotes model={model} defense={defense} onPlayer={setPlayer}/><Methods/></>}
 {tab==='ownership'&&<><Ownership model={model} onPlayer={setPlayer}/><Methods/></>}
 {tab==='trends'&&<Trends model={model} energyRange={energyRange} setEnergyRange={setEnergyRange} onPlayer={setPlayer}/>}
 {tab==='review'&&<Review/>}
 {tab==='sources'&&<Sources model={model}/>}
 </main><footer className="foot-line"><span>NBA 每日选阵 · {model.season} · 定时更新</span><div className="links"><a href="https://nbabao5.top/" target="_blank" rel="noreferrer">BAO5</a><a href="https://www.surennba.com/" target="_blank" rel="noreferrer">俗人的篮球场</a><a href="https://github.com/Levine-Lai/fantasy-efl-dashboard" target="_blank" rel="noreferrer">EFL 参考项目</a><button className="text" onClick={()=>setTab('sources')}>来源与口径</button></div></footer>
 {player&&<Drawer key={player.id} p={player} model={model} onClose={()=>setPlayer(null)}/>}
 </div>;
}
