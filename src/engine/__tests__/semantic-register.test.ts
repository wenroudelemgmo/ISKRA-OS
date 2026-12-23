import {it,expect}from'vitest';
import {createHash}from'node:crypto';
import register from '../../../data/events/semantic_review.json';
import {dispatchCandidate,events,metric}from'../contradictionEngines';
import {createInitialState,listCountries,QUARTER}from'../index';
import {currentClaimsHold}from'../worldPremises';
import type {V4State}from'../../../data/schema/data_contract';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const bases=listCountries().map(c=>createInitialState(c.id,1));
function put(s:V4State,k:string,n:number){
 if(k.startsWith('story.')){s.storyFlags![k.slice(6)]=Boolean(n);return}
 if(k==='turn'){s.clock.elapsedHours=(n-1)*QUARTER;return}
 if(k==='funds'){s.resources.funds=Math.ceil(n*Math.max(100,Math.round(s.nationalScale.medianMonthlyIncome)))+s.finance.restrictedCash;return}
 for(const v of [s.p1,s.p2,s.params,s.resources,s.international,s.parliament,s.enemyOps,s.cyber,s])if(v&&typeof Reflect.get(v,k)==='number'){Reflect.set(v,k,n);return}
 throw Error('no fixture for metric '+k);
}
it('1759 normalized texts and every reviewed option are individually pinned; changed text must be re-reviewed',()=>{
 expect(Object.keys(register.cards)).toEqual(events.map(e=>e.id));
 const cards:Record<string,{scope:string,topic:string,textSha256:string}>=register.cards;
 const options:Record<string,{reason:string,sourceSha256:string,tier:string|null}>=register.options;
 expect(Object.keys(options)).toHaveLength(149);
 for(const e of events){
  const row=cards[e.id];expect(row.topic,e.id).toBeTruthy();expect(sha(e.title+'\n'+e.summary),e.id).toBe(row.textSha256);
  for(const c of e.choices){const r=options[e.id+'.'+c.id];if(r){expect(sha(c.label),e.id+c.id).toBe(r.sourceSha256);expect(r.reason).toBeTruthy();if(r.tier)expect(c.demandTier).toBe(r.tier);}}
 }
});
it('every card has an actual candidate witness in each allowed country, with explicit per-clause negative witnesses',()=>{
 for(const e of events)for(const base of bases){
  const s=structuredClone(base);s.phase=e.phase;s.act=e.minAct;s.clock.stage=e.phase===2?'act4':e.minAct===3?'act3a':e.minAct===2?'act2':'act1';
  s.activeEventIds=[];s.eventInstances=[];s.triggeredEventHistory={};for(const f of e.requireFlags??[])s.storyFlags![f.replace(/^!/,'')]=!f.startsWith('!');
  const b:Record<string,[number,number]>={};
  for(const t of e.triggers){
   const i=b[t.metric]??[-Infinity,Infinity];
   if(t.op==='>='||t.op==='>'||t.op==='==')i[0]=Math.max(i[0],t.value+(t.op==='>'?1:0));
   if(t.op==='<='||t.op==='<'||t.op==='==')i[1]=Math.min(i[1],t.value-(t.op==='<'?1:0));
   b[t.metric]=i;
  }
  for(const [k,[lo,hi]]of Object.entries(b))put(s,k,Math.min(hi,Math.max(lo,metric(s,k))));
  if(e.countryFilter&&!e.countryFilter.includes(s.countryId)){expect(dispatchCandidate(s,e),e.id).toBe(false);continue}
  expect(dispatchCandidate(s,e),e.id+':'+s.countryId).toBe(true);
  for(const[k,[lo,hi]]of Object.entries(b)){
   const x=metric(s,k);if(Number.isFinite(lo)&&lo>0){put(s,k,lo-1);expect(dispatchCandidate(s,e),e.id+':'+k).toBe(false)}
   if(Number.isFinite(hi)){put(s,k,hi+1);expect(dispatchCandidate(s,e),e.id+':'+k).toBe(false)}
   put(s,k,x);
  }
  s.activeEventIds=[e.id];expect(dispatchCandidate(s,e)).toBe(false);
 }
},30000);
it('anniversary never appears at month 2/11/13; expired service conditions and calendar are current premises',()=>{
 const s=structuredClone(bases[0]);s.phase=2;s.act=4;s.clock.stage='act4';
 for(const n of [2,11,12,13,24]){s.p2.consolidationTurnsSurvived=n;expect(currentClaimsHold(s,'EV_P6_P2_24')).toBe(n===12)}
 for(const n of [54.999,55,55.001]){s.p2.cityMaintenance=n;expect(currentClaimsHold(s,'EV_P2_EXPERT_SABOTAGE')).toBe(n<=55)}
});
