import type { ClassCategoryId, IdeologyId, OccupationCategoryId, PopGroupId, PopGroupState, SimulationState } from '../../data/schema/data_contract';
import { CLASS_LABELS, IDEOLOGY_LABELS, OCCUPATION_LABELS, POP_GROUP_META } from './metadata';
import { clamp, fundedPatronage, unit, type Effort } from './politicalEconomy';

import type {V4State} from '../../data/schema/data_contract';
import {ensure,bounded,unique,count,sum} from './simulationClock';
import {totalMembers} from './organizationGrowth';
import {factionIds} from './factionDynamics';
export function assertPopulationConservation(s:V4State){
  const a=s.parliament,n=s.nationalScale;
  for(const v of Object.values(n))ensure(count(v)>0,'国情登记缺项');
  ensure(n.adultPopulation>=n.laborForce&&n.laborForce>=Math.max(n.urbanLaborForce,n.strategicWorkforce),'就业名册重叠');
  ensure(Object.keys(a.factions).length===factionIds.length,'派别登记不全');
  const others=factionIds.map(id=>{
    const f=a.factions[id];ensure(f.id===id,'派别档号不符');
    for(const v of [f.strength,f.credibility,f.cohesion,f.governingResponsibility,f.promiseDebt,f.grassrootsDiscontent,f.internalLeftShare])bounded(v);
    unique(f.commitments.map(c=>c.id));
    for(const c of f.commitments){ensure(count(c.dueAtHour)>count(c.madeAtHour)&&c.promised>0,'议案到期记录有误');bounded(c.delivered,c.promised);}
    return f.organizedMembers;
  });
  ensure(sum([...others,a.independentMembers,a.nonaligned,totalMembers(s.organization),s.organization.helpers])===n.adultPopulation,'全国人口账不平');
  let weight=0;
  ensure(Object.keys(s.popGroups).length === groupIds.length,'群体名册不全');
  for(const id of groupIds){
    const g = s.popGroups[id];
    ensure(g?.id === id && g.support >= -100 && g.support <= 100, '群体登记或支持度有误');
    ensure(ideologies.every(k => Object.hasOwn(g.ideology,k)), '群体意见类别不全');
    bounded(g.popShare,1);weight+=g.popShare;
    const values=Object.values(g.ideology);values.forEach(x=>bounded(x));
    ensure(values.length===6&&Math.abs(values.reduce((t,x)=>t+x,0)-100)<1e-7,'群体意见账不平');
  }
  ensure(Math.abs(weight-1)<1e-7,'群体人口账不平');
}
export const groupIds = Object.keys(POP_GROUP_META) as PopGroupId[];
export const ideologies = Object.keys(IDEOLOGY_LABELS) as IdeologyId[];
type Matrix = SimulationState['popGroups'];
type Distribution = PopGroupState['ideology'];
export const emptyDistribution = (): Distribution => ({ socialist: 0, bourgeois: 0, petty_bourgeois: 0,
  nationalist: 0, anarchist: 0, feudal_religious: 0 });

export function normalize(m: Distribution) {
  let sum = 0;
  for (const k of ideologies) sum += m[k] = Math.max(0, m[k]);
  if (!sum) { m.petty_bourgeois = 100; sum = 100; }
  let left = 100;
  for (const k of ideologies) {
    m[k] = k === 'feudal_religious' ? left : clamp(100 * m[k] / sum, 0, left);
    left -= m[k];
  }
}

// 调整一个分量时从其余五项等比例借还，避免直接相加再归一化吃掉事件的实际增量。
export function shift(m: Distribution, key: IdeologyId, delta: number) {
  const rest = 100 - m[key];
  m[key] = clamp(m[key] + delta);
  for (const k of ideologies) if (k !== key) m[k] = (100 - m[key]) * (rest > 1e-9 ? m[k] / rest : 0.2);
  normalize(m);
}

