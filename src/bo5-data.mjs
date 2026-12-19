import {fantasy} from '../lib/nba/model.mjs';

export const gameDate = '20261218'; // ESPN uses the US game date.
export const refreshMs = 30000;
const players = {
 mobley:['埃文·莫布利','1630596','4432158','CLE'], suggs:['杰伦·萨格斯','1630591','4432165','ORL'],
 goga:['戈加·比塔泽','1629048','4348700','ORL'], ingram:['布兰登·英格拉姆','1627742','3913176','LAC'],
 acuff:['小达里厄斯·埃卡夫','1643411','5142620','SAC'], spencer:['卡梅隆·斯宾塞','1642285','4433083','MEM'],
 tatum:['杰森·塔图姆','1628369','4065648','BOS'], ball:['拉梅洛·鲍尔','1630163','4432816','MIN'],
 miller:['布兰登·米勒','1641706','4433287','CHA'], ware:['凯莱尔·韦尔','1642276','5105623','MIL'],
 poeltl:['雅各布·珀尔特尔','1627751','3134908','TOR'], bridges:['米卡尔·布里奇斯','1628969','3147657','NY'],
 towns:['卡尔-安东尼·唐斯','1626157','3136195','NY'], curry:['斯蒂芬·库里','201939','3975','GS'],
 allen:['格雷森·阿伦','1628960','3135045','CHA'], sengun:['阿尔佩伦·申京','1630578','4871144','HOU'],
 castle:['斯蒂芬·卡斯尔','1642264','4845367','SA'], dybantsa:['AJ·迪班萨','1643407','5142718','WSH'],
 booker:['德文·布克','1626164','3136193','PHX'], giannis:['扬尼斯·阿德托昆博','203507','3032977','MIA'],
 coward:['塞德里克·考沃德','1642907','4903027','MEM'], bryant:['卡特·布莱恩特','1642868','5061568','SA'],
 larsson:['佩勒·拉尔松','1641796','4601025','MIA']
};

export const teams = [
 {name:'梦幻小队', roster:[
  ['青冥','mobley suggs goga ingram acuff'], ['阿道','suggs spencer tatum goga ball'],
  ['李杰良','suggs spencer ball tatum goga',true], ['阿毛毛毛','spencer acuff miller suggs ware'],
  ['Giannis','goga suggs spencer tatum ball']
 ]},
 {name:'图联战队', roster:[
  ['宁波爆胎王','poeltl bridges towns goga curry'], ['Conan','poeltl allen suggs spencer sengun'],
  ['Kimi','goga castle poeltl dybantsa booker'], ['魔法披风','goga giannis castle coward bryant'],
  ['蒂兰吉尔尼','goga larsson dybantsa giannis suggs',true]
 ]}
];

const nbaTeams = new Set(Object.values(players).map(player=>player[3]));
const endpoint = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const stats = ['points','rebounds','assists','steals','blocks','turnovers'];

export function readBox(box) {
 const status = box.header?.competitions?.[0]?.status?.type?.state;
 const sides = (box.boxscore?.players||[]).filter(side=>side.statistics?.some(group=>group.athletes?.length&&stats.every(stat=>group.keys?.includes(stat))));
 if(!['in','post'].includes(status)||sides.length!==2)throw Error('技术统计待同步');
 const scores = {};
 for(const side of sides)for(const group of side.statistics){
  const indices = stats.map(stat=>group.keys?.indexOf(stat)??-1);
  if(indices.includes(-1))continue;
  for(const entry of group.athletes||[]){
   if(entry.didNotPlay&&status==='post'){scores[entry.athlete.id]=0;continue;}
   const values=indices.map(i=>entry.stats?.[i]);
   if(!entry.didNotPlay&&values.every(value=>value!=null&&/^\d+$/.test(String(value)))){
    scores[entry.athlete.id]=fantasy(Object.fromEntries(stats.map((stat,i)=>[stat,Number(values[i])])));
   }
  }
 }
 if(!Object.keys(scores).length)throw Error('技术统计尚未发布');
 return {status,scores};
}

const sum = values => values.reduce((total,value)=>total+value,0);
export function lineupDifferences([left,right]) {
 const balances = new Map();
 for(const [team,sign] of [[left,1],[right,-1]]){
  for(const member of team.roster)for(const {nbaId,name} of member.lineup){
   const entry = balances.get(nbaId)||{nbaId,name,weight:0};
   entry.weight+=sign*(member.captain?1.5:1);
   balances.set(nbaId,entry);
  }
 }
 return [1,-1].map(sign=>[...balances.values()]
  .filter(player=>player.weight*sign>0)
  .map(player=>({...player,weight:player.weight*sign}))
  .sort((a,b)=>b.weight-a.weight));
}

export function matchupScores(games) {
 return teams.map(team=>{
  const roster = team.roster.map(([name,selection,captain])=>{
   const lineup = selection.split(' ').map(key=>{
    const [name,nbaId,espnId,teamCode] = players[key];
    const game = games.find(game=>game.teams.includes(teamCode));
    const score = game?.scores?.[espnId]??(game?.status==='post'&&game.scores?0:null);
    return {name,nbaId,score,status:game?.status,time:game?.time};
   });
   const scored = lineup.some(player=>player.score!==null);
   const raw = scored ? sum(lineup.map(player=>player.score??0)) : null;
   return {name,captain,lineup,raw,weighted:raw===null?null:raw*(captain?1.5:1)};
  });
  const total = roster.some(member=>member.weighted!==null) ? sum(roster.map(member=>member.weighted??0)) : null;
  return {name:team.name,roster,total};
 });
}

async function get(path) {
 const response=await fetch(endpoint+path,{cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('ESPN '+response.status);
 return response.json();
}

export async function refreshGames(previous) {
 const scoreboard=await get('scoreboard?dates='+gameDate);
 const events=(scoreboard.events||[]).map(event=>({
  id:event.id,time:event.date,status:event.status?.type?.state,
  teams:event.competitions?.[0]?.competitors?.map(side=>side.team.abbreviation)||[]
 })).filter(event=>event.teams.some(team=>nbaTeams.has(team)));
 if([...nbaTeams].some(team=>!events.some(event=>event.teams.includes(team))))throw Error('当日赛程数据不齐');
 let partial=false;
 const games=await Promise.all(events.map(async event=>{
  const last=previous.find(game=>game.id===event.id);
  if(last?.status==='post'&&last.scores)return last;
  if(event.status==='pre')return last?.scores?last:event;
  try{return {...event,...readBox(await get('summary?event='+event.id))};}
  catch{partial=true;return last?.scores?last:{...event,status:'pending'};}
 }));
 return {games,partial,final:games.every(game=>game.status==='post'&&game.scores),updatedAt:new Date()};
}
