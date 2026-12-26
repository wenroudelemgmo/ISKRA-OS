import endings from '../../data/narrative/endings.json';
import balance from '../../data/balance/v4_balance.json';
import { dispatchText } from './metadata';
import type { EndingId, EndingPredicateMatch, GameAct, PostGameDebrief, SimulationState, V4State } from '../../data/schema/data_contract';
import { clamp, type Effort } from './politicalEconomy';
import { draw } from './prng';
import { plant } from './contradictionEngines';
import { computeRegionalHubControl, isCore, openSupply, secured, supplyLoss, vital } from './regionalNodes';
import { blockadePressure } from './internationalSystem';
import { MONTH, probForHours, QUARTER, score } from './simulationClock';
import { nationalOrgReadiness } from './organizationGrowth';
import type { InstitutionalDomainState } from '../../data/schema/data_contract';

import {phase2GovernanceEffort} from './stanceSystem';
// 起义判定与编辑部按同一标准评估各项公共职能。
export const domainScore = (d: InstitutionalDomainState) => score(.35 * d.legitimacy + .35 * d.continuity + .3 * d.confidence);

export function currentAct(s: SimulationState): GameAct {
  if (s.phase === 2) return 4;
  const p = s.p1;
  if (p.economicCrisis >= 58 && p.bourgeoisChaos >= 50 && p.spontaneity >= 55 && p.soldierAlienation >= 40) return 3;
  // 真实危机迟滞：跨越危机发酵门槛后需显著缓和才退回第一幕，杜绝在临界线附近反复切换节奏。
  if (s.act >= 2) return p.economicCrisis < 40 && p.spontaneity < 36 ? 1 : 2;
  return p.economicCrisis >= 47 || p.spontaneity >= 44 ? 2 : 1;
}

export function uprisingChecks(s: SimulationState) {
  const p = s.p1;
  return {
    window: currentAct(s) === 3,
    organization: p.effectiveOrgPower >= 52 + s.params.monopolyConcentration * 0.07,
    scale: s.schemaVersion === 4 ? nationalOrgReadiness(s as V4State).ready : true,
    awareness: p.consciousness >= 52,
    hubs: s.popGroups.hub_industrial_workers.support >= 42 && computeRegionalHubControl(s.regions ?? []) >= 38 &&
      !!s.regions?.some(r => isCore(r) && secured(r) && r.workerOrg >= 34 && r.regimeControl < 68),
    soldiers: p.soldierAlienation >= 48 && p.soldierAlienation > p.officerLoyalty * 0.83,
    security: p.leakBetrayalRisk < 38,
  };
}

export const readyForUprising = (s: SimulationState) => Object.values(uprisingChecks(s)).every(Boolean);

function takeover(s: SimulationState) {
  const { p1: p, params: g, p2: q } = s;
  s.phase = 2;
  s.act = 4;
  q.unlocked = true;
  q.takeoverTurn = s.turn;
  q.consolidationTurnsSurvived = 0;
  q.consolidationHours = 0;
  q.targetHours = balance.climax.consolidationMonths * MONTH;
  q.consolidationTargetTurns = balance.climax.consolidationMonths;
  const infrastructure = 0.45 * g.monopolyConcentration + 0.55 * g.educationDiscipline;
  q.specialistUsability = clamp(0.65 * infrastructure + 0.25 * p.consciousness);
  openSupply(s);
  const drain = (p.capitalFlight ?? 0) / 100;
  const creditFreeze = drain * drain;
  q.specialistSabotageRisk = clamp(84 - .32 * p.consciousness - .26 * p.partyPurity + 12 * creditFreeze);
  q.cityMaintenance = clamp(.65 * infrastructure + .22 * g.foodSelfSufficiency + .12 * p.consciousness - 6 * drain - 8 * creditFreeze - .4 * supplyLoss(s));
  q.oldRemnantCounterattack = clamp(27 + .19 * g.externalInterventionRisk + .055 * g.stateSurveillance + .16 * p.enemyPanicUnity);
  q.cadreCorruption = clamp(11 + (100 - p.partyPurity) * .35 + p.legalBaggage / 6);
  q.postWinRelaxation = clamp(44 + p.fatigue * 0.3 - 0.24 * p.consciousness);
  q.newLaborDiscipline = clamp(0.52 * p.consciousness + 0.4 * g.educationDiscipline);
  p.preparedness.specialist_oversight = p.preparedness.intel_audit_discipline * 0.18;
  p.preparedness.city_supply_defense = p.preparedness.rural_outreach * 0.2 + p.preparedness.hub_factory_cells * 0.08;
}

