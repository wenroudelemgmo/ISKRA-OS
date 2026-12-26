import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {it,expect,describe} from 'vitest';
import {strategyOrders} from '../../../scripts/run-montecarlo';
import {createDefaultOrders,createInitialState,deserializeState,serializeState,stepTurn} from '../simulation';
import {availableWorkforce,byLine} from '../workforcePlanner';
import {previewPeriod} from '../operatingBudget';
import {graduate} from '../organizationGrowth';
import {teamDynamics,advanceCadres} from '../cadreRoster';
import {advanceEconomy} from '../politicalEconomy';
import {advanceDigitalCapacity} from '../cyberSurveillance';
import {factionOverview} from '../factionDynamics';
import {buildClientView} from '../translator';
import {auditView} from '../viewAudit';
import {assertAllInvariants} from '../invariants';
import {nationalStock} from '../strategicNetwork';
import {modifiers,registerDecision,maturePolicies,recordPractice} from '../policyModifiers';
import {classForces} from '../classMatrix';
import {advanceFactions,council} from '../factionDynamics';
import {MONTH} from '../simulationClock';
import {consolidate} from '../phaseAndEndings';
import type {V4State} from '../../../data/schema/data_contract';

const raw=readFileSync('save/火种原始存档副本.json','utf8');
const load=()=>deserializeState(raw);
const order=(s:V4State)=>strategyOrders(s,'辩证列宁');
const hash=(s:V4State)=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const sum=(data:Record<string,number>)=>Object.values(data).reduce((a,b)=>a+b,0);

