import {it,expect}from'vitest';
import {createHash}from'node:crypto';
import register from '../../../data/events/semantic_review.json';
import {dispatchCandidate,events,metric}from'../contradictionEngines';
import {createInitialState,listCountries,QUARTER}from'../index';
import {currentClaimsHold}from'../worldPremises';
import type {V4State}from'../../../data/schema/data_contract';
import {initializeSovereignty}from'../cyberSurveillance';
import {emptyPolicies,type PolicyId}from'../policyModifiers';
import {ensureDemographics}from'../demographics';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const bases=listCountries().map(c=>createInitialState(c.id,1));
function put(s:V4State,k:string,n:number){
 if(k.startsWith('story.')){s.storyFlags![k.slice(6)]=Boolean(n);return}
 if(k==='turn'){s.clock.elapsedHours=(n-1)*QUARTER;return}
 if(k==='funds'){s.resources.funds=Math.max(0,Math.ceil(n*Math.max(100,Math.round(s.nationalScale.medianMonthlyIncome))))+s.finance.restrictedCash;return}
 if(k==='exposureHeat'){for(const c of s.cadreRoster)if(c.status==='active')c.exposureHeat=n;return}
 if(k==='avgCadreLoyalty'){for(const c of s.cadreRoster)if(c.status==='active')c.loyalty=n;return}
 if(k==='regionMinHealth'){for(const r of s.regions??[])r.supplyHealth=n;return}
 if(k==='verificationBacklog'){s.organization.serviceRegister??={members:100,newcomers:0,helpers:100,verificationBacklog:0};s.organization.serviceRegister.verificationBacklog=Math.max(0,n);return}
 if(k==='treasuryOperatingGap'||k==='treasuryLiquidMonths'||k==='treasuryDebtRatio'){
  const b=s.finance.stateBudget??={opening:0,openingDebt:0,cash:100000,debt:0,bonds:0,principal:0,receipts:{dividend:100000,grainSales:0,businessTax:0,trade:0},spending:{maintenance:100000,construction:0,defense:0,welfare:0,experts:0,party:0,interest:0,subsidy:0,errors:0},income:100000,expenses:100000,investmentRatio:0};
  if(b.expenses<=0)b.expenses=100000;
  if(b.income<=0)b.income=100000;
  if(k==='treasuryOperatingGap'){
   const gap=Math.max(0,Math.min(99,n));
   const prevDebtRatio=b.debt/Math.max(1,b.income*12);
   b.income=Math.max(1,Math.round(b.expenses*(1-gap/100)));
   b.debt=Math.max(0,Math.round(prevDebtRatio*b.income*12));
   return;
  }
  if(k==='treasuryLiquidMonths'){b.cash=Math.max(0,Math.round(n*b.expenses));return}
  if(k==='treasuryDebtRatio'){b.debt=Math.max(0,Math.round(n*b.income*12/100));return}
 }
 if(k==='bufferFoodMonths'||k==='bufferEnergyMonths'||k==='bufferIndustryMonths'){
  const d=ensureDemographics(s);const idx=k==='bufferFoodMonths'?0:k==='bufferEnergyMonths'?1:2;
  const nodeStock=s.strategicNetwork.nodes.reduce((v,nd,i)=>v+((idx===0&&nd.serviceId==='medical_food'||idx===1&&nd.serviceId==='power_cloud'||idx===2&&(nd.serviceId==='port_coldchain'||nd.serviceId==='gig_delivery'))?nd.inventoryDays*(100/(30*6*(idx===2?2:1)))+(s.strategicNetwork.transit?.[i]??0):0),0);
  if(n*100<nodeStock){for(const nd of s.strategicNetwork.nodes)nd.inventoryDays=0;if(s.strategicNetwork.transit)s.strategicNetwork.transit.fill(0);d.buffers[idx].stock=Math.max(0,n*100);}
  else d.buffers[idx].stock=Math.max(0,n*100-nodeStock);
  d.buffers[idx].bufferMonths=d.buffers[idx].stock/100;return;
 }
 if(k==='publicOwnershipShare'||k==='coopOwnershipShare'||k==='privateOwnershipShare'){
  const d=ensureDemographics(s);const own=d.ownership!;
  const target=Math.max(0,Math.min(100,n))/100;
  const col=k==='publicOwnershipShare'?0:k==='coopOwnershipShare'?1:2;
  const other=col===2?0:2;
  d.employed=1000000;
  for(const row of own.cells)for(const cell of row)cell.fill(0);
  own.cells[0][0][col]=Math.round(1000000*target);
  own.cells[0][0][other]=1000000-own.cells[0][0][col];
  return;
 }
 if(k==='expropriationProgress'||k==='coopProgress'){const d=ensureDemographics(s);d[k]=Math.max(0,Math.min(1,n/100));return}
 if(k==='realWageIndex'||k==='cpiIndex'){const d=ensureDemographics(s);d[k]=Math.max(0.01,n/100);return}
 if(k==='informalShare'){const d=ensureDemographics(s);d.informal=Math.max(0,Math.round(d.laborForce*Math.max(0,Math.min(100,n))/100));d.formal=Math.max(0,d.laborForce-d.informal);return}
 if(k==='scadaSovereignty'||k==='clearingAutonomy'||k==='counterDisinfoResilience'||k==='digitalAuditCoverage'||k==='auditQueue'){
  const c=initializeSovereignty(s);(c as unknown as Record<string,number>)[k]=Math.max(0,n);return;
 }
 if(k.startsWith('policyMaturity_')){
  const pid=k.slice('policyMaturity_'.length) as PolicyId;
  s.policies??=emptyPolicies();
  s.policies.entries[pid]={id:pid,source:'test',grade:'full_success',receipt:'r:'+pid,at:0,target:1,m:Math.max(0,Math.min(1,n/100))};
  return;
 }
 for(const v of [s.p1,s.p2,s.params,s.resources,s.international,s.parliament,s.enemyOps,s.cyber,s])if(v&&typeof Reflect.get(v,k)==='number'){Reflect.set(v,k,n);return}
 throw Error('no fixture for metric '+k);
}
it('10095 normalized texts and every reviewed option are individually pinned; changed text must be re-reviewed',()=>{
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
  if(e.countryFilter&&!e.countryFilter.includes(base.countryId)){
   const s=structuredClone(base);s.phase=e.phase;s.act=e.minAct;s.clock.stage=e.phase===2?'act4':e.id.startsWith('EV_V13_UPR_')?'act3b':e.minAct===3?'act3a':e.minAct===2?'act2':'act1';
   expect(dispatchCandidate(s,e),e.id).toBe(false);continue;
  }
  const s=structuredClone(base);s.phase=e.phase;s.act=e.minAct;s.clock.stage=e.phase===2?'act4':e.id.startsWith('EV_V13_UPR_')?'act3b':e.minAct===3?'act3a':e.minAct===2?'act2':'act1';
  s.activeEventIds=[];s.eventInstances=[];s.triggeredEventHistory={};for(const f of e.requireFlags??[])s.storyFlags![f.replace(/^!/,'')]=!f.startsWith('!');
  const b:Record<string,[number,number]>={};
  for(const t of e.triggers){
   const i=b[t.metric]??[-Infinity,Infinity];
   if(t.op==='>='||t.op==='>'||t.op==='==')i[0]=Math.max(i[0],t.value+(t.op==='>'?1:0));
   if(t.op==='<='||t.op==='<'||t.op==='==')i[1]=Math.min(i[1],t.value-(t.op==='<'?1:0));
   b[t.metric]=i;
  }
  for(const [k,[lo,hi]]of Object.entries(b))put(s,k,Math.min(hi,Math.max(lo,metric(s,k))));
  expect(dispatchCandidate(s,e),e.id+':'+s.countryId).toBe(true);
  for(const[k,[lo,hi]]of Object.entries(b)){
   const x=metric(s,k);if(Number.isFinite(lo)&&lo>0){put(s,k,lo-1);expect(dispatchCandidate(s,e),e.id+':'+k).toBe(false)}
   if(Number.isFinite(hi)){put(s,k,hi+1);expect(dispatchCandidate(s,e),e.id+':'+k).toBe(false)}
   put(s,k,x);
  }
  s.activeEventIds=[e.id];expect(dispatchCandidate(s,e)).toBe(false);
 }
},120000);
it('anniversary never appears at month 2/11/13; expired service conditions and calendar are current premises',()=>{
 const s=structuredClone(bases[0]);s.phase=2;s.act=4;s.clock.stage='act4';
 for(const n of [2,11,12,13,24]){s.p2.consolidationTurnsSurvived=n;expect(currentClaimsHold(s,'EV_P6_P2_24')).toBe(n===12)}
 for(const n of [54.999,55,55.001]){s.p2.cityMaintenance=n;expect(currentClaimsHold(s,'EV_P2_EXPERT_SABOTAGE')).toBe(n<=55)}
});
