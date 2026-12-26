import {readFileSync,existsSync} from 'node:fs';
import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NationalRegister} from '../../client/components/EncryptedChannelWindow';
import {TaskBoardWindow} from '../../client/components/TaskBoardWindow';
import {createDefaultOrders,createInitialState,stepTurn,listCountries,deserializeState,serializeState,buildClientView} from '../simulation';
import {availableWorkforce} from '../workforcePlanner';
import {worklines,worklineDimensions,byLine} from '../stanceSystem';
import {computeBudgetPreview,previewPeriod,responseCost} from '../operatingBudget';
import {eventCatalog,periodDemand} from '../eventDeployment';
import {advanceDemographics,assertCensus,ensureDemographics} from '../demographics';
import {buildNationalProfile} from '../nationalProfile';
import {assertPopulationConservation} from '../classMatrix';
import {eventTopic} from '../eventTopics';
import {fairSeat} from '../contradictionEngines';
import {advanceRegions} from '../regionalNodes';
import {auditView} from '../viewAudit';
import {MONTH,QUARTER,YEAR} from '../simulationClock';
import {playerOrders} from '../../../scripts/run-montecarlo';
import type {WorkforcePlan} from '../../../data/schema/data_contract';
import cfg from '../../../data/balance/v4_balance.json';

