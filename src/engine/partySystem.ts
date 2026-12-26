import type { SimulationState, WorklineId } from '../../data/schema/data_contract';
import { WORKLINE_META } from './metadata';
import {recordPractice,modifiers} from './policyModifiers';
import { advanceGroups, aggregate, groupIds, workerIds } from './classMatrix';
import { clamp, unit, type Effort } from './politicalEconomy';
import { enemyState } from './enemyAI';
import type { V4State,V4TurnOrders,StanceOutcome } from '../../data/schema/data_contract';
import { QUARTER, decayForHours } from './simulationClock';
import { adjustPopulation, secretCoreCoverage } from './cadreRoster';
import { computeRegionalHubControl } from './regionalNodes';
import { meshCoverage } from './cyberSurveillance';
import { networkLeverage } from './modernSupplyChain';

export const lines = Object.keys(WORKLINE_META) as WorklineId[];
export function donorGroups(s: SimulationState) {
  const base = groupIds.reduce((sum, id) => sum + s.popGroups[id].popShare * Math.max(0, s.popGroups[id].support), 0);
  return Math.round((2 + base) * (0.5 + s.p1.peripheralCoverage / 16));
}
export function derive(s: SimulationState, exposure = 0, riotDelta = 0, leakDelta = 0) {
  const { p1: p, popGroups: groups } = s;
  const core = groups.hub_industrial_workers;
  const organized = unit(p.preparedness.hub_factory_cells / 75) * unit((core.support + 10) / 70);
  const control = s.regions ? unit(computeRegionalHubControl(s.regions) / 68) : 1;
  const hubControl = unit(organized * (.36 + .64 * control) + .10 * networkLeverage(s) * organized);
  const factors = [p.spontaneity / 100, p.consciousness / 100, unit(core.ideology.socialist / 55),
    p.partyPurity * p.partyUnity / 10000, p.peripheralCoverage / 100, hubControl, 1 - p.fatigue / 130];
  const weights = [1, 1.5, 1.25, 1.25, 1, 1.5, 1];
  const product = factors.reduce((v, f, i) => v * f ** weights[i], 1);
  p.effectiveOrgPower = clamp(100 * product ** (1 / weights.reduce((a, b) => a + b)));
  const anarchy = aggregate(groups, workerIds, true).ideology.anarchist;
  p.undisciplinedRiotRisk = clamp(1.18 * p.spontaneity * (1 - p.consciousness / 100) * (0.5 + anarchy / 40)
    - 0.65 * (p.partyPurity + p.partyUnity) / 200 * p.peripheralCoverage + riotDelta);
  const coreCov = s.schemaVersion === 4 ? secretCoreCoverage(s as V4State) : { covered: 4, total: 4, ratio: 1 };
  // 只有当秘密核心线被严重空置（覆盖≤1/4），或覆盖偏低且外围摊子已超出职业核心承载时，才显现“手工业方式”的泄密惩罚
  const severeCraftGap = coreCov.covered <= 1 ? (2 - coreCov.covered) * 0.5 : 0;
  const helperLoad = s.schemaVersion === 4
    ? Math.max(0, (s.resources.helpers / Math.max(1, (s as V4State).organization.centralActive * 240)) - 1)
    : 0;
  const craftExposurePenalty = severeCraftGap * 9 + (1 - coreCov.ratio) * 5 * Math.min(2, helperLoad);
  const pressure = (p.policeStingMeter * 0.45 + p.legalBaggage * 0.62 + s.params.stateSurveillance * 0.2) *
    (1 - p.undergroundResilience * 0.008) * (1 - 0.12 * meshCoverage(s));
  p.leakBetrayalRisk = clamp(pressure + craftExposurePenalty + (200 - p.partyPurity - p.partyUnity) * 0.24 + exposure * 5 + leakDelta + .14*(s.enemyOps?.provocateurDepth??0) +
    (p.partyRuleMode === 'factional_autonomy' ? 14 : -5));
}
export function advanceParty(s:V4State,o:V4TurnOrders,w:Effort,a:StanceOutcome,dt:number){
  const p=s.p1,h=dt/QUARTER,levels=a.levels;
  const update=(v:number,d:number)=>clamp(v+d*h);
  const persist=(v:number,k:number,x:number)=>{const r=decayForHours(k,dt);return clamp(v*r+x*(1-r)/(1-k));};
  const audit=w.intel_audit_discipline, aid=w.peripheral_mutual_aid, net=w.underground_network, retreat=levels.strategic_retreat;
  p.partyRuleMode=o.partyRuleMode??p.partyRuleMode;
  const central=p.partyRuleMode==='formal_centralism';
  recordPractice(s,p.partyRuleMode,audit>0?1:0);
  if(o.purgeAction==='grassroots_review')recordPractice(s,o.purgeAction,audit);
  const rules=modifiers(s);
  for(const id of lines)p.preparedness[id]=persist(p.preparedness[id],.91,w[id]*23);
  p.legalPresence=persist(p.legalPresence,.96,w.legal_platform*(9+6*levels.legal_public_agitation));
  p.undergroundResilience=persist(p.undergroundResilience,.96,10*net*rules.security+3*retreat+3*levels.clandestine_buildup);
  const coreCov = secretCoreCoverage(s);
  const craftGap = coreCov.covered <= 1 ? 1 - coreCov.ratio : Math.max(0, 0.5 - coreCov.ratio);
  const helperSpread = Math.max(0, (s.organization.helpers / Math.max(1, s.organization.centralActive * 220)) - 1);
  // 《怎么办？》双层核心张力：把秘密职能集中在职业革命家核心手里能隔离外围风险；若秘密核心缺人则陷入“手工业方式”，外围越大越易招致警方收网。
  p.legalBaggage=update(p.legalBaggage,p.legalPresence*(central?.064:.11)*(0.82 + 0.40 * craftGap)-3*net-audit);
  p.peripheralCoverage=persist(p.peripheralCoverage,.975,8*aid+2*w.rural_outreach+.03*p.legalPresence);
  p.intelAccuracy=update(p.intelAccuracy,9*audit+.024*p.peripheralCoverage-2.5-a.exposure*.6-2.5*craftGap);
  p.policeStingMeter=update(p.policeStingMeter,a.exposure*5+4*w.political_exposure+craftGap*(3.5+3*Math.min(2,helperSpread))-3*net-1.5*audit-6*retreat);
  p.rhetoricHypocrisy=update(p.rhetoricHypocrisy,levels.general_political_strike*p.legalBaggage/10-audit);
  const review=o.purgeAction==='grassroots_review'?audit*unit(p.peripheralCoverage/60)*unit(p.intelAccuracy/65):0;
  const probation=o.purgeAction==='frontline_probation'?Math.max(w.hub_factory_cells,w.rural_outreach,aid):0;
  if(probation)recordPractice(s,'frontline_probation',probation);
  if(s.phase===1){
    const ops = enemyState(s);
    const intake=unit(s.organization.newcomers.reduce((n,c)=>n+c.count,0)/Math.max(1,s.resources.members)*6);
    const unvettedBoost = 1 + 0.65 * craftGap;
    ops.provocateurDepth = clamp(ops.provocateurDepth +
      h*(intake*34*unvettedBoost*(1-unit(audit))+craftGap*5*Math.min(1.5,helperSpread)-22*audit-25*review-20*probation));
  }
  p.partyPurity=update(p.partyPurity,2*audit+4*review+3*probation-.022*p.legalPresence-2*craftGap*Math.min(1.5,helperSpread)-(s.phase===2?2:0));
  p.partyUnity=update(p.partyUnity,(central?.8:-4.5)+p.internationalProletariatSupport/85-p.legalBaggage/48+2*review+probation);
  if(o.purgeAction==='top_down_cleanse'){
    const evidence=unit(audit*p.intelAccuracy/100);p.partyPurity=update(p.partyPurity,5+6*evidence);p.partyUnity=update(p.partyUnity,-14+10*evidence);
    adjustPopulation(s,'members',-s.resources.members*(1-(.88+.07*evidence)**h));
  }
  const wave=s.international?.foreignLaborWave??p.internationalProletariatSupport;
  const solidarity=(.85*p.internationalProletariatSupport+.15*wave)/100;
  p.internationalProletariatSupport=update(p.internationalProletariatSupport,clamp(.04*(wave-p.internationalProletariatSupport)+(p.internationalTurmoil-40)/28+w.political_exposure-.1,-2.5,2.5));
  const wins=unit(aid*.65+w.hub_factory_cells*.35+levels.sector_strikes*w.economic_agitation);
  const crisis=unit((p.economicCrisis-28)/50);
  p.systemIllusion=update(p.systemIllusion,-crisis*(2+5*w.political_exposure)+w.economic_agitation);
  const education=w.political_exposure*(1-p.rhetoricHypocrisy/100)*(1-p.systemIllusion/100)*wins;
  const union=w.economic_agitation*Math.max(0,35-p.consciousness)*.19;
  p.consciousness=update(p.consciousness,union+9*education*(1+.45*solidarity)-p.rhetoricHypocrisy/80);
  p.spontaneity=update(p.spontaneity,(p.economicCrisis-30)/8*(1+.35*solidarity)+2*w.economic_agitation+7*a.mobilization-7*retreat-p.fatigue/60);
  const belief=p.consciousness/100*(p.partyPurity+p.partyUnity)/200;
  p.fatigue=update(p.fatigue,3.8*crisis+(p.spontaneity>68?1.8:0)+4*a.fatigue-5.5*belief-3.8*solidarity-3*wins-7*retreat);
  advanceGroups(s,w,education,dt);
  const bill = s.lastBudget;
  const delivered = bill?.startsAtHour === s.clock.elapsedHours && bill.endsAtHour === s.clock.elapsedHours + dt
    ? bill.deliveredReliefHouseholds : 0;
  const relief = -Math.expm1(-delivered / Math.max(50, s.organization.helpers * .25));
  if (relief > 0) {
    p.fatigue = update(p.fatigue, -6 * relief);
    p.peripheralCoverage = update(p.peripheralCoverage, 1.5 * relief);
    for (const id of ['hub_industrial_workers','gig_service_migrant_workers','rural_poor_laborers'] as const) {
      const group = s.popGroups[id];
      group.support = clamp(group.support + 3 * relief * h, -100);
    }
  }
  return relief;
}
