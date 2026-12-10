const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const dateOf = game => game.dateCN || game.date;
const workload = 12;

// Use completed team games as the denominator, with zero-minute appearances
// inferred only when the season log covers the relevant window.
export function assessRotation(player, logs, completedGames, minutes) {
 const games = completedGames.slice(0, 8);
 const appearances = new Map(logs.map(game => [dateOf(game), game]));
 const complete = logs.length >= player.gamesPlayed ||
  (player.gamesPlayed >= 30 && logs.length >= 24 && dateOf(logs.at(-1)) <= games.at(-1)?.date);
 if (!complete || games.length < 4 || !logs.length) return null;

 const recent = [];
 for (const game of games) {
  const entry = appearances.get(game.date);
  if (entry && (entry.opp !== game.opponent || entry.home !== game.home)) break;
  recent.push(entry ? Number(entry.min) : 0);
 }
 const latest = logs[0];
 const lastTeamGame = completedGames.find(game => game.date === dateOf(latest));
 const lastTeamMatches = lastTeamGame && lastTeamGame.opponent === latest.opp && lastTeamGame.home === latest.home;
 // For a zero-appearance window, require a prior current-team match before
 // inferring absence, since a player's past games may belong to another team.
 if (recent.length < 4 || (!recent.some(Boolean) && !lastTeamMatches)) return null;

 const played = recent.filter(value => value > 0).length;
 const meaningful = recent.filter(value => value >= workload).length;
 const recentMeaningful = recent.slice(0, 4).filter(value => value >= workload).length;
 const established = recentMeaningful > 0 && logs.length >= 8 && logs.filter(game => Number(game.min) >= workload).length / logs.length >= .75;
 const watchOnly = !established && (meaningful < 3 || recentMeaningful < 2);
 const regular = played === recent.length || established;
 const probability = regular ? 1 : (played + 2) / (recent.length + 3);
 const playedMinutes = recent.filter(Boolean);
 const priorMinutes = playedMinutes.slice(1);
 // A sudden longer stint carries less weight while the role is unconfirmed.
 const conditionalMinutes = watchOnly && priorMinutes.length
  ? Math.min(minutes, .4 * minutes + .6 * mean(priorMinutes))
  : watchOnly ? Math.min(minutes, 14) : minutes;
 const minuteFactor = minutes > 0 ? conditionalMinutes / minutes : 1;
 return {games:recent.length, played, meaningful, recentMeaningful, probability, conditionalMinutes, minuteFactor, watchOnly};
}
