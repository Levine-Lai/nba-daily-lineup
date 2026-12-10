import {prepareDefense} from '../lib/nba/dvp.mjs';
import {rankLineups} from '../lib/nba/ranking.mjs';

self.onmessage = ({data:{model,options}}) => {
 try {
  const defense = prepareDefense(model.positionDefense,model.season);
  self.postMessage({result:rankLineups(model,defense,options)});
 } catch {
  self.postMessage({error:true});
 }
};
