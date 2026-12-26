import {it,expect} from 'vitest';
import {createInitialState,buildClientView,listCountries,serializeState,deserializeState,stageLamps,getEventChoiceDemand}from '../index';
import claims from '../../../data/events/current_claims.json';
import {worldTier,currentClaimsHold}from '../worldPremises';
import {events,drawEvents,eventAllowed,metric} from '../contradictionEngines';
import {periodDemand}from '../eventDeployment';
const req:Record<string,Record<string,number>>=claims;
const priceId='EV_P5_PARL_12';
it('全库：非时间前提、非空区间、可计算人力和时长；普遍物价失控断言不依赖事件编号',()=>{
 let choices=0;
 const sampleByCountry=new Map<string, ReturnType<typeof createInitialState>>();
 const sampleOf=(cid:string)=>{let v=sampleByCountry.get(cid);if(!v){v=createInitialState(cid as any,2);sampleByCountry.set(cid,v);}return v;};
 for(const e of events){
  expect(e.triggers.some(t=>!['turn','act','phase'].includes(t.metric)),e.id).toBe(true);
  const s=sampleOf(e.countryFilter?.[0]??'middle_income_semi_periphery');
  const bounds:Record<string,[number,number]>={};
  for(const t of e.triggers){
   expect(Number.isFinite(metric(s,t.metric)),e.id).toBe(true);
   const b=bounds[t.metric]??[-Infinity,Infinity], eps=1e-7;
   if(t.op==='>='||t.op==='=='||t.op==='>')b[0]=Math.max(b[0],t.value+(t.op==='>'?eps:0));
   if(t.op==='<='||t.op==='=='||t.op==='<')b[1]=Math.min(b[1],t.value-(t.op==='<'?eps:0));bounds[t.metric]=b;
   expect(b[0],e.id).toBeLessThanOrEqual(b[1]);
  }
  if(/物价失控|物价脱缰/.test(e.title+e.summary))expect(req[e.id]?.inflationRate,e.id).toBeGreaterThanOrEqual(75);
  for(const c of e.choices){choices++;const v=periodDemand(s,c.demand!,720);expect(Object.values(v).every(n=>Number.isSafeInteger(n)&&n>=0),e.id+'.'+c.id).toBe(true);expect(v.durationHours).toBeGreaterThan(0);}
 }
 expect(events.length).toBeGreaterThanOrEqual(1995);
 expect(choices).toBe(events.length * 4);
}, 60000);
it('七国 × 声明式前提：低于门槛的卡在筛选、前端和旧存档不可见，刚好到线不被误杀',()=>{
 for(const c of listCountries())for(const[id,criteria]of Object.entries(req)){
  const e=events.find(x=>x.id===id)!;
  if(e.countryFilter&&!e.countryFilter.includes(c.id))continue;
  const s=createInitialState(c.id,2);s.phase=e.phase;s.act=e.minAct;
  s.clock.stage=e.minAct===3?'act3a':e.minAct===2?'act2':'act1';
  s.eventInstances=[{id:'old',eventId:id,openedAtHour:0,expiresAtHour:720}];s.activeEventIds=[id];
  for(const f of e.requireFlags??[])if(!f.startsWith('!'))s.storyFlags![f]=true;
  Object.assign(s.p1,criteria);
  expect(currentClaimsHold(s,id)).toBe(true);
  for(const[k,t]of Object.entries(criteria)){
   Reflect.set(s.p1,k,t-.01);
   expect(eventAllowed(s,e)).toBe(false);
   expect(buildClientView(s).activeEvents).toHaveLength(0);
   const lamp=stageLamps(s).find(x=>x.key===k);
   if(lamp)expect(lamp.tierText).toBe(worldTier(t-.01));
   if(id===priceId && k==='inflationRate'){
    const recovered=deserializeState(serializeState(s));expect(recovered.eventInstances).toHaveLength(0);
    expect(recovered.resources.funds).toBe(s.resources.funds);
   }
   Reflect.set(s.p1,k,t);
  }
  expect(buildClientView(s).activeEvents).toHaveLength(1);
 }
},60000);
it('平静时可无急件、无四轨硬配；一项单独价格冲击不会强开议会或其他三轨',()=>{
 const s=createInitialState('middle_income_semi_periphery',1);
 Object.assign(s.p1,{bourgeoisChaos:0,rivalPartyChaos:0,economicCrisis:0,inflationRate:0,fiscalDeficit:0,capitalFlight:0,spontaneity:0,fatigue:0,peripheralCoverage:0,partyUnity:100,policeStingMeter:0});
 for(const r of s.regions!)r.supplyHealth=100;
 s.parliament.parliamentaryArenaHeat=0;s.parliament.notices=[];s.cyber!.surveillanceHeat=0;s.enemyOps.recentActions=[];
 s.storyFlags={};s.activeEventIds=[];s.eventInstances=[];s.triggeredEventHistory={};
 drawEvents(s);expect(s.activeEventIds).toHaveLength(0);
 s.p1.inflationRate=85;s.p1.economicCrisis=66;drawEvents(s);
 const cards=buildClientView(s).activeEvents;expect(cards.length).toBeGreaterThan(0);expect(cards.every(c=>c.track==='crisis')).toBe(true);
});
it('公共听证与单纯递交申请分级，同规模多年存档与新局共用一个可复测报价',()=>{
 const s=createInitialState('middle_income_semi_periphery',1);
 const base=getEventChoiceDemand('EV_P5_PARL_20','C').demand;
 const opening=periodDemand(s,base,720);
 expect(opening).toMatchObject({members:36,helpers:96,professionalStaff:2,durationHours:30});
 s.resources.members=583;const mid=periodDemand(s,base,720);expect(mid.members).toBeGreaterThan(opening.members);
 s.resources.members=6000;expect(periodDemand(s,base,720).members).toBeGreaterThan(mid.members);
 expect(getEventChoiceDemand('EV_U07_SLUM_DEMOLITION','B').demand.members).toBeLessThan(base.members);
});
it('玩家截图情景旧存档迁移：物价低位时自动清退不信任案且重抽不再出现',()=>{
 const s=createInitialState('middle_income_semi_periphery',1);
 s.resources.members=583;
 s.p1.economicCrisis=42; s.p1.inflationRate=24; s.p1.bourgeoisChaos=38;
 s.eventInstances=[{id:priceId+'@0',eventId:priceId,openedAtHour:0,expiresAtHour:2160}];
 s.activeEventIds=[priceId];
 const recovered=deserializeState(serializeState(s));
 expect(recovered.activeEventIds).not.toContain(priceId);
 expect(recovered.resources.funds).toBe(s.resources.funds);
 const lamps=stageLamps(recovered);
 expect(lamps.find(l=>l.key==='inflationRate')?.tierText).toBe('低位');
 expect(lamps.find(l=>l.key==='economicCrisis')?.tierText).toBe('中等');
 drawEvents(recovered);
 expect(recovered.activeEventIds).not.toContain(priceId);
});
it('重建期反扑与里程碑不再被错轨静默吞没：高反扑与一周年都能正常显现',()=>{
 const s=createInitialState('welfare_industrial',1);
 s.phase=2; s.act=4; s.clock.stage='act4'; s.p2.unlocked=true;
 s.p2.cityMaintenance=92; s.p2.specialistUsability=90; s.p2.cadreCorruption=10; s.p2.postWinRelaxation=12;
 s.p2.newLaborDiscipline=92; s.p2.oldRemnantCounterattack=62; s.p2.consolidationTurnsSurvived=4;
 for(const r of s.regions!)r.supplyHealth=90;
 s.activeEventIds=[]; s.eventInstances=[]; s.triggeredEventHistory={};
 drawEvents(s);
 expect(s.activeEventIds.length).toBeGreaterThan(0);
 // Month-12 anniversary appears even in a calm, well-governed republic
 s.p2.oldRemnantCounterattack=12; s.p2.consolidationTurnsSurvived=12;
 s.activeEventIds=[]; s.eventInstances=[]; s.triggeredEventHistory={};
 drawEvents(s);
 expect(s.activeEventIds).toContain('EV_P6_P2_24');
});
it('三类公共动员体量档位（社区/跨厂听证/全市民生）严格递增且随组织壮大放量',()=>{
 const s=createInitialState('middle_income_semi_periphery',1);
 const comm=getEventChoiceDemand('EV_M4_21','D').demand;
 const forum=getEventChoiceDemand('EV_P5_PARL_20','C').demand;
 const city=getEventChoiceDemand('EV_M2_19_COMMUNE_CHARTER_VOTE','B').demand;
 expect(periodDemand(s,comm,720).members).toBeLessThan(periodDemand(s,forum,720).members);
 expect(periodDemand(s,forum,720).members).toBeLessThan(periodDemand(s,city,720).members);
 const cityOpen=periodDemand(s,city,720);
 s.resources.members=6000;
 const cityBig=periodDemand(s,city,720);
 expect(cityBig.members).toBeGreaterThan(cityOpen.members*1.8);
 expect(cityBig.helpers).toBeGreaterThan(cityOpen.helpers*1.8);
});
