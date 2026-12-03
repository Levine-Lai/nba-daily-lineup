import fs from 'node:fs';
import {buildReview} from '../lib/nba/review.mjs';
const history=JSON.parse(fs.readFileSync('public/data/review-history.json','utf8'));
const review=buildReview(history);
fs.writeFileSync('public/data/review.json',JSON.stringify(review));
console.log(JSON.stringify({days:review.days.length,cohorts:review.cohorts.map(c=>({version:c.version,days:c.days,metrics:c.metrics,comparisons:c.comparisons})),errors:review.errors}));
