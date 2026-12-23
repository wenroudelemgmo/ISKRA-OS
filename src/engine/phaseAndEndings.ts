import endings from '../../data/narrative/endings.json';
import balance from '../../data/balance/v4_balance.json';
import { dispatchText } from './metadata';
import type { EndingId, GameAct, PostGameDebrief, SimulationState, StruggleStance, V4State } from '../../data/schema/data_contract';
import { clamp, type Effort } from './politicalEconomy';
import { draw } from './prng';
import { plant } from './contradictionEngines';
import { computeRegionalHubControl, isCore, openSupply, secured, supplyLoss, vital } from './regionalNodes';
import { blockadePressure } from './internationalSystem';
import { MONTH, probForHours, QUARTER, score } from './simulationClock';
import { nationalOrgReadiness } from './organizationGrowth';
import type { InstitutionalDomainState } from '../../data/schema/data_contract';

// 交接判定与编辑部按同一标准评估各项公共职能。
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
  s.resources.funds = Math.floor(s.resources.funds * (1 - .45 * drain - .22 * creditFreeze));
  q.specialistSabotageRisk = clamp(84 - .32 * p.consciousness - .26 * p.partyPurity + 12 * creditFreeze);
  q.cityMaintenance = clamp(.65 * infrastructure + .22 * g.foodSelfSufficiency + .12 * p.consciousness - 6 * drain - 8 * creditFreeze - .4 * supplyLoss(s));
  q.oldRemnantCounterattack = clamp(27 + .19 * g.externalInterventionRisk + .055 * g.stateSurveillance + .16 * p.enemyPanicUnity);
  q.cadreCorruption = clamp(11 + (100 - p.partyPurity) * .35 + p.legalBaggage / 6);
  q.postWinRelaxation = clamp(44 + p.fatigue * 0.3 - 0.24 * p.consciousness);
  q.newLaborDiscipline = clamp(0.52 * p.consciousness + 0.4 * g.educationDiscipline);
  p.preparedness.specialist_oversight = p.preparedness.intel_audit_discipline * 0.18;
  p.preparedness.city_supply_defense = p.preparedness.rural_outreach * 0.2 + p.preparedness.hub_factory_cells * 0.08;
}

