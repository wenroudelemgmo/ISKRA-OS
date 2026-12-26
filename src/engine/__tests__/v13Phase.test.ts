import {describe,expect,it} from 'vitest';
import {bridgePhase2StandingOrders,buildStancePreviews,byLine,deriveStancePlan,evaluateStances,phase2GovernanceEffort} from '../stanceSystem';
import {PHASE2_WORKLINE_IDS,phaseWorklineMeta,dispatchText} from '../metadata';
import {createInitialState} from '../simulation';
import {advanceCadres} from '../cadreRoster';
import {advanceCyber,cyberLamps,profilingRisk} from '../cyberSurveillance';
import type {StandingOrders} from '../../../data/schema/data_contract';

describe('v13 巩固期兼容展示',()=>{
  it('工作线归并保持人员、双线归并且幂等',()=>{
    const a:StandingOrders={allocations:byLine(()=>({members:0,helpers:0,localStaff:0,cadreAssigned:false})),
      reserveHelpers:0,reserveMembers:0,cadreAssignments:{political_exposure:'A',legal_platform:'B',military_infiltration:'C'},
      cadreTeamAssignments:{political_exposure:['A'],legal_platform:['A','B'],military_infiltration:['C']}};
    a.allocations.political_exposure={members:5,helpers:8,localStaff:1,cadreAssigned:true};
    a.allocations.legal_platform={members:12,helpers:4,localStaff:2,cadreAssigned:true};
    a.allocations.military_infiltration={members:11,helpers:6,localStaff:1,cadreAssigned:true};
    const out=bridgePhase2StandingOrders(a);
    expect(out.allocations.political_exposure).toMatchObject({members:17,helpers:12,localStaff:3});
    expect(out.allocations.legal_platform.members).toBe(0);
    expect(out.allocations.military_infiltration.members).toBe(0);
    expect(out.cadreTeamAssignments?.political_exposure).toEqual(['A','B']);
    expect(out.cadreTeamAssignments?.military_infiltration).toEqual([]);
    expect(out.cadreTeamAssignments?.underground_network).toEqual(['C']);
    expect(out.allocations.underground_network).toMatchObject({members:11,helpers:6,localStaff:1});
    expect(a.allocations.legal_platform.members).toBe(12);
    expect(bridgePhase2StandingOrders(out)).toEqual(out);
    expect(PHASE2_WORKLINE_IDS).toHaveLength(10);
    expect(phaseWorklineMeta('political_exposure',2).name).toContain('苏维埃政务');
  });
  it('五方略由实付班次产生、与旧行动效果严格隔离',()=>{
    const s=createInitialState('emerging_bureaucratic',1);s.phase=2;
    const w=byLine(()=>1);
    expect(Object.values(phase2GovernanceEffort(w)).every(x=>x>=.99)).toBe(true);
    const preview=buildStancePreviews(s,{},w);
    expect(Object.values(preview).every(x=>x.active&&x.intensity===3)).toBe(true);
    const legacy=deriveStancePlan(s,w);
    expect(legacy.sectorAction).toBe(false);
    expect(legacy.generalPoliticalStrike).toBe(false);
    const a=evaluateStances(s,{},w);
    expect(a.exposure).toBe(0);
    expect(a.mobilization).toBe(0);
    s.organization.veterans*=10;
    expect(evaluateStances(s,{},w)).toEqual(a);
  });
  it('P2 冻结地下记录，不从旧风险值产生监控或人员损失',()=>{
    const s=createInitialState('emerging_bureaucratic',1);s.phase=2;
    const w=byLine(()=>1), a=evaluateStances(s,{},w);
    const prior=s.cadreRoster.map(c=>[c.id,c.status,c.exposureHeat,c.loyalty]);
    const sting=s.p1.policeStingMeter;
    advanceCyber(s,w,720);advanceCadres(s,{},a,720,1);
    expect(s.p1.policeStingMeter).toBe(sting);
    expect(s.cadreRoster.map(c=>[c.id,c.status,c.exposureHeat,c.loyalty])).toEqual(prior);
    expect(profilingRisk(s)).toBe(0);
    expect(cyberLamps(s).map(x=>x.label).join(' ')).not.toMatch(/实名画像|平台限流|买榜/);
  });
  it('语义标签更换不误改技术和值班交接',()=>{
    expect(dispatchText('第三幕B交接之夜')).toBe('起义之夜');
    expect(dispatchText('技术交接、值班交接、公交接口')).toBe('技术交接、值班交接、公交接口');
  });
});