import {classForces} from './classMatrix';
import {modifiers,policySummary} from './policyModifiers';
import {equilibrium} from './cyberSurveillance';
import {computeCityMaintenanceImpact} from './modernSupplyChain';
export function consolidate(s: SimulationState, w: Effort, dt = QUARTER) {
  const { p1: p, p2: q, params: g } = s;
  const h = dt / QUARTER;
  const staffed = (effort: number) => Math.min(1, effort/.82) + .45 * Math.max(0, effort - .82);
  const experts = staffed(w.specialist_oversight), supply = staffed(w.city_supply_defense), audit = staffed(w.intel_audit_discipline);
  const {clandestine_buildup:guard,legal_public_agitation:plan,sector_strikes:labor,
    general_political_strike:nep,strategic_retreat:review}=phase2GovernanceEffort(w);
  // 按季率积分，不启动旧罢工、隐蔽和暴露机制。
  p.fatigue=clamp(p.fatigue+h*5*Math.max(0,guard-.75));
  const state=s as V4State,f=classForces(s),policy=modifiers(state),v=state.production;
  const b=state.finance?.stateBudget;
  const funding=1-.36*(b?b.bonds/Math.max(1,b.expenses):0);
  const service=s.strategicNetwork?computeCityMaintenanceImpact(s.strategicNetwork,q.cityMaintenance,dt).target/100:1;
  const months=dt/MONTH,wear=q.oldRemnantCounterattack/100;
  p.fatigue=clamp(p.fatigue+months*3*Math.max(0,supply-.9)**2);
  p.partyPurity=clamp(p.partyPurity+h*review*(100-p.partyPurity)*.08);
  p.inflationRate=clamp((p.inflationRate??0)-h*nep*3);
  if(s.international)s.international.hegemonPressure=clamp(s.international.hegemonPressure-h*nep*4);
  for(const k of ['middle_small_farmers','small_employers','self_employed','hub_industrial_workers'] as const){
    const group=s.popGroups[k];
    group.support=clamp(group.support+h*(k==='hub_industrial_workers'?labor:nep)*2*(1-group.support/100),-100);
  }
  const farms = s.popGroups.middle_small_farmers.support;
  const vigilance = p.consciousness * p.partyPurity / 10000;
  const embargo = blockadePressure(s), flight = (p.capitalFlight ?? 0) / 100;
  q.postWinRelaxation = clamp(q.postWinRelaxation + h * (9 - 2*f.labor - 2.5*labor - 4 * audit - 4.5 * vigilance - 2.5 * staffed(w.hub_factory_cells)));
  q.newLaborDiscipline=equilibrium(q.newLaborDiscipline,(.18*labor+.17*staffed(w.hub_factory_cells))*(.55+f.labor)*funding,
    .024+q.postWinRelaxation/900+p.fatigue/1300+.03*(1-service),months);
  const scarcity = Math.max(0, 65 - q.cityMaintenance) / 12;
  const industry = s.industryShares.core_heavy_energy + s.industryShares.general_mfg_construction;
  const inertia = clamp((Math.min(g.monopolyConcentration, g.educationDiscipline) - 70) / 12, 0, 1) *
    Math.min(1, s.popGroups.white_collar_intelligentsia.popShare / .16) * Math.min(1, industry / 36);
  const drift=(7.5+nep*(1+f.q.petty_bourgeois/20)+q.postWinRelaxation/10+scarcity+q.breathingRoomUsed+.9*inertia)*policy.corruption;
  q.cadreCorruption=clamp(q.cadreCorruption+h*(drift*(1-(s.cyber?.digitalAuditCoverage??0)/420)-4*review-8.5*audit-4.5*vigilance));
  q.specialistSabotageRisk=clamp(q.specialistSabotageRisk+h*((q.oldRemnantCounterattack/8.5+7-4*f.expert+embargo/32+2*flight+2.4*inertia)*(1-.5*(v?.skills??0))-8.5*experts-6.5*vigilance));
  q.specialistUsability=equilibrium(q.specialistUsability,.34*experts*(.55+f.expert)*policy.retention*funding,
    .024+.016*wear+.08*(1-service)+q.specialistSabotageRisk/850+.013*plan*(1-audit/1.5),months);
  const exprop = clamp((s.demographics?.expropriationProgress ?? 0) / 0.9, 0, 1);
  const coop = clamp((s.demographics?.coopProgress ?? 0) / 0.8, 0, 1);
  const mobilization = Math.min(.43, .38 * g.stateSurveillance / 90 + g.externalInterventionRisk / 600);
  const domesticNetwork = (.34 * g.monopolyConcentration + .28 * g.laborAristocracyPool) / 90;
  const cfg = balance.consolidation;
  // 收租网络依赖进口与财政补贴，无法把全部监控能力带入重建期。
  const remnant = 1.08 + domesticNetwork + mobilization * (.55+.45*g.foodSelfSufficiency/100) + .29 * inertia + embargo / 185 + .16 * flight + g.foreignPenetration / 420;
  // 断供给旧商路留下空间。常规压力按时间积分，独立冲击的方差与时长成正比。
  const shortage = Math.max(0, 1 - q.cityMaintenance / 80);
  // Consistent essentials reduce everyday dissatisfaction; conversely shortages still add pressure.
  const continuity = Math.max(0, Math.min(1,(q.cityMaintenance-55)/35)) *
    Math.max(0, Math.min(1,(q.specialistUsability-35)/45));
  // 净债务国在接管后仍依赖旧信贷和进口渠道，保供恢复与剥夺买办金融后压力逐步回落。
  const creditorPressure=Math.max(0,-g.creditorDebtorIndex)*.125*(1-.35*continuity)*(1-0.22*exprop);
  // 分散的小生产和地方旧商路加大统一核算的摩擦，随农业合作推进呈边际饱和回落。
  const rawFragmentation=Math.max(0,76-g.monopolyConcentration)*.27+Math.max(0,48-g.laborAristocracyPool)*.14;
  const fragmentation=12*Math.tanh(rawFragmentation/12)*(1-0.15*coop);
  const pressure = cfg.quarterlyPressure * remnant + fragmentation + creditorPressure + cfg.shortagePressure * shortage + q.cadreCorruption / 28 - cfg.serviceContinuityCredit*continuity;
  const defense = 5.0*staffed(w.underground_network) + 4*guard + 9.5 * supply + 4.8 * experts + 3.8 * staffed(w.rural_outreach) +
    3.2 * staffed(w.hub_factory_cells) + 4.8 * vigilance + farms / 24+
    guard*3*f.soldiers-1.5*f.remnants-2*policy.hoarding-2*coop*(1-f.farm);
  const shock = (draw(s, 'consolidation') - .5) * cfg.quarterlyShock * Math.sqrt(h);
  // Pressure is a stock with turnover, not the unbounded sum of a constant monthly flow.
  const decay=cfg.pressureDecay, blend=-Math.expm1(-decay*h);
  q.oldRemnantCounterattack = clamp((1-blend)*q.oldRemnantCounterattack + (pressure-defense)*blend/decay + shock);
  if (s.schemaVersion !== 4) {
    const throughput = q.specialistUsability * .085 + g.foodSelfSufficiency * .05 + farms / 18 + 9 * supply - 2.5 * flight ** 2;
    q.cityMaintenance = clamp(q.cityMaintenance + h * (throughput - supplyLoss(s) - 8 - q.oldRemnantCounterattack / 9 - q.postWinRelaxation / 16));
  }
  if (q.specialistSabotageRisk > 55 && draw(s, 'consolidation') < probForHours(Math.min(0.95, q.specialistSabotageRisk / 130), dt)) {
    plant(s, 'expert_sabotage', 50, 1);
  }
  if (farms < -25 && draw(s, 'consolidation') < probForHours(Math.min(0.95, -farms / 90), dt)) {
    plant(s, 'grain_hoarding', 55, 1);
  }
  if (s.schemaVersion === 4) {
    q.targetHours ??= balance.climax.consolidationMonths * MONTH;
    q.consolidationTargetTurns = Math.round(q.targetHours / MONTH);
    q.consolidationHours = (q.consolidationHours ?? 0) + dt;
    q.consolidationTurnsSurvived = Math.floor(q.consolidationHours / MONTH);
  } else {
    q.consolidationTurnsSurvived++;
  }
}

