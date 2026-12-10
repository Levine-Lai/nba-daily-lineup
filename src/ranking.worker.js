import {prepareDefense} from '../lib/nba/dvp.mjs';
import {defaultComparison,rankLineups} from '../lib/nba/ranking.mjs';

self.onmessage = ({data:{model,options}}) => {
 try {
  const defense = prepareDefense(model.positionDefense,model.season);
  const pair = defaultComparison(model.rows);
  self.postMessage({result:rankLineups(model,defense,{...options,pair})});
 } catch {
  self.postMessage({error:true});
 }
};