export function consolidate(s: SimulationState, w: Effort, dt = QUARTER) {
  const { p1: p, p2: q, params: g } = s;
  const h = dt / QUARTER;
  const staffed = (effort: number) => Math.min(1, effort) + .45 * Math.max(0, effort - 1);
  const experts = staffed(w.specialist_oversight), supply = staffed(w.city_supply_defense), audit = staffed(w.intel_audit_discipline);
  const farms = s.popGroups.middle_small_farmers.support;
  const vigilance = p.consciousness * p.partyPurity / 10000;
  const embargo = blockadePressure(s), flight = (p.capitalFlight ?? 0) / 100;
  q.postWinRelaxation = clamp(q.postWinRelaxation + h * (8 - 4 * audit - 4.5 * vigilance - 2.5 * staffed(w.hub_factory_cells)));
  q.newLaborDiscipline = clamp(q.newLaborDiscipline + h * (5 * vigilance + 3 * supply - q.postWinRelaxation / 8));
  const scarcity = Math.max(0, 65 - q.cityMaintenance) / 12;
  const industry = s.industryShares.core_heavy_energy + s.industryShares.general_mfg_construction;
  const inertia = clamp((Math.min(g.monopolyConcentration, g.educationDiscipline) - 70) / 12, 0, 1) *
    Math.min(1, s.popGroups.white_collar_intelligentsia.popShare / .16) * Math.min(1, industry / 36);
  q.cadreCorruption = clamp(q.cadreCorruption + h * (7.5 + q.postWinRelaxation / 10 + scarcity + q.breathingRoomUsed + .9 * inertia - 8.5 * audit - 4.5 * vigilance));
  q.specialistSabotageRisk = clamp(q.specialistSabotageRisk + h * (q.oldRemnantCounterattack / 8.5 + 5 + embargo / 32 + 2 * flight + 2.4 * inertia - 8.5 * experts - 6.5 * vigilance));
  q.specialistUsability = clamp(q.specialistUsability + h * (experts * 10.5 + q.newLaborDiscipline / 28 - q.specialistSabotageRisk / 6.5 - 2));
  const mobilization = Math.min(.43, .38 * g.stateSurveillance / 90 + g.externalInterventionRisk / 600);
  const domesticNetwork = (.34 * g.monopolyConcentration + .28 * g.laborAristocracyPool) / 90;
  const cfg = balance.consolidation;
  const remnant = 1.12 + domesticNetwork + mobilization + .14 * inertia + embargo / 185 + .16 * flight + g.foreignPenetration / 420;
  // 断供给旧商路留下空间。常规压力按时间积分，独立冲击的方差与时长成正比。
  const shortage = Math.max(0, 1 - q.cityMaintenance / 80);
  // Consistent essentials reduce everyday dissatisfaction; conversely shortages still add pressure.
  const continuity = Math.max(0, Math.min(1,(q.cityMaintenance-55)/35)) *
    Math.max(0, Math.min(1,(q.specialistUsability-35)/45));
  const pressure = cfg.quarterlyPressure * remnant + cfg.shortagePressure * shortage + q.cadreCorruption / 28 - cfg.serviceContinuityCredit*continuity;
  const defense = 9.5 * supply + 4.8 * experts + 3.8 * staffed(w.rural_outreach) +
    3.2 * staffed(w.hub_factory_cells) + 4.8 * vigilance + farms / 24;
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

export function determineEnding(s: SimulationState): EndingId | null {
  const { p1: p, p2: q, resources: r } = s;
  if (s.climax?.outcome === 'failed') {
    return p.partyPurity <= 12 || p.partyUnity <= 12 || r.cadres <= 0 ? 'internal_collapse' : 'adventurist_defeat';
  }
  if (s.phase === 2 && (q.cityMaintenance <= 15 || q.cadreCorruption >= 88 || q.oldRemnantCounterattack >= 92 ||
    (q.specialistSabotageRisk >= 95 && q.specialistUsability <= 15))) return 'post_takeover_restoration';
  if (s.phase === 1 && (s.cooptedPoints ?? 0) >= 6) return 'coopted_pseudo_win';
  if (p.partyPurity <= 12 || p.partyUnity <= 12 || r.cadres <= 0 || (r.members <= 2 && p.undergroundResilience <= 10)) return 'internal_collapse';
  if (s.phase === 1 && p.coupClock >= 100) return 'missed_window_coup';
  if (s.phase === 2) {
    const targetHours = q.targetHours ?? q.consolidationTargetTurns * MONTH;
    const survivedHours = q.consolidationHours ?? q.consolidationTurnsSurvived * MONTH;
    if (survivedHours >= targetHours && p.partyPurity >= 35) return 'total_victory';
    if (survivedHours >= targetHours + 12 * MONTH && p.partyPurity < 35) return 'post_takeover_restoration';
  }
  return null;
}

export function advancePhase(s: SimulationState, stance: StruggleStance, work: Effort, dt = QUARTER): EndingId | null {
  s.act = currentAct(s);
  const terminal = determineEnding(s);
  if (terminal) return terminal;
  if (s.phase === 2) {
    consolidate(s, work, dt);
    return determineEnding(s);
  }
  if (stance !== 'armed_uprising') return null;
  const checks = uprisingChecks(s);
  const failures = Object.values(checks).filter(ok => !ok).length;
  if (!failures) takeover(s);
  else if (!checks.window || failures >= 2 || s.p1.leakBetrayalRisk >= 60) return 'adventurist_defeat';
  else {
    s.p1.coupClock = clamp(s.p1.coupClock + 33);
    s.p1.fatigue = clamp(s.p1.fatigue + 14);
    s.p1.spontaneity = clamp(s.p1.spontaneity - 16);
    s.act = currentAct(s);
  }
  return determineEnding(s);
}

type Fact = [number, string, string];
function autopsy(s: SimulationState, id: EndingId): PostGameDebrief['causalAutopsy'] {
  const { p1: p, p2: q, resources: r } = s;
  const hub = s.popGroups.hub_industrial_workers;
  const scaleReady = s.schemaVersion === 4 ? nationalOrgReadiness(s as V4State) : null;
  const facts: Record<EndingId, Fact[]> = {
    adventurist_defeat: [
      [58 - p.economicCrisis, '全国危机', `危机读数为 ${Math.round(p.economicCrisis)}，旧秩序仍有腾挪余地。`],
      [50 - p.bourgeoisChaos, '上层裂痕', '内阁的公开争吵尚未妨碍各部执行同一份命令。'],
      [55 - p.spontaneity, '群众高潮', '急件里的热烈响应没有扩展为全国性的主动行动。'],
      [56 - p.effectiveOrgPower, '组织瓶颈', '调动能力取决于整条链条，外围、枢纽和纪律的缺口无法用声势代偿。'],
      ...(scaleReady && !scaleReady.ready ? [[100 * (1 - scaleReady.readiness), '全国组织规模', `在册正式党员 ${r.members} 人、脱产骨干 ${r.cadres} 人，尚未跨过全国接管门槛。`] as Fact] : []),
      ...(s.climax?.outcome === 'failed' ? [[105, '交接失速', `交接之夜推进 ${s.climax.round} 轮后信心与延续度未能站稳，四项关键职能未能闭环。`] as Fact] : []),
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
    post_takeover_restoration: [[100 - q.cityMaintenance, '城市断供', '停电和缺粮让接管时积累的信任迅速流失。'],
      [q.oldRemnantCounterattack, '旧势力反扑', '残存商路和境外联系把局部短缺放大成了政治压力。'],
      [q.specialistSabotageRisk, '技术怠工', '账本与调度的监督滞后，专家拖延的损失由全城承担。'],
      [q.cadreCorruption, '干部特权', '内部优待侵蚀了基层继续配合核算的意愿。'],
      [q.postWinRelaxation, '胜后松懈', '接管后的生产纪律没能跟上居民的日常需要。']],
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
  return facts[id].sort((a, b) => b[0] - a[0]).slice(0, 3).map(([score, factor, explanation],i) => ({
    factor, explanation: explanation + details[i], verdict: id === 'total_victory' ? 'decisive_asset' : score > 0 ? 'fatal_drag' : 'turning_point',
  }));
}

export function debrief(s: SimulationState, endingId: EndingId): PostGameDebrief {
  const { economicCrisis, profitRate, spontaneity, consciousness, fatigue, partyPurity, partyUnity, effectiveOrgPower,
    undisciplinedRiotRisk, leakBetrayalRisk, internationalProletariatSupport } = s.p1;
  const row = endings[endingId];
  const causal = (s.causalRecords ?? s.causalHistory ?? []).map(r => ({ ...r, summary: dispatchText(r.summary) }));
  return { title: dispatchText(row.title), subtitle: dispatchText(row.subtitle), epilogue: dispatchText(row.epilogue), endingId, turnsPlayed: s.history.length, finalAct: s.act, finalPhase: s.phase,
    causalAutopsy: autopsy(s, endingId), history: s.history,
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
