import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createInitialState,serializeState,deserializeState,buildClientView,listCountries} from '../simulation';
import {assertPopulationConservation} from '../classMatrix';
import {advanceDemographics,assertCensus,ensureDemographics,registerOwnershipTransfer,assertOwnership} from '../demographics';
import {buildNationalProfile} from '../nationalProfile';
import {lifelineViews,lifelineIds,publicServiceProjection,projectLifelines} from '../modernSupplyChain';
import {NationalRegister} from '../../client/components/EncryptedChannelWindow';
import {MONTH,QUARTER} from '../simulationClock';
import {byLine} from '../stanceSystem';
import {auditView} from '../viewAudit';
const total=(xs:number[])=>xs.reduce((n,x)=>n+x,0);
const fresh=()=>createInitialState('emerging_bureaucratic',1);
it.each(listCountries())('$codeName 建档时权属待核，逐月建账后六表、交叉账和成人名册闭合',c=>{
  const s=createInitialState(c.id,1);
  s.phase=2;
  const old=structuredClone(s.demographics!);
  delete s.demographics!.ownership;
  const d=ensureDemographics(s);
  const r=d.ownership!;
  assertOwnership(d,r);assertCensus(d);assertPopulationConservation(s);
  for(const k of ['total','adults','laborForce','employmentStatus','sectors','occupations','livelihoods','base','history','origin'] as const)
    expect(d[k]).toEqual(old[k]);
  expect(total(r.cells.flat().map(cell=>cell[4]))).toBe(d.employed);
  expect(r.cells.flat().every(cell=>cell.slice(0,4).every(n=>n===0))).toBe(true);
  expect(d.expropriationProgress).toBe(0);expect(d.coopProgress).toBe(0);
  const quarterly=structuredClone(s);
  for(let month=1;month<=24;month++){
    advanceDemographics(s,MONTH);
    assertCensus(d);assertPopulationConservation(s);
    expect(total(Object.values(s.popGroups).map(g=>g.popShare))).toBe(1);
    expect(total(Object.values(s.industryShares))).toBe(100);
    const unknown=total(d.ownership!.cells.flat().map(cell=>cell[4]))/d.employed;
    if(month===1){
      expect(d.expropriationProgress).toBeCloseTo(.35);
      expect(unknown).toBeCloseTo(.25,1);
    }
    if(month===24){
      expect(unknown).toBeLessThan(.05);
      expect(d.expropriationProgress).toBeGreaterThan(.85);
      expect(d.expropriationProgress).toBeLessThan(.92);
      expect(d.reform!.emigrated).toBeGreaterThan(0);
    }
    if(month%3===0){
      advanceDemographics(quarterly,QUARTER);
      expect(quarterly.demographics!.employmentStatus).toEqual(d.employmentStatus);
      expect(quarterly.demographics!.ownership).toEqual(d.ownership);
    }
  }
});
it('东溟玩家档改制仅初始化一次，三、十二、二十四月在业与迁出有来源',()=>{
  const path='save/火种原始存档副本.json';
  const raw=readFileSync(path,'utf8'),old=JSON.parse(raw),s=deserializeState(raw);
  const d=s.demographics!;
  expect(s.nationalScale).toEqual(old.nationalScale);expect(s.resources).toEqual(old.resources);
  expect(d.history).toEqual(old.demographics.history);
  expect(serializeState(deserializeState(serializeState(s)))).toBe(serializeState(s));
  auditView(buildClientView(s));
  expect(d.reform!.hours).toBe(3*MONTH);
  expect(d.reform!.emigrated).toBe(0);
  for(const month of [3,12,24]){
    const dt=month*MONTH-d.reform!.hours;
    if(dt)advanceDemographics(s,dt);
    assertCensus(d);assertPopulationConservation(s);
    const profile=buildNationalProfile(s),former=profile.groups.filter(x=>x.oldRulingClass);
    expect(profile.industryBeforeReform).toEqual(old.industryShares);
    expect(profile.industryCurrent).toEqual(s.industryShares);
    expect(total(former.map(x=>x.preReformPeople))).toBe(1752963);
    const remaining=total(former.map(x=>x.people));
    expect(remaining).toBeGreaterThan(month===3?750000:180000);
    expect(remaining).toBeLessThan(month===3?950000:300000);
    expect(total(profile.groups.map(x=>x.people))).toBe(d.employed);
    expect(d.employmentStatus[1]).toBeLessThan(old.demographics.employmentStatus[1]);
    expect(d.employmentStatus[0]).toBeGreaterThan(old.demographics.employmentStatus[0]);
    expect(profile.groups.find(x=>x.id==='small_employers')!.people).toBeGreaterThan(1500000);
    expect(profile.groups.find(x=>x.id==='self_employed')!.people).toBeGreaterThan(7000000);
    const [pub,coop,priv,mixed,unknown]=profile.ownership!.totals;
    expect(Math.min(pub,coop,priv,mixed,unknown)).toBeGreaterThan(0);
    if(month>=12){
      expect(unknown/profile.demographics.employed).toBeLessThan(.05);
      expect(s.industryShares.virtual_finance_realestate).toBeGreaterThan(5);
      expect(s.industryShares.virtual_finance_realestate).toBeLessThan(7);
      expect(d.reform!.emigrated).toBeGreaterThan(0);
    }
  }
  expect(readFileSync(path,'utf8')).toBe(raw);
});
it('改制速度随核算、保供、工农联盟和反扑变化，资本外逃带动真实迁出',()=>{
  const simulate=(kind:'plan'|'nep'|'defense'|'idle',flight=0,resistance=0)=>{
    const s=fresh();s.phase=2;
    const d=ensureDemographics(s);
    s.p1.capitalFlight=flight;d.baseline.flight=flight;
    s.p2.oldRemnantCounterattack=resistance;
    const lines={plan:['hub_factory_cells','specialist_oversight','intel_audit_discipline'],
      nep:['rural_outreach','interparty_diplomacy','peripheral_mutual_aid'],defense:['city_supply_defense'],idle:[]};
    advanceDemographics(s,QUARTER,byLine(id=>Number((lines[kind] as string[]).includes(id))));
    assertCensus(d);assertPopulationConservation(s);
    return d;
  };
  const plan=simulate('plan'),nep=simulate('nep'),idle=simulate('idle'),flight=simulate('plan',100);
  expect(plan.expropriationProgress).toBeGreaterThan(idle.expropriationProgress);
  expect(plan.reform!.auditCoverage).toBeGreaterThan(idle.reform!.auditCoverage);
  expect(simulate('defense').expropriationProgress).toBeGreaterThan(idle.expropriationProgress);
  expect(simulate('plan',0,100).expropriationProgress).toBeLessThan(plan.expropriationProgress);
  expect(nep.expropriationProgress).toBeLessThan(idle.expropriationProgress);
  expect(nep.coopProgress).toBeGreaterThan(idle.coopProgress);
  expect(flight.reform!.emigrated/plan.reform!.emigrated).toBeCloseTo(1.5,3);
  expect(flight.total).toBeLessThan(plan.total);
  expect(flight.adults).toBeLessThan(plan.adults);
  expect(flight.employed).toBeLessThan(plan.employed);
});
it('按同一行业、同一主业收入关系核定单位控制形态；拒绝无余额或重复登记',()=>{
  const s=fresh();s.phase=2;
  const d=ensureDemographics(s);
  const old=structuredClone(d), people=structuredClone(s.parliament),org=structuredClone(s.organization),groups=structuredClone(s.popGroups);
  registerOwnershipTransfer(s,{receipt:'REC-001',sector:1,employmentStatus:0,from:'unknown',to:'public',people:1200});
  registerOwnershipTransfer(s,{receipt:'REC-002',sector:1,employmentStatus:0,from:'public',to:'cooperative',people:200});
  expect(d.ownership!.cells[1][0].slice(0,4)).toEqual([1000,200,0,0]);
  for(const k of ['total','adults','laborForce','employed','employmentStatus','sectors','occupations','livelihoods'] as const)expect(d[k]).toEqual(old[k]);
  expect(s.parliament).toEqual(people);expect(s.organization).toEqual(org);expect(s.popGroups).toEqual(groups);
  const prev=serializeState(s);
  for(const record of [
    {receipt:'REC-002',sector:1,employmentStatus:0,from:'unknown',to:'private',people:1},
    {receipt:'REC-003',sector:1,employmentStatus:0,from:'public',to:'private',people:1001},
  ] as const)expect(()=>registerOwnershipTransfer(s,record)).toThrow();
  expect(serializeState(s)).toBe(prev);
  assertCensus(d);assertPopulationConservation(s);
  advanceDemographics(s,MONTH);assertCensus(d);assertPopulationConservation(s);
  expect(d.ownership!.verified![1][0].slice(0,4)).toEqual([1000,200,0,0]);
  expect(d.ownership!.cells[1][0][0]).toBeGreaterThanOrEqual(1000);
  expect(d.ownership!.cells[1][0][1]).toBeGreaterThanOrEqual(200);
  const projection=buildNationalProfile(s).ownership!;
  expect(Math.round(total(projection.totals)*10000)).toBe(d.employed);
  const html=renderToStaticMarkup(createElement(NationalRegister,{profile:buildNationalProfile(s)}));
  expect(html).toContain('未核定');expect(html).toContain('主业雇工经营（估计）');expect(html).not.toContain('雇工经营与资本财产收入');
});
it('P1保持旧条目，P2公有命脉区分短缺、破坏和封锁，不重复消耗库存',()=>{
  const s=fresh();
  expect(lifelineViews(s).map(l=>l.name)[0]).toBe('电网与云计算中心');
  s.phase=2;ensureDemographics(s);
  s.p2.oldRemnantCounterattack=0;s.p2.specialistSabotageRisk=0;
  s.international!.hegemonPressure=0;
  expect(lifelineViews(s).map(x=>x.name)).toEqual([
    '国家电网与公有算力底座','国有央行清算与反封锁结算网','公有深水港与干线冷链',
    '城市末端配给与运力合作社','公有住房保障与物业接管','公立医疗与基本民生保供',
  ]);
  for(const k of lifelineIds){
    s.strategicNetwork.serviceLevels[k]=1;
    for(const n of s.strategicNetwork.nodes.filter(n=>n.serviceId===k)){n.serviceCapacity=100;n.disruption=0;}
  }
  const clean=publicServiceProjection(s,'housing_rent')!;
  s.strategicNetwork.serviceLevels.housing_rent=.8;
  for(const n of s.strategicNetwork.nodes.filter(n=>n.serviceId==='housing_rent')){n.serviceCapacity=80;n.disruption=20;}
  const weak=publicServiceProjection(s,'housing_rent')!;
  expect(weak.observedGap).toBeGreaterThan(clean.observedGap);expect(weak.pressure).toBeGreaterThan(clean.pressure);
  const pressure=(id:typeof lifelineIds[number])=>publicServiceProjection(s,id)!.pressure;
  const initial=lifelineIds.map(pressure);
  s.p2.oldRemnantCounterattack=100;
  expect(pressure('power_cloud')).toBeGreaterThan(initial[lifelineIds.indexOf('power_cloud')]);
  expect(publicServiceProjection(s,'housing_rent')!.observedGap).toBe(weak.observedGap);
  s.p2.oldRemnantCounterattack=0;s.international!.hegemonPressure=100;
  const delta=(id:typeof lifelineIds[number])=>pressure(id)-initial[lifelineIds.indexOf(id)];
  expect(delta('payment_clearing')).toBeGreaterThan(delta('housing_rent'));
  expect(delta('port_coldchain')).toBeGreaterThan(delta('housing_rent'));
  s.international!.hegemonPressure=0;s.p2.specialistSabotageRisk=100;
  expect(delta('power_cloud')).toBeGreaterThan(delta('housing_rent'));
  s.p2.specialistSabotageRisk=0;
  s.demographics!.buffers.forEach(x=>{x.stock=0;x.bufferMonths=0;});
  expect(delta('medical_food')).toBeGreaterThan(0);
  const stock=structuredClone(s.demographics!.buffers),net=structuredClone(s.strategicNetwork);
  projectLifelines(s);
  expect(s.demographics!.buffers).toEqual(stock);expect(s.strategicNetwork).toEqual(net);
  const view=lifelineViews(s);
  expect(view).toHaveLength(6);
  expect(view.find(r=>r.id==='housing_rent')?.stabilityTier).toBe('部分需求未满足');
  expect(view.every(r=>!['履约正常','合约生变','撤资迫近'].includes(r.sabotageTier))).toBe(true);
});
