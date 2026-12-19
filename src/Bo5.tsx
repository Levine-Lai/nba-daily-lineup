import {useEffect,useRef,useState} from 'react';
import {lineupDifferences,matchupScores,refreshGames,refreshMs} from './bo5-data.mjs';
import './bo5.css';

const points=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:2});
const clock=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const tip=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const format=value=>value===null?'—':points.format(Math.abs(value)<1e-8?0:value);

function Member({member}){
 return <article className="panel bo5-member">
  <header>
   <h3>{member.name}{member.captain&&<span className="badge blue">队长 ×1.5</span>}</h3>
   <div className="bo5-member-score"><b>{format(member.weighted)}</b>{member.captain&&member.raw!==null&&<small className="subtle">原分 {format(member.raw)}</small>}</div>
  </header>
  <ul>{member.lineup.map(player=><li key={player.nbaId}>
   <img src={`https://cdn.nba.com/headshots/nba/latest/260x190/${player.nbaId}.png`} alt="" width="32" height="32" loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>
   <span>{player.name}</span><small className="subtle">{player.status==='post'?'完赛':player.status==='in'?'进行中':player.status==='pending'?'待同步':player.time?tip.format(new Date(player.time)):'—'}</small>
   <b>{format(player.score)}</b>
  </li>)}</ul>
 </article>;
}

export default function Bo5(){
 const [snapshot,setSnapshot]=useState(null);
 const [busy,setBusy]=useState(true);
 const [failed,setFailed]=useState(false);
 const timer=useRef(null);
 const run=useRef(null);
 useEffect(()=>{
  document.title='BO5 实时比分 · 梦幻小队 vs 图联战队';
  let stopped=false,inFlight=false,games=[];
  async function update(){
   if(stopped||inFlight)return;
   clearTimeout(timer.current);
   inFlight=true;
   setBusy(true);
   let final=false;
   try{
    const next=await refreshGames(games);
    if(stopped)return;
    games=next.games;
    final=next.final;
    setSnapshot(next);
    setFailed(false);
   }catch{if(!stopped)setFailed(true);}
   finally{
    inFlight=false;
    if(!stopped){setBusy(false);if(!final)timer.current=setTimeout(update,refreshMs);}
   }
  }
  run.current=update;
  update();
  return ()=>{stopped=true;clearTimeout(timer.current);};
 },[]);
 const scores=matchupScores(snapshot?.games||[]);
 const [left,right]=scores;
 const differences=lineupDifferences(scores);
 const difference=(left.total??0)-(right.total??0);
 const started=scores.some(team=>team.total!==null);
 const standing=started ?(Math.abs(difference)<1e-8?'平分':`${difference>0?left.name:right.name}${snapshot?.final?'获胜':'领先'} ${format(Math.abs(difference))} 分`):'等待开赛';
 return <main className="shell bo5-shell">
  <header className="mast bo5-mast">
   <div><p className="subtle">12 月 19 日 · 北京时间</p><h1>BO5 实时比分</h1></div>
   <a href={import.meta.env.BASE_URL}>返回每日选阵</a>
  </header>
  <section className="panel bo5-scoreboard" aria-label="两队总分">
   <div className="bo5-score-grid">{scores.map(team=><div key={team.name}><h2>{team.name}</h2><strong>{format(team.total??(snapshot&&!snapshot.partial?0:null))}</strong></div>)}</div>
   <p className="bo5-standing">{started||snapshot&&!snapshot.partial?standing:'等待技术统计'}{snapshot?.final&&' · 已完赛'}</p>
  </section>
  <div className="bo5-update">
   <p className="subtle" role="status">
    {failed?'读取失败，保留上次比分':snapshot?.partial?'部分比赛数据待同步':snapshot?.final?'数据已完赛':'约每 30 秒刷新'}
    {snapshot&&` · 最近读取 ${clock.format(snapshot.updatedAt)}`}
   </p>
   <button type="button" className="small" disabled={busy} onClick={()=>run.current?.()}>{busy?'读取中…':'刷新比分'}</button>
  </div>
  <section className="panel bo5-differences" aria-labelledby="bo5-differences-title">
   <div className="bo5-differences-heading"><h2 id="bo5-differences-title">双方多选的球员</h2><span className="subtle">相同球员权重相抵 · 队长 ×1.5</span></div>
   <div className="bo5-differences-grid">{scores.map((team,index)=><div key={team.name}>
    <h3>{team.name}多</h3>
    {differences[index].length?<ul>{differences[index].map(player=><li key={player.nbaId}><span>{player.name}</span><b>+{player.weight}</b></li>)}</ul>:<p className="subtle">暂无</p>}
   </div>)}</div>
  </section>
  <div className="bo5-teams">{scores.map(team=><section key={team.name} aria-label={team.name+'阵容'}><h2>{team.name}阵容</h2>{team.roster.map(member=><Member key={member.name} member={member}/>)}</section>)}</div>
  <footer className="bo5-footer subtle">队长五人阵容合计 ×1.5。积分按 BAO5 公式计算，技术统计来自 <a href="https://www.espn.com/nba/scoreboard/_/date/20261218">ESPN</a>。</footer>
 </main>;
}