export function aggregate(groups: Matrix, ids: PopGroupId[] = groupIds, choke = false) {
  let weight = 0, support = 0;
  const ideology = emptyDistribution();
  for (const id of ids) {
    const g = groups[id];
    const w = g.popShare * (choke ? POP_GROUP_META[id].chokeWeight : 1);
    weight += w;
    support += w * g.support;
    for (const k of ideologies) ideology[k] += w * g.ideology[k];
  }
  if (weight > 0) for (const k of ideologies) ideology[k] /= weight;
  return { weight, support: weight ? support / weight : 0, ideology };
}
function breakdown<K extends string>(groups: Matrix, labels: Record<K, string>, category: 'classCategory' | 'occupationCategory') {
  return (Object.keys(labels) as K[]).map(id => {
    const ids = groupIds.filter(g => String(POP_GROUP_META[g][category]) === id);
    return { id, name: labels[id], population: aggregate(groups, ids), choke: aggregate(groups, ids, true) };
  });
}
export const aggregateByClass = (groups: Matrix) => breakdown<ClassCategoryId>(groups, CLASS_LABELS, 'classCategory');
export const aggregateByOccupation = (groups: Matrix) => breakdown<OccupationCategoryId>(groups, OCCUPATION_LABELS, 'occupationCategory');
export const workerIds = groupIds.filter(id => POP_GROUP_META[id].occupationCategory === 'workers');

import {QUARTER,naturalSteps} from './simulationClock';
export function advanceGroups(s:SimulationState,w:Effort,education:number,dt=QUARTER){
  for(const step of naturalSteps(s.clock?.elapsedHours??0,dt)) groupStep(s,w,education,step.length/QUARTER);
}
function groupStep(s:SimulationState,w:Effort,education:number,h:number){
  const { popGroups: groups, p1: p, params: g } = s;
  const distress = unit((p.economicCrisis - 22) / 70);
  const uncovered = 1 - p.peripheralCoverage / 100;
  const wave = distress * unit((45 - groups.hub_industrial_workers.ideology.socialist) / 35) *
    unit((40 - groups.self_employed.support - groups.middle_small_farmers.support) / 80);
  for (const id of groupIds) {
    const group = groups[id], m = group.ideology, meta = POP_GROUP_META[id];
    const worker = workerIds.includes(id), poor = id === 'rural_poor_laborers';
    const elite = meta.classCategory === 'bourgeoisie' || meta.classCategory === 'feudal_remnants';
    const aristocrat = id === 'labor_aristocracy' ? 1 - fundedPatronage(s) / 100 : 1;
    const hub = id === 'hub_industrial_workers';
    const local = hub ? w.hub_factory_cells : id === 'rank_file_soldiers_aux' ? w.military_infiltration :
      meta.occupationCategory === 'farmers' ? w.rural_outreach : w.peripheral_mutual_aid;
    // 危机本身仅转移改良、主流份额；三条非社会主义去向合计恰好守恒。
    const flow = h * distress * (elite ? 0.15 : 2.2) * (m.petty_bourgeois + m.bourgeois) / 60;
    const share = m.bourgeois / (m.bourgeois + m.petty_bourgeois || 1);
    m.bourgeois -= share * flow;
    m.petty_bourgeois -= (1 - share) * flow;
    const rage = 0.15 + 0.5 * uncovered;
    const nation = 0.48 + g.imperialStatus * 0.002 + g.ethnicRegionalCleavage * 0.002;
    m.anarchist += flow * rage;
    m.nationalist += flow * (1 - rage) * nation;
    m.feudal_religious += flow * (1 - rage) * (1 - nation);
    if (worker) {
      const backwash = Math.min(m.socialist, h * wave * 1.45);
      m.socialist -= backwash;
      m.petty_bourgeois += backwash;
      const reform = Math.min(m.bourgeois, h * w.economic_agitation * p.systemIllusion / 65);
      m.bourgeois -= reform;
      m.petty_bourgeois += reform;
    }
    if (!elite) {
      const reach = (worker || poor ? 1 : 0.42) * aristocrat;
      const gain = h * education * (1.6 + 3.8 * local) * reach * (1 - m.socialist / 100);
      if (gain > 0) shift(m, 'socialist', gain);
      const panic = meta.classCategory === 'petty_bourgeoisie' ? Math.max(0, p.undisciplinedRiotRisk - 33) / 9 : 0;
      const credit = local * (poor || hub ? 5.4 : 2.5) + (worker ? 3.4 * w.economic_agitation : 0) + education * 2;
      group.support += h * (credit * aristocrat * (1 - group.support / 100) - panic - p.rhetoricHypocrisy * 0.028);
    } else group.support -= h * p.effectiveOrgPower / 85;
    group.support = clamp(group.support, -100);
    normalize(m);
  }
}