export function evaluateEnding(s: SimulationState): { endingId: EndingId; matchedPredicates: EndingPredicateMatch[] } | null {
  const { p1: p, p2: q, resources: r } = s;
  if (s.climax?.outcome === 'failed') {
    const internal = p.partyPurity <= 12 || p.partyUnity <= 12 || r.cadres <= 0;
    const matched: EndingPredicateMatch[] = [];
    if (internal) {
      if (p.partyPurity <= 12) matched.push({ id: 'purity', factor: '党内纯洁溃散', actual: Math.round(p.partyPurity), threshold: 12, explanation: `党内纯洁度跌至 ${Math.round(p.partyPurity)}（底线 12），起义夜中枢瓦解。` });
      if (p.partyUnity <= 12) matched.push({ id: 'unity', factor: '内部彻底分裂', actual: Math.round(p.partyUnity), threshold: 12, explanation: `党内团结度跌至 ${Math.round(p.partyUnity)}（底线 12），跨区协同彻底失效。` });
      if (r.cadres <= 0) matched.push({ id: 'cadres', factor: '骨干断层', actual: r.cadres, threshold: 1, explanation: '在岗脱产骨干清零，中枢调度彻底断档。' });
      return { endingId: 'internal_collapse', matchedPredicates: matched };
    }
    return {
      endingId: 'adventurist_defeat',
      matchedPredicates: [{ id: 'climax_failed', factor: '起义未竟', actual: s.climax.round, threshold: 1, explanation: `起义之夜推进 ${s.climax.round} 轮后信心与延续度未能站稳，四项关键职能未能闭环。` }],
    };
  }
  if (s.phase === 2) {
    const matched: EndingPredicateMatch[] = [];
    if (q.oldRemnantCounterattack >= 92) {
      matched.push({ id: 'remnant_counterattack', factor: '旧势力全面反扑', actual: Number(q.oldRemnantCounterattack.toFixed(1)), threshold: 92, explanation: `旧势力反扑压力升至 ${q.oldRemnantCounterattack.toFixed(1)}（警戒线 92），残存商路与外部串联直接击穿政权防线。` });
    }
    if (q.cityMaintenance <= 15) {
      matched.push({ id: 'city_collapse', factor: '城市命脉停摆', actual: Number(q.cityMaintenance.toFixed(1)), threshold: 15, explanation: `城市维持度跌至 ${q.cityMaintenance.toFixed(1)}（底线 15），供电、粮运与基础公共服务大面积停摆。` });
    }
    if (q.cadreCorruption >= 88) {
      matched.push({ id: 'corruption', factor: '特权腐化失控', actual: Number(q.cadreCorruption.toFixed(1)), threshold: 88, explanation: `干部腐化度升至 ${q.cadreCorruption.toFixed(1)}（红线 88），特权吞噬基层问责与群众信任。` });
    }
    if (q.specialistSabotageRisk >= 95 && q.specialistUsability <= 15) {
      matched.push({ id: 'specialist_sabotage', factor: '技术部门集体瘫痪', actual: Number(q.specialistSabotageRisk.toFixed(1)), threshold: 95, explanation: `技术怠工风险达 ${q.specialistSabotageRisk.toFixed(1)} 且专家可用度跌至 ${q.specialistUsability.toFixed(1)}，核心调度彻底失灵。` });
    }
    if (matched.length) return { endingId: 'post_takeover_restoration', matchedPredicates: matched };
  }
  if (s.phase === 1 && (s.cooptedPoints ?? 0) >= 6) {
    return {
      endingId: 'coopted_pseudo_win',
      matchedPredicates: [{ id: 'coopted', factor: '独立性让渡', actual: Math.round(s.cooptedPoints ?? 0), threshold: 6, explanation: `累计 ${Math.round(s.cooptedPoints ?? 0)} 点原则让步（红线 6），议席的代价是丧失独立决策权。` }],
    };
  }
  if (p.partyPurity <= 12 || p.partyUnity <= 12 || r.cadres <= 0 || (r.members <= 2 && p.undergroundResilience <= 10)) {
    const matched: EndingPredicateMatch[] = [];
    if (p.partyPurity <= 12) matched.push({ id: 'purity', factor: '投机渗入溃散', actual: Math.round(p.partyPurity), threshold: 12, explanation: `党内纯洁度跌至 ${Math.round(p.partyPurity)}（底线 12），扩员与审查失衡令关键岗位失去信任。` });
    if (p.partyUnity <= 12) matched.push({ id: 'unity', factor: '内部离心瓦解', actual: Math.round(p.partyUnity), threshold: 12, explanation: `党内团结度跌至 ${Math.round(p.partyUnity)}（底线 12），各自为政让跨区协作彻底断裂。` });
    if (r.cadres <= 0) matched.push({ id: 'cadres', factor: '骨干断层', actual: r.cadres, threshold: 1, explanation: `留任脱产骨干仅 ${r.cadres} 人，独立工作线失去了统筹。` });
    if (r.members <= 2 && p.undergroundResilience <= 10) matched.push({ id: 'underground_wipeout', factor: '地下网络覆灭', actual: r.members, threshold: 3, explanation: `在册正式党员仅余 ${r.members} 人且地下韧性跌至 ${Math.round(p.undergroundResilience)}，备用联络网无力接续。` });
    return { endingId: 'internal_collapse', matchedPredicates: matched };
  }
  if (s.phase === 1 && p.coupClock >= 100) {
    return {
      endingId: 'missed_window_coup',
      matchedPredicates: [{ id: 'coup_clock', factor: '窗口耗尽戒严', actual: Math.round(p.coupClock), threshold: 100, explanation: `戒严压力触顶 ${Math.round(p.coupClock)}（临界 100），拖延给了敌营重新协调与清场的时间。` }],
    };
  }
  if (s.phase === 2) {
    const targetHours = q.targetHours ?? q.consolidationTargetTurns * MONTH;
    const survivedHours = q.consolidationHours ?? q.consolidationTurnsSurvived * MONTH;
    if (survivedHours >= targetHours && p.partyPurity >= 35) {
      return {
        endingId: 'total_victory',
        matchedPredicates: [{ id: 'consolidation_complete', factor: '守过巩固周期', actual: Math.floor(survivedHours / MONTH), threshold: Math.round(targetHours / MONTH), explanation: `完整守过 ${Math.floor(survivedHours / MONTH)} 个月巩固期且保持党内纯洁度 ${Math.round(p.partyPurity)}（底线 35），新政权在反扑与保供压力下站稳脚跟。` }],
      };
    }
    if (survivedHours >= targetHours + 12 * MONTH && p.partyPurity < 35) {
      return {
        endingId: 'post_takeover_restoration',
        matchedPredicates: [{ id: 'purity_erosion', factor: '变质失守', actual: Math.round(p.partyPurity), threshold: 35, explanation: `巩固期延宕至 ${Math.floor(survivedHours / MONTH)} 个月后党内纯洁度仍低于 35（当前 ${Math.round(p.partyPurity)}），政权在蜕化中丧失群众根基。` }],
      };
    }
  }
  return null;
}

