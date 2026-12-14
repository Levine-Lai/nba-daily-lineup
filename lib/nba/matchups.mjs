import {DVP_POSITIONS, matchupCell, playerDvpPositions, broadDvpPosition} from './dvp.mjs';

const positive = value => Math.max(0, value);
const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

// The team defense factor is already part of the base forecast. Position data
// supplies a small preference for the matchup lineup and a separate watchlist.
export function matchupProfile(player, defense) {
 const positions = playerDvpPositions(player);
 const cells = positions.map(position => ({position, ...matchupCell(defense, player.opponent, position)}))
  .filter(cell => Number.isFinite(cell.delta));
 const delta = cells.length ? average(cells.map(cell => cell.delta)) : null;
 const strongest = [...cells].sort((a,b) => b.delta-a.delta)[0] || null;
 const factor = defense?.status === 'stale' || delta === null ? 0 : Math.max(-.06, Math.min(.06, delta * .35));
 return {positions, broad:broadDvpPosition(player), strongest, delta, preference:factor * Math.min(50, player.expected)};
}

export function gameNotes(model, defense) {
 const offenses = model.teams.map(team => team.off_rating).filter(Number.isFinite);
 const leagueOffense = offenses.length ? average(offenses) : null;
 return model.games.map(game => {
  const players = model.rows.filter(player => player.match.id === game.id);
  const sides = [[game.away,game.home,game.awayData],[game.home,game.away,game.homeData]].map(([team,opponent,stats]) => {
   const positions = DVP_POSITIONS.map(position => ({position,...matchupCell(defense,opponent,position)}))
    .filter(cell => Number.isFinite(cell.delta)).sort((a,b) => b.delta-a.delta);
   const opportunities = positions.filter(cell => cell.delta >= .04).slice(0,2);
   const candidates = players.filter(player => player.team === team && player.eligible && player.projectedMinutes >= 16)
    .map(player => {
     const profile = matchupProfile(player,defense);
     const form = player.trends?.windows?.[5];
     const positionEdge = opportunities.some(cell => profile.positions.includes(cell.position)) && (profile.delta ?? 0) >= .025;
     return {player, profile, form, positionEdge,
      score:(positionEdge?3:0)+positive(player.expected-player.energy)+positive(profile.preference)+(form?.status==='持续超价'?5:0)+.10*player.expected};
    }).sort((a,b) => b.score-a.score);
   // Leave room for the top overall projection alongside form and positional value.
   const priority = candidates.find(candidate => candidate.positionEdge);
   const injuryPriority = candidates.filter(({player})=>player.injuryOpportunity?.points>=2)
    .sort((a,b)=>b.player.injuryOpportunity.points-a.player.injuryOpportunity.points)[0];
   const bestProjection = candidates.reduce((best,candidate) =>
    !best || candidate.player.expected>best.player.expected ? candidate : best,null);
   const watch = [...new Set([priority,injuryPriority,candidates[0],bestProjection,...candidates].filter(Boolean))].slice(0,3);
   const rotation = players.filter(player => player.team === team && player.rotation?.watchOnly && player.rotation.played > 0)
    .sort((a,b) => b.expected-a.expected).slice(0,1);
   const offense = stats?.off_rating;
   const offenseLevel = Number.isFinite(offense)&&Number.isFinite(leagueOffense)
    ? offense>=leagueOffense+2?'高于联盟均值':offense<=leagueOffense-2?'低于联盟均值':'接近联盟均值'
    : null;
   return {team,opponent,offense,offenseLevel,positions:opportunities,watch,rotation};
  });
  return {game,sides};
 });
}