const fresh=()=>createInitialState('middle_income_semi_periphery',1);
const sum=(v:number[])=>v.reduce((a,b)=>a+b,0);
it('十二线同专长同人手对照，专业小组与产业群众线的本处和覆盖分离',()=>{
  const s=fresh(),leader=s.cadreRoster[0];
  const result=byLine(id=>{
    leader.specialty=id;leader.competence=95;
    const plan={hours:720,reservations:[{id,hours:720,professionalStaff:2,centralIds:[leader.id],members:25,newcomers:0,helpers:0}]} as WorkforcePlan;
    return worklineDimensions(s,plan,{[id]:1,infrastructure:1})[id];
  });
  expect(Object.keys(result)).toHaveLength(12);
  for(const core of [result.underground_network,result.interparty_diplomacy]){
    for(const mass of [result.hub_factory_cells,result.economic_agitation,result.peripheral_mutual_aid]){
      expect(core.localEfficiency-mass.localEfficiency).toBeGreaterThan(.4);
      expect(core.regionalBreadth-mass.regionalBreadth).toBeGreaterThan(.4);
    }
  }
});
it('一键分配九成，精干线不收外围报销、物料或额外设施费，不给虚增产出',()=>{
  const s=fresh(),o=createDefaultOrders(s,true);
  expect(sum(worklines.map(k=>o.allocations[k].helpers))).toBe(Math.floor(.9*availableWorkforce(s).helpers));
  for(const id of worklines)if(!cfg.work.profiles[id].helperRequired)expect(o.allocations[id].helpers).toBe(0);
  const before=previewPeriod(s,o);
  o.allocations.underground_network.helpers=20;
  const after=previewPeriod(s,o);
  expect(before.preview.expenses).toEqual(after.preview.expenses);
  expect(before.work).toEqual(after.work);
  const view=buildClientView(s,o);
  expect(view.worklinePreviews!.underground_network.helperWarning).toContain('不增效且不收费');
  auditView(view);
});
const original='save/火种原始存档副本.json';
it('财务与编组首帧、急件挤占提醒和预览随机流',()=>{
  const s=fresh(), orders=createDefaultOrders(s,true),noop=()=>{};
  orders.allocations.underground_network.helpers=10;
  const view=buildClientView(s,orders),available=availableWorkforce(s);
  const empty={members:0,helpers:0,professionalStaff:0};
  const board=(requestedTab:'worklines'|'stances_finance')=>renderToStaticMarkup(createElement(TaskBoardWindow,{
    view,orders,requestedTab,deployableCentral:s.cadreRoster.length,usedCentral:0,totalLocalStaff:s.organization.local.active,
    usedLocalStaff:0,availableWorkforce:available,usedMembers:0,usedHelpers:0,eventLocked:empty,worklineOverbooked:empty,
    activeCampaigns:[],nextFundingHour:{},currentHour:0,donationAdvance:0,readinessChecklist:[],
    onCompressWorklinesToFit:noop,onUpdateAllocation:noop,onUpdateWorklineFocusRegion:noop,onUpdateDiplomacyTarget:noop,
    onAddCadreToWorkline:noop,onRemoveCadreFromWorkline:noop,onResetAllocations:noop,onAutoDistribute:noop,
    onToggleBeginClimax:noop,onUpdateClimaxOrders:noop,onUpdateEmergencyFunding:noop,
  }));
  expect(board('worklines')).toContain('不增效且不收费');
  const ledger=board('stances_finance');
  for(const label of ['停收必付底座跑道','按当前排班月净额','按此计划暂不耗用储备'])expect(ledger.includes(label),label).toBe(true);
  s.resources.funds=0;
  const before=serializeState(s);
  const warning=buildClientView(s,playerOrders(s,'最贵90')).budgetPreview!.warnings[0];
  expect(warning).toMatch(/未签急件预计自由结余.*挤占.*改选轻档或暂缓/);
  expect(serializeState(s)).toBe(before);
});
it('短班迁入，建档满一年后国情页展示同比和双工资',()=>{
  const s=fresh();
  delete s.demographics;
  s.clock.elapsedHours=6;
  const html=()=>renderToStaticMarkup(createElement(NationalRegister,{profile:buildNationalProfile(s)}));
  advanceDemographics(s,YEAR-6);
  expect(html()).toContain('暂无同比');
  advanceDemographics(s,MONTH+6);
  const result=html();
  for(const label of ['动态国情核算','较一年前','名义月薪中位数','按建档基价折算的实际月薪'])expect(result.includes(label),label).toBe(true);
  expect(ensureDemographics(s).history).toHaveLength(13);
});
it.skipIf(!existsSync(original))('东溟原件只读迁移，两次载入逐字相等，零急件可恢复且重案报价有序',()=>{
  const raw=readFileSync(original,'utf8'),old=JSON.parse(raw),s=deserializeState(raw);
  // The user-owned file is a live reference, not a frozen T8 fixture. If it has
  // reached P2, retain the same migration/ledger checks on that actual snapshot.
  if(old.phase===2){
    expect(s.turn).toBe(old.turn);
    for(const key of ['resources','clock','nationalScale'] as const)expect(s[key]).toEqual(old[key]);
    for(const key of ['restrictedCash','obligations','settledThroughHour','recurringGrants'] as const)
      expect(s.finance[key]).toEqual(old.finance[key]);
    expect(serializeState(deserializeState(serializeState(s)))).toBe(serializeState(s));
    expect(s.eventInstances.every(x=>x.openedAtHour<=s.clock.elapsedHours&&x.expiresAtHour>x.openedAtHour)).toBe(true);
    const b=computeBudgetPreview(s,{});
    expect(b.operatingNet).toBe(b.projectedClosingCash-b.openingCash-b.income.emergency);
    let next=s;
    for(let i=0;i<4&&!next.ending;i++){
      next=stepTurn(next,{});
      assertCensus(ensureDemographics(next));assertPopulationConservation(next);
      expect(next.lastBudget!.projectedClosingCash+(next.lastBudget!.eventAdjustment??0)).toBe(next.resources.funds);
    }
    expect(readFileSync(original,'utf8')).toBe(raw);
    return;
  }
  expect(s.turn).toBe(8);
  for(const key of ['finance','resources','clock','nationalScale','standingOrders','eventInstances','randomStreams'] as const)expect(s[key]).toEqual(old[key]);
  expect(s.demographics!.origin).toBe(13680);
  expect(serializeState(deserializeState(serializeState(s)))).toBe(serializeState(s));
  const b=computeBudgetPreview(s,{}),inc=sum(Object.values(b.income));
  expect(b.operatingNet).toBeGreaterThan(300000);
  expect(b.expenses.relief/inc).toBeGreaterThan(.08);
  expect(b.expenses.relief/inc).toBeLessThan(.16);
  const fieldShare=(b.expenses.fieldAllowance!+b.expenses.worklineMaterials!)/inc;
  expect(fieldShare).toBeGreaterThan(.24);
  expect(fieldShare).toBeLessThan(.32);
  const price=1+.36*s.p1.inflationRate!/100+.22*s.p1.economicCrisis/100;
  const costs=new Map<string,number>();
  for(const e of eventCatalog.values())for(const choice of e.choices){
    const d=choice.demand!;
    costs.set(d.scope!,responseCost(periodDemand(s,d,720),price,5400));
  }
  expect(costs.get('field_intense')).toBeGreaterThan(costs.get('public_forum')!);
  expect(costs.get('public_forum')).toBeGreaterThan(costs.get('field_normal')!);
  expect(Math.max(...costs.values())).toBeLessThan(200000);
  let next=s;
  for(let i=0;i<4;i++)next=stepTurn(next,{});
  expect(next.lastBudget!.runwayMonths).toBeGreaterThan(2);
  expect(readFileSync(original,'utf8')).toBe(raw);
});
it.each(listCountries())('$codeName 六表及政治账闭合，固定冲击季度/月度/六小时同人头',c=>{
  const a=createInitialState(c.id),b=structuredClone(a),d=structuredClone(a);
  for(const state of [a,b,d]){
    state.p1.capacityUtilization=.52;state.p1.employmentRate=.54;state.p1.economicCrisis=94;state.p1.capitalFlight=93;
  }
  for(const [s,h] of [[a,QUARTER],[b,MONTH],[d,6]] as const){
    for(let t=0;t<QUARTER;t+=h)advanceDemographics(s,h);
    const x=s.demographics!;
    assertCensus(x);assertPopulationConservation(s);
    expect(sum(Object.values(s.popGroups).map(g=>g.popShare))).toBe(1);
    expect(sum(Object.values(s.industryShares))).toBe(100);
    expect(x.unemployed).toBeGreaterThan(x.base.unemployed);
    expect(x.employmentSectorShares.industry).toBeLessThan(x.base.sectors[1]/x.base.employed);
    expect(x.buffers[1].stock).toBeLessThan(c.industryResources[1].bufferMonths*100);
    for(const key of ['total','adults','laborForce','unemployed','sectors','occupations','employmentStatus','livelihoods','informal','formal'] as const)
      expect(x[key]).toEqual(a.demographics![key]);
  }
  advanceDemographics(a,YEAR-QUARTER);
  expect(buildClientView(a).nationalProfile.yearly?.total).toBe(c.nationalDemographics.total);
});
it('净迁出不会注销已登记成员，未结盟名册不得为负',()=>{
  const s=createInitialState('emerging_bureaucratic',1);
  s.parliament.independentMembers+=s.parliament.nonaligned-1;
  s.parliament.nonaligned=1;
  advanceDemographics(s,QUARTER);
  expect(s.parliament.nonaligned).toBe(0);
  assertPopulationConservation(s);
});
it('全库完整归类，五域持续合格九席内均出件，失去资格清零',()=>{
  const s=fresh(),events=[...eventCatalog.values()];
  expect(events).toHaveLength(10095);
  expect(events.every(e=>eventTopic(e).tags.length)).toBe(true);
  const rows=(['A','I','S','M','G'] as const).map(domain=>({track:'crisis' as const,limit:3,rank:50,e:events.find(e=>eventTopic(e).domain===domain)!}));
  const rng=s.randomStreams!.events;
  expect(new Set(Array.from({length:9},()=>eventTopic(fairSeat(s,rows).e).domain)).size).toBe(5);
  fairSeat(s,rows.slice(1));
  expect(s.dispatchFairness!.crisis!.age.A).toBe(0);
  expect(s.randomStreams!.events).toBe(rng);
});
it('七国前十期按实际新实例计数，农业与非骑手服务均能遇见',()=>{
  const farms=new Set<string>(),service=new Set<string>();
  for(const c of listCountries()){
    let s=createInitialState(c.id,1);
    for(let i=0;i<10&&!s.ending;i++){
      for(const x of s.eventInstances){
        if(x.eventId.startsWith('EV_V11_AGR_'))farms.add(x.id);
        if(x.eventId.startsWith('EV_V11_SRV_'))service.add(eventTopic(eventCatalog.get(x.eventId)!).tags[0]);
      }
      s=stepTurn(s,playerOrders(s,'十线90'));
    }
  }
  expect(farms.size).toBeGreaterThan(5);expect(service.size).toBeGreaterThan(3);
},30000);
it('同样的全国信任，驻点和行业不同的地区分开推进',()=>{
  const s=fresh(),work=byLine(()=>0);
  work.rural_outreach=1;
  for(const node of s.strategicNetwork.nodes)node.institutionalTrust=85;
  for(let i=0;i<6;i++)advanceRegions(s,QUARTER,work);
  const org=(id:string)=>s.regions!.find(r=>r.role===id)!.workerOrg;
  expect(org('rural_granary')-org('garrison_rail')).toBeGreaterThan(20);
  expect(new Set(s.regions!.map(r=>r.hubStatus)).size).toBeGreaterThan(1);
});