export function determineEnding(s: SimulationState): EndingId | null {
  return evaluateEnding(s)?.endingId ?? null;
}

type Fact = [number, string, string];
function autopsy(s: SimulationState, id: EndingId, matchedPredicates: EndingPredicateMatch[] = []): PostGameDebrief['causalAutopsy'] {
  const { p1: p, p2: q, resources: r } = s;
  const hub = s.popGroups.hub_industrial_workers;
  const scaleReady = s.schemaVersion === 4 ? nationalOrgReadiness(s as V4State) : null;
  const materials = (s as V4State).strategicNetwork?.materials;
  const minFill = materials?.length ? Math.min(...materials.map(m => m.fill)) : 1;
  const supplyStrained = q.cityMaintenance < 60 || minFill < 0.9 || supplyLoss(s) > 7;
  const facts: Record<EndingId, Fact[]> = {
    adventurist_defeat: [
      [58 - p.economicCrisis, '全国危机', `危机读数为 ${Math.round(p.economicCrisis)}，旧秩序仍有腾挪余地。`],
      [50 - p.bourgeoisChaos, '上层裂痕', '内阁的公开争吵尚未妨碍各部执行同一份命令。'],
      [55 - p.spontaneity, '群众高潮', '急件里的热烈响应没有扩展为全国性的主动行动。'],
      [56 - p.effectiveOrgPower, '组织瓶颈', '调动能力取决于整条链条，外围、枢纽和纪律的缺口无法用声势代偿。'],
      ...(scaleReady && !scaleReady.ready ? [[100 * (1 - scaleReady.readiness), '全国组织规模', `在册正式党员 ${r.members} 人、脱产骨干 ${r.cadres} 人，尚未跨过全国接管门槛。`] as Fact] : []),
      ...(s.climax?.outcome === 'failed' ? [[105, '起义未竟', `起义之夜推进 ${s.climax.round} 轮后信心与延续度未能站稳，四项关键职能未能闭环。`] as Fact] : []),
      [52 - p.consciousness, '工联天花板', '愿意为工资交涉的工人，未必愿意承担接管责任。'],
      [42 - hub.support, '枢纽响应', '关键班组没有把零星声援变成集体承诺。'],
      [p.officerLoyalty * 0.83 - p.soldierAlienation, '军警分化', '基层的不满仍抵不过指挥层的约束。'],
      [p.leakBetrayalRisk - 38, '泄密风险', '消息先于决定传到了对手耳中。']],
    coopted_pseudo_win: [[100, '独立性让渡', `累计 ${Math.round(s.cooptedPoints ?? 0)} 点让步，议席的代价是丧失独立决策权。`],
      [p.legalBaggage, '合法包袱', '公开资产越多，撤回承诺所需付出的代价越高。'],
      [100 - p.partyPurity, '成员构成', '急速接纳的新盟友获得了对组织路线的发言权。'],
      [p.systemIllusion, '改良期待', '中派的公开许诺延长了群众等待兑现的时间。']],
    missed_window_coup: [[p.coupClock, '窗口耗尽', `戒严压力达到 ${Math.round(p.coupClock)}，拖延给了敌营重新协调的时间。`],
      [p.enemyPanicUnity, '敌营合流', '互相推责的派别开始把恢复秩序置于内部争执之上。'],
      [p.undisciplinedRiotRisk, '街头失控', '失去约束的破坏让沿街商户转而要求强力干预。'],
      [100 - p.consciousness, '动员落差', '生活压力带来的愤怒没有获得持久的组织承接。']],
    internal_collapse: [[100 - p.partyPurity, '投机渗入', '扩员速度超过审查能力，关键岗位失去信任。'],
      [100 - p.partyUnity, '内部离心', '各自为政让跨区协作无法维持。'], [p.leakBetrayalRisk, '泄密', '公开阵地与内部联络承担了相互传导的风险。'],
      [r.cadres ? 0 : 110, '骨干断层', `留任脱产骨干仅 ${r.cadres} 人，独立工作线失去了统筹。`],
      [100 - p.undergroundResilience, '联络损失', `累计确认 ${s.lostContactCount ?? 0} 处失联，备用网络难以接续。`]],
    post_takeover_restoration: [
      ...(supplyStrained ? [[Math.max(40, 100 - q.cityMaintenance), '城市断供', `城市维持读数 ${Math.round(q.cityMaintenance)}、三品最低满足率 ${Math.round(minFill * 100)}%，供应缺口削弱了基层信任。`] as Fact] : []),
      ...(q.oldRemnantCounterattack >= 55 ? [[q.oldRemnantCounterattack, '旧势力反扑', `旧势力反扑读数 ${Math.round(q.oldRemnantCounterattack)}，残存商路和境外联系把局部摩擦放大成了政治压力。`] as Fact] : []),
      ...(q.specialistSabotageRisk >= 55 || q.specialistUsability < 50 ? [[Math.max(q.specialistSabotageRisk, 100 - q.specialistUsability), '技术怠工', `技术怠工风险 ${Math.round(q.specialistSabotageRisk)}、专家可用度 ${Math.round(q.specialistUsability)}，账本与调度监督滞后。`] as Fact] : []),
      ...(q.cadreCorruption >= 45 ? [[q.cadreCorruption, '干部特权', `干部腐化读数 ${Math.round(q.cadreCorruption)}，内部优待侵蚀了基层配合核算的意愿。`] as Fact] : []),
      ...(q.postWinRelaxation >= 55 ? [[q.postWinRelaxation, '胜后松懈', `胜后松懈读数 ${Math.round(q.postWinRelaxation)}，接管后的生产纪律未能跟上日常需要。`] as Fact] : []),
    ],
    total_victory: [[q.cityMaintenance, '民生保供', `守过 ${q.consolidationTurnsSurvived} 个月巩固期，城市的日常供应经受住了反扑。`],
      [q.specialistUsability, '核算与技术', '旧有技术经验在公开监督下转化为可持续的公共服务。'],
      [100 - q.cadreCorruption, '基层问责', '特权没有吞没基层监督，群众仍有能力纠正干部的决定。'],
      [p.consciousness, '政治自觉', '揭露和实际战果使最初的抗议者愿意承担接管后的工作。'],
      [q.newLaborDiscipline, '生产纪律', '临时动员逐步转化为日常协作，接管后的松懈没有压垮生产。']],
  };
  const core = (s.regions ?? []).filter(isCore), held = core.filter(secured);
  const lifelines = (s.regions ?? []).filter(vital).map(x => x.name + '供给 ' + Math.round(x.supplyHealth)).join('、');
  const roster = s.cadreRoster ?? [];
  const losses = roster.filter(c => c.status !== 'active').map(c => c.title + ({ hiding: '潜伏', arrested: '被捕', expelled: '除名', defected: '变节', active: '在岗' })[c.status]);
  const worst = roster.filter(c => c.status === 'active').sort((a,b) => b.corruptionDrift - a.corruptionDrift)[0];
  const a = s.international;
  const regional = held.length ? `停摆或移交的要地有${held.map(x => x.name).join('、')}。` : '港口、电网、行政区与卫戍站均未形成停摆或移交。';
  const personnel = losses.length ? losses.join('、') + '。' : '中央名册全员在岗。';
  const money = `物价压力 ${Math.round(p.inflationRate ?? 0)}，资本外逃 ${Math.round(p.capitalFlight ?? 0)}，财政缺口 ${Math.round(p.fiscalDeficit ?? 0)}。`;
  const foreign = a ? `外部施压 ${Math.round(a.hegemonPressure)}，列强裂痕 ${Math.round(a.greatPowerRivalry)}，扣除海外声援与分歧后，封锁压力为 ${Math.round(blockadePressure(s))}。` : '';
  const details = [regional + (s.phase === 2 ? lifelines + '。' : ''), personnel + (s.phase === 2 && worst ? `在岗者中特权倾向最高的是${worst.title}，记为 ${Math.round(worst.corruptionDrift)}。` : ''),
    money + ((p.fiscalDeficit ?? 0) >= 65 ? '欠饷和补贴拖欠削弱了内阁调度。' : '') + foreign];
  if (id === 'adventurist_defeat' && !uprisingChecks(s).hubs) facts[id].push([105,'要地未稳','关键班组的承诺与当地实际控制未能同时到位。']);
  if (id === 'post_takeover_restoration' && supplyLoss(s) > 7) facts[id].push([105,'城乡断供','粮车与电力的缺口传到了市区。']);

  // 先列结局判定直接命中的硬条件，再用真正越过警戒线的同期助推因素补全，绝不捏造未发生的断供或松懈。
  const result: PostGameDebrief['causalAutopsy'] = [];
  const usedFactors = new Set<string>();
  for (const m of matchedPredicates) {
    const idx = result.length;
    usedFactors.add(m.factor);
    result.push({
      factor: m.factor,
      explanation: dispatchText(m.explanation + (details[idx] ?? '')),
      verdict: id === 'total_victory' ? 'decisive_asset' : 'fatal_drag',
    });
    if (result.length >= 3) break;
  }
  const rest = facts[id]
    .filter(([sc, factor]) => sc > 0 && !usedFactors.has(factor) && !(matchedPredicates.some(m => m.id === 'remnant_counterattack') && factor === '旧势力反扑'))
    .sort((a, b) => b[0] - a[0]);
  for (const [sc, factor, explanation] of rest) {
    if (result.length >= 3) break;
    const idx = result.length;
    result.push({
      factor,
      explanation: dispatchText(explanation + (details[idx] ?? '')),
      verdict: id === 'total_victory' ? 'decisive_asset' : matchedPredicates.length > 0 ? 'turning_point' : sc > 0 ? 'fatal_drag' : 'turning_point',
    });
  }
  return result;
}

