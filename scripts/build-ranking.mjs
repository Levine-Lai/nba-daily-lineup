import fs from 'node:fs';
import {prepareDefense} from '../lib/nba/dvp.mjs';
import {defaultComparison,rankLineups} from '../lib/nba/ranking.mjs';

const root = 'public/data/';
const read = name => JSON.parse(fs.readFileSync(root+name+'.json','utf8'));
const write = (name,value) => fs.writeFileSync(root+name+'.json',JSON.stringify(value));
const manifest = read('manifest');
const positions = read('position-defense');
for (const date of manifest.dates) {
 const model = read(date);
 // Keep frozen fallback forecasts unchanged, including their original policy.
 if(model.meta.collectionWarning||Date.parse(model.deadline)<=Date.now())continue;
 const prepared = prepareDefense(positions,model.season);
 model.ranking = rankLineups(model,prepared,{pair:defaultComparison(model.rows)});
 if(model.ranking.field)model.meta.recommendationMode = 'rank';
 write(date,model);
 if(date===manifest.defaultDate)write('default',model);
}
