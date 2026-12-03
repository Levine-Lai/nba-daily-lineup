import assert from 'node:assert/strict';
import fs from 'node:fs';
import {legal,popularityLineup,reviewDay,rollingCalibration,buildReview} from '../lib/nba/review.mjs';
const rows=[85,40,20,60,20,10,10].map((energy,i)=>({id:String(i),name:'P'+i,team:'AAA',position:i<3?'front':'back',energy,expected:20,sd:8,eligible:true,predictedOwnership:[100,99,80,98,70,60,50][i],projectedMinutes:25}));
const hot=popularityLineup(rows);assert.ok(legal(hot));assert.ok(hot.some(p=>p.id==='0'));assert.ok(!hot.some(p=>p.id==='1'||p.id==='3'));
assert.deepEqual(popularityLineup(rows.slice(0,4)),[]);
const date='2026-11-25',f={date,deadline:'2026-11-24T23:45:00Z',publishedAt:'2026-11-24T20:00:00Z',fetchedAt:'2026-11-24T19:00:00Z',version:2,games:[{id:'game'}],rows,lineup:hot.map(p=>p.id),meanLineup:hot.map(p=>p.id)};
const zero={points:0,rebounds:0,assists:0,steals:0,blocks:0,turnovers:0,minutes:0};
const result={fetchedAt:'2026-11-25T09:00:00Z',box:{games:[{id:'game',status:3}],players:Object.fromEntries(rows.map((p,i)=>[p.id,{...zero,points:i+10,minutes:1500}]))},heat:{hot:{front:rows.slice(0,3).map((p,i)=>({...p,percent:30-i})),back:rows.slice(3).map((p,i)=>({...p,percent:25-i}))}}};
const day=reviewDay(f,result);assert.ok(day.strategies.model.available);assert.ok(day.strategies.oracle.actual>=day.strategies.model.actual);
const missing=structuredClone(result);delete missing.box.players['0'];assert.equal(reviewDay(f,missing).strategies.model.actual,null,'missing must not silently become zero');
missing.supplemental={'0':{stats:zero,evidence:'完整本季出场记录无当日比赛'}};assert.ok(reviewDay(f,missing).strategies.model.available);
assert.equal(reviewDay(f,missing).strategies.model.players.find(p=>p.id==='0').actual,0);
const incomplete=structuredClone(result);delete incomplete.box.players['0'].rebounds;assert.equal(reviewDay(f,incomplete).strategies.model.actual,null);
assert.throws(()=>reviewDay({...f,publishedAt:f.deadline},result));assert.throws(()=>reviewDay(f,{...result,box:{...result.box,games:[{id:'game',status:2}]}}));
const limited=structuredClone(result);limited.heat.hot={front:[],back:[]};assert.equal(reviewDay(f,limited).strategies.actualHot.available,false);
const days=Array.from({length:5},(_,i)=>({...day,date:'2026-11-'+(25+i),observations:day.observations.map(p=>({...p,actual:p.actual+i}))}));
const rolling=rollingCalibration(days);assert.equal(rolling.trials.length,2);
for(const t of rolling.trials)assert.ok(t.trainingDates.every(d=>d<t.date));
const changed=structuredClone(days);changed[4].observations=changed[4].observations.map(p=>({...p,actual:10000}));
assert.equal(rollingCalibration(changed).trials.at(-1).factor,rolling.trials.at(-1).factor,'future labels cannot change the factor chosen before that date');
const history=JSON.parse(fs.readFileSync('public/data/review-history.json','utf8')),review=buildReview(history);
assert.ok(review.days.length>0);assert.equal(review.ranking.available,false);
for(const d of review.days){
 for(const s of Object.values(d.strategies))if(s.available){assert.ok(legal(s.players));assert.ok(s.players.every(p=>Number.isFinite(p.actual)));assert.ok(Math.abs(s.actual-s.players.reduce((a,p)=>a+p.actual,0))<1e-8);}
 assert.ok(d.coverage.confirmed<=d.coverage.priced);
}
console.log('PASS: budget/position lookahead, pre-lock evidence, final-game guard, missing vs verified zero, censored ownership, no future labels in rolling calibration and published review integrity.');