export function debrief(s: SimulationState, endingId: EndingId, matchedPredicates?: EndingPredicateMatch[]): PostGameDebrief {
  const { economicCrisis, profitRate, spontaneity, consciousness, fatigue, partyPurity, partyUnity, effectiveOrgPower,
    undisciplinedRiotRisk, leakBetrayalRisk, internationalProletariatSupport } = s.p1;
  const row = endings[endingId];
  const resolvedMatches = matchedPredicates ?? (evaluateEnding(s)?.endingId === endingId ? evaluateEnding(s)!.matchedPredicates : []);
  const causal = (s.causalRecords ?? s.causalHistory ?? []).map(r => ({ ...r, summary: dispatchText(r.summary) }));
  const summary=policySummary(s as V4State);
  if(summary)causal.push({id:'policy-review',occurredAtHour:s.clock?.elapsedHours??0,category:'policy',causeIds:[],consequenceIds:[],summary});
  return { title: dispatchText(row.title), subtitle: dispatchText(row.subtitle), epilogue: dispatchText(row.epilogue), endingId, turnsPlayed: s.history.length, finalAct: s.act, finalPhase: s.phase,
    matchedPredicates: resolvedMatches,
    causalAutopsy: autopsy(s, endingId, resolvedMatches), history: s.history,
    chronicle: (s.chronicle ?? []).map(entry => ({ ...entry, text: dispatchText(entry.text) })),
    causalRecords: causal, causalHistory: causal, elapsedHours: s.clock?.elapsedHours,
    declassifiedMetrics: {
      economicCrisis, profitRate, spontaneity, consciousness, fatigue, partyPurity, partyUnity, effectiveOrgPower,
      undisciplinedRiotRisk, leakBetrayalRisk, internationalProletariatSupport,
      cityMaintenance: s.phase === 2 ? s.p2.cityMaintenance : null,
      specialistUsability: s.phase === 2 ? s.p2.specialistUsability : null,
      cadreCorruption: s.phase === 2 ? s.p2.cadreCorruption : null,
    } };
}
