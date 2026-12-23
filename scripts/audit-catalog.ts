// Structural audit, not a claim of reviewing every sentence or of real-world accuracy.
import {readFileSync} from 'node:fs';
import {createInitialState}from '../src/engine';
import {events,metric,classifyEventTrack}from '../src/engine/contradictionEngines';
import {periodDemand}from '../src/engine/eventDeployment';
const claims:Record<string,Record<string,number>>=JSON.parse(readFileSync(process.argv[2]??'data/events/current_claims.json','utf8'));
const ed:{cards:Record<string,{topic:string,scope:string,other?:[string,string,number][]}>,options:Record<string,{scope:string,reason:string,tier:string|null}>}=JSON.parse(readFileSync(process.argv[3]??'data/events/semantic_review.json','utf8'));
for(const e of events){
 const s=createInitialState(e.countryFilter?.[0]??'middle_income_semi_periphery',2);
 const bounds:Record<string,[number,number]>={};
 for(const t of e.triggers){
  if(!Number.isFinite(metric(s,t.metric)))throw Error('unknown:'+e.id);
  const b=bounds[t.metric]??[-Infinity,Infinity];if(t.op==='>='||t.op==='>'||t.op==='==')b[0]=Math.max(b[0],t.value+(t.op==='>'?1e-7:0));
  if(t.op==='<='||t.op==='<'||t.op==='==')b[1]=Math.min(b[1],t.value-(t.op==='<'?1e-7:0));bounds[t.metric]=b;
 }
 const premise=claims[e.id]??{};
 for(const c of e.choices){
  const v=periodDemand(s,c.demand!,720), reviewed=ed.options[e.id+'.'+c.id];
  console.log(JSON.stringify({id:e.id,choice:c.id,phase:e.phase,acts:[e.minAct,e.maxAct],country:e.countryFilter??'*',track:classifyEventTrack(e),
   topic:ed.cards[e.id].topic,narrativeScope:ed.cards[e.id].scope,otherGuards:ed.cards[e.id].other??[],
   reviewedScope:reviewed?.scope??null,reviewReason:reviewed?.reason??null,
   triggers:e.triggers.map(t=>[t.metric,t.op,t.value]),declaredPremises:Object.keys(premise),coveredByTriggers:Object.entries(premise).every(([k,min])=>(bounds[k]?.[0]??-Infinity)>=min),
   nonTime:e.triggers.some(t=>!['turn','act','phase'].includes(t.metric)),intervalsValid:Object.values(bounds).every(([lo,hi])=>lo<=hi),validQuote:Object.values(v).every(n=>Number.isSafeInteger(n)&&n>=0)&&v.durationHours>0,
   costing:c.demandTier??'inferred',scopeStatus:c.demandTier?'explicit-policy':'inferred-not-editorially-certified',
   broadScopeText:/全城|跨厂|各厂|多地|全市|全区|各区|广场|全国|成千上万/.test(c.label)}));
 }
}