describe('v14 真实巩固期与反事实',()=>{
  it('十次迁移保留现金、历史账单和原随机流，视图不补写缺省态度',()=>{
    const s=load(), saved=JSON.parse(raw);
    expect(s.resources.funds).toBe(1445893);
    expect(s.lastBudget).toEqual(saved.lastBudget);
    expect(s.lastCyberOp).toBe(saved.lastCyberOp);
    expect(s.randomStreams).toEqual(saved.randomStreams);
    expect(new Set(s.cadreRoster.map(c => c.ideologyLean)).size).toBe(4);
    expect(s.cadreRoster.filter(c => c.ideologyLean === 'mass_organizer').length).toBeLessThanOrEqual(8);
    let t=s;
    for(let i=1;i<10;i++)t=deserializeState(serializeState(t));
    expect(hash(t)).toEqual(hash(s));
    const f=s.parliament.factions.petty_left_democrats;
    delete f.attitudeTowardUs;delete f.ourStanceScore;
    const before=hash(s),o=createDefaultOrders(s);
    for(const key of ['cyberOp','priorityLifelineId','priorityRegionId'])expect(o).not.toHaveProperty(key);
    factionOverview(s);previewPeriod(s,o);auditView(buildClientView(s,o));
    expect(hash(s)).toBe(before);
  });
  it('转正迁移同一批登记人，动态吸纳与实缴、出勤、过载、晋升各自演化',()=>{
    const test=load(),r=test.organization.serviceRegister!;
    expect(r).toMatchObject({members:4601,newcomers:359,helpers:50066});
    graduate(test,Math.max(...test.organization.newcomers.map(x=>x.eligibleAtHour)),0,0);
    expect([r.members,r.newcomers]).toEqual([4601,0]);
    let s=load();
    expect(availableWorkforce(s)).toEqual({professionalStaff:86,members:1748,helpers:8941});
    const initial=s.organization.local.active;
    for(let i=0;i<4;i++){
      const previous=availableWorkforce(s);
      s=stepTurn(s,order(s));assertAllInvariants(s);
      expect(availableWorkforce(s).members).toBeGreaterThan(previous.members);
      expect(availableWorkforce(s).helpers).toBeGreaterThan(previous.helpers);
      expect(s.organization.serviceRegister!.lastSyncedHour).toBe(s.clock.elapsedHours);
      expect(s.organization.serviceRegister!.verificationBacklog).toBeGreaterThan(0);
    }
    expect(s.finance.confirmedContributors!.members).toBeGreaterThan(4601);
    expect(s.organization.local.active).toBeGreaterThan(initial);
    expect(s.organization.centralActive).toBeLessThanOrEqual(28);
    expect(hash(deserializeState(serializeState(s)))).toBe(hash(s));
  });
  it('大线互补三人无警告，无全国松懈扣分，超容冲突只损失协调',()=>{
    const s=load(),line='city_supply_defense',team=s.cadreRoster.filter(c=>c.status==='active').slice(0,5);
    const leans=['militant_underground','intellectual_critic','orthodox'] as const;
    team.slice(0,3).forEach((c,i)=>{c.ideologyLean=leans[i];c.specialty=line});
    const o=createDefaultOrders(s);o.cadreAssignments={};o.cadreTeamAssignments={[line]:team.slice(0,3).map(c=>c.id)};
    expect(teamDynamics(s,line,team.slice(0,3))).toMatchObject({synergy:true,warning:null,friction:0});
    const v=buildClientView(s,o).worklinePreviews![line];
    expect(v.crowdingWarning).toBeNull();expect(v.synergy).toBeTruthy();
    const {draft,stances}=previewPeriod(s,o),prior=draft.p2.postWinRelaxation;
    advanceCadres(draft,o,stances,MONTH,.5);
    expect(draft.p2.postWinRelaxation).toBe(prior);
    const good=previewPeriod(s,o).work[line];
    s.p1.partyUnity=60;s.p1.partyRuleMode='factional_autonomy';
    expect(teamDynamics(s,line,team).friction).toBeGreaterThan(.18);
    expect(previewPeriod(s,o).work[line]).toBeLessThan(good);
    expect(buildClientView(s,o).worklinePreviews![line].crowdingWarning).toBeTruthy();
  });
  it('单区停电穿透物价、实际工资、工人态度与下期税源，三品逐项闭合',()=>{
    const a=load(),b=load(),o=order(a);
    const node=b.strategicNetwork.nodes.find(n=>n.regionId==='heavy_energy'&&n.serviceId==='power_cloud')!;
    node.serviceCapacity=0;node.disruption=100;
    const normal=stepTurn(a,o),hit=stepTurn(b,o);
    for(const s of [normal,hit])s.strategicNetwork.materials!.forEach((r,k)=>{
      expect(r.opening).toBeCloseTo(nationalStock(a,k),7);
      expect(r.opening+r.arrivals-r.used).toBeCloseTo(nationalStock(s,k),7);
    });
    expect(hit.p1.inflationRate!).toBeGreaterThan(normal.p1.inflationRate!);
    expect(hit.demographics!.realWageIndex).toBeLessThan(normal.demographics!.realWageIndex);
    expect(hit.popGroups.hub_industrial_workers.support).toBeLessThan(normal.popGroups.hub_industrial_workers.support);
    expect(previewPeriod(hit).preview.meta!.treasury!.income).toBeLessThan(previewPeriod(normal).preview.meta!.treasury!.income);
  });
  it('所有制和封锁改变税基，零投入真实损耗，国库不复制党款且发债仅融资',()=>{
    const s=load(),o=order(s),blocked=load();
    blocked.international!.hegemonPressure=100;
    const next=stepTurn(s,o),b=next.finance.stateBudget!;
    expect(b.opening).toBe(0);expect(b.bonds).toBeGreaterThan(0);
    expect(b.income).toBe(sum(b.receipts));expect(b.expenses).toBe(sum(b.spending));
    expect(b.spending.party).toBe(next.lastBudget!.income.publicAppropriation);
    expect(b.opening+b.income+b.bonds-b.principal-b.expenses).toBe(b.cash);
    expect(stepTurn(blocked,o).finance.stateBudget!.receipts.trade).toBeLessThan(b.receipts.trade);
    const other=load();
    for(const row of other.demographics!.ownership!.cells)for(const cell of row){cell[2]+=cell[0];cell[0]=0}
    expect(previewPeriod(other,o).preview.meta!.treasury!.receipts.dividend).toBeLessThan(b.receipts.dividend);
    expect(next.p1.profitRate).toBe(s.p1.profitRate);
    consolidate(s,byLine(()=>0),MONTH);
    expect(s.p2.specialistUsability).toBeLessThan(100);expect(s.p2.newLaborDiscipline).toBeLessThan(100);
    for(const k of ['scadaSovereignty','clearingAutonomy','counterDisinfoResilience','digitalAuditCoverage'] as const)
      expect(next.cyber![k]).not.toBe(s.cyber![k]);
  });
  it('白名单拒绝同旗标、重复实例和失败，组合听证核账在各期有非加性交互',()=>{
    const s=load();
    for(const id of ['EV_V11_FND_22','EV_V11_LIV_19','EV_V13_P2P_43'])registerDecision(s,id,id.endsWith('43')?'B':'A','backfire',id);
    expect(s.policies!.receipts).toHaveLength(0);
    const paths=[0,1,2,3].map(mask=>{
      const v=load();v.randomStreams!.consolidation=1;
      if(mask&1)registerDecision(v,'EV_V13_P2P_43','B','full_success','a');
      if(mask&2)for(let i=0;i<2;i++)registerDecision(v,'EV_M2_04_OPEN_LEDGER_APP','A','partial_success','b');
      expect(v.policies!.receipts.length).toBe((mask&1)+(mask>>1));
      expect(modifiers(v).errors).toEqual(1);
      return v;
    });
    for(let i=1;i<=6;i++){
      const o=order(paths[0]);
      paths.forEach((v,k)=>paths[k]=stepTurn(v,o));
      if(![1,3,6].includes(i))continue;
      const interaction=(read:(v:V4State)=>number)=>{const [base,a,b,ab]=paths.map(read);return ab-a-b+base};
      const errors=interaction(v=>v.finance.stateBudget!.spending.errors);
      expect(Math.abs(interaction(v=>modifiers(v).errors))).toBeGreaterThan(.00001);
      console.log('听证与核账',i,paths.map(v=>v.finance.stateBudget!.spending.errors),errors);
      if(i>1)expect(errors).not.toBe(0);
    }
  },30000);
  it('逐组审计薪酬、粮政、外贸、技校、电网与组织路线，失效后不重放',()=>{
    const s=load(),w=byLine(()=>1);
    function apply(id:string,choice:string,receipt:string){
      registerDecision(s,id,choice,'full_success',receipt);
      maturePolicies(s,w,MONTH);return modifiers(s);
    }
    expect(apply('EV_P6_P2_08','A','pay').pay).toBeLessThan(1);
    expect(apply('EV_P5_POLICY_07','A','expert').pay).toBeGreaterThan(1);
    expect(apply('EV_V13_P2R_01','A','tax').rural).toBeGreaterThan(0);
    expect(apply('EV_V13_P2R_01','D','quota').rural).toBeLessThan(0);
    expect(apply('EV_V13_P2R_01','A','tax').rural).toBeLessThan(0);
    expect(apply('EV_V13_P2R_10','A','trade').autonomy).toBeGreaterThan(0);
    expect(apply('EV_V13_P2R_25','A','lease').autonomy).toBeLessThan(0);
    expect(apply('EV_P6_P2_04','A','grid').grid).toBeGreaterThan(1);
    expect(apply('EV_V13_P2P_25','B','train').school).toBeGreaterThan(0);
    recordPractice(s,'factional_autonomy',1);maturePolicies(s,w,MONTH);
    expect(modifiers(s).friction).toBeGreaterThan(1);
    recordPractice(s,'formal_centralism',1);maturePolicies(s,w,MONTH);
    expect(modifiers(s).friction).toBeLessThan(1);
    expect(hash(deserializeState(serializeState(s)))).toBe(hash(s));
  });
  it('逐格扰动政治分布，独立成员回流与盟党审议确实影响拨款',()=>{
    const s=load(),base=classForces(s);
    for(const group of Object.values(s.popGroups))for(const k of Object.keys(group.ideology) as (keyof typeof group.ideology)[]){
      const prior=group.ideology[k],other=k==='socialist'?'bourgeois':'socialist';
      const amount=Math.min(.01,group.ideology[other]/2);
      const prev=group.ideology[other];
      group.ideology[k]+=amount;group.ideology[other]-=amount;
      expect(classForces(s).q[k]).toBeGreaterThan(base.q[k]);
      group.ideology[k]=prior;group.ideology[other]=prev;
    }
    const o=order(s),weak=structuredClone(s);
    weak.parliament.factions.centrist_reformists.attitudeTowardUs=-100;
    expect(council(weak)).toBeLessThan(council(s));
    expect(previewPeriod(weak,o).preview.meta!.treasury!.spending.construction)
      .toBeLessThan(previewPeriod(s,o).preview.meta!.treasury!.spending.construction);
    s.parliament.independentMembers+=10000;s.parliament.nonaligned-=10000;
    const before=s.organization.helpers;
    advanceFactions(s,byLine(()=>1),MONTH);
    expect(s.organization.helpers).toBeGreaterThan(before);
  });
  it('保留原档全部随机流，动用机动骨干补五线可以守完巩固期',()=>{
    let s=load();
    const priority=['city_supply_defense','underground_network','specialist_oversight','rural_outreach','hub_factory_cells'] as const;
    for(let i=0;i<9&&!s.ending;i++){
      const o=order(s),teams=o.cadreTeamAssignments!;
      const assigned=new Set(Object.values(teams).flat());
      const pool=s.cadreRoster.filter(c=>c.status==='active'&&!assigned.has(c.id));
      for(const line of priority){
        if(!pool.length)break;
        const match=pool.findIndex(c=>c.specialty===line||c.secondarySpecialty===line);
        teams[line]!.push(pool.splice(Math.max(0,match),1)[0].id);
      }
      o.cadreAssignments={};
      s=stepTurn(s,o);
      assertAllInvariants(s);
      expect(s.p2.cityMaintenance).toBeLessThan(100);
    }
    expect(s.p2.consolidationHours).toBe(24*MONTH);
    expect(s.ending?.endingId).toBe('total_victory');
  },30000);
  it('需求萎缩与进口冲击分向，四项维护有独立时滞',()=>{
    const sample=(shock:'normal'|'demand'|'supply')=>{
      const s=createInitialState('emerging_bureaucratic',2);
      Object.assign(s.international!,{shock,shockStrength:.8});advanceEconomy(s,byLine(()=>0),0,MONTH);return s.p1;
    };
    const base=sample('normal'),a=sample('demand'),b=sample('supply');
    for(const p of [a,b])expect(p.capacityUtilization!).toBeLessThan(base.capacityUtilization!);
    expect(a.inflationRate!).toBeLessThan(base.inflationRate!);expect(b.inflationRate!).toBeGreaterThan(base.inflationRate!);
    const x=load(),y=load();
    for(const s of [x,y])advanceDigitalCapacity(s,byLine(k=>s===x&&k==='intel_audit_discipline'?1:0),MONTH);
    expect(x.cyber!.digitalAuditCoverage!).toBeGreaterThan(y.cyber!.digitalAuditCoverage!);
    expect(x.cyber!.scadaSovereignty).toEqual(y.cyber!.scadaSovereignty);
  });
  it('全新开局全周期（含起义切入巩固期首回合）逐回合读写幂等、视审零漏、动态增长',()=>{
    let s=createInitialState('emerging_bureaucratic',20261224);
    let sawPhase2Entry=false;
    for(let i=0;i<35&&!s.ending;i++){
      const o=order(s);
      auditView(buildClientView(s,o));
      if(s.phase===2&&!sawPhase2Entry){
        sawPhase2Entry=true;
        expect(s.demographics?.ownership).toBeTruthy();
        expect(s.demographics?.reform).toBeTruthy();
        expect(hash(deserializeState(serializeState(s)))).toBe(hash(s));
      }
      s=stepTurn(s,o);
      assertAllInvariants(s);
    }
    expect(sawPhase2Entry).toBe(true);
    expect(s.ending?.endingId).toBe('total_victory');
    expect(availableWorkforce(s).members).toBeGreaterThan(50000);
    expect(availableWorkforce(s).helpers).toBeGreaterThan(100000);
    expect(hash(deserializeState(serializeState(s)))).toBe(hash(s));
  },30000);
});
