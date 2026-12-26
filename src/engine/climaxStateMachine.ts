import { worldTier } from './worldPremises';
import { clockView, indicatorTrend } from './simulationClock';
import { rankEditorialTopics, factionOverview } from './factionDynamics';
import { buildEditorialDrafts } from './propagandaDesk';
import { networkSummary } from './strategicNetwork';
import { orgSummary } from './workforcePlanner';
import balance from '../../data/balance/v4_balance.json';
import type { ClimaxOrder, ClimaxState, DomainId, LineEffort, QualitativeStatusLamp, V4State } from '../../data/schema/data_contract';
import { domainScore } from './phaseAndEndings';
export { domainScore };
import { advanceClock, cap, MONTH, score, STAGE_HOURS } from './simulationClock';
import { nationalOrgReadiness } from './organizationGrowth';
import { archiveSuperseded } from './eventDeployment';
import { drawEvents } from './contradictionEngines';
const cfg = balance.climax;
export const domainNames: Record<DomainId,string> = {
  communication:'信息联络',energy_transport:'能源交通',payment_administration:'支付行政',public_institutions:'公共机构与兵营',
};
export const domains = Object.keys(domainNames) as DomainId[];
const mean = (items:number[]) => items.reduce((a,b) => a + b,0) / items.length;
function service(s: V4State, id: DomainId) {
  const x = s.strategicNetwork.serviceLevels;
  switch (id) {
    case 'communication': return 60 * x.power_cloud + .4 * (s.cyber?.meshResilience ?? s.p1.undergroundResilience);
    case 'energy_transport': return 100 * Math.min(x.power_cloud,x.port_coldchain);
    case 'payment_administration': return 100 * x.payment_clearing;
    case 'public_institutions': return 50 * (x.medical_food + x.housing_rent);
  }
}
export function beginClimax(s: V4State, objectiveWindow: boolean): ClimaxState {
  if (s.phase !== 1 || s.act !== 3 || s.clock.stage !== 'act3a' || s.climax || s.ending || !objectiveWindow || !nationalOrgReadiness(s).ready) throw new Error('起义条件尚未形成');
  const p = s.p1, records = {} as ClimaxState['domains'];
  for (const id of domains) {
    const continuity = score(service(s,id)), legitimacy = score(.55 * p.consciousness + .45 * p.effectiveOrgPower);
    const confidence = score(.4 * p.partyUnity + .3 * p.partyPurity + .3 * (100 - p.fatigue));
    const node = { legitimacy,continuity,confidence,disruption:100 - continuity,peak:0 };
    node.peak = domainScore(node); records[id] = node;
  }
  s.clock = { ...s.clock,stage:'act3b',stageEnteredAtHour:s.clock.elapsedHours };
  s.climax = { startedAtHour:s.clock.elapsedHours,round:0,maxRounds:cfg.maxRounds,momentum:score(.5 * p.effectiveOrgPower + .3 * p.consciousness + .2 * p.partyUnity),
    domains:records,rounds:[],outcome:'ongoing',accumulatedDisruption:0,unresolvedCommitments:0,inheritedLoss:0 };
  archiveSuperseded(s);
  drawEvents(s);
  return s.climax;
}
function inheritTransfer(s: V4State, c: ClimaxState) {
  const q = s.p2, p = s.p1, g = s.params;
  const baseline = .45 * g.monopolyConcentration + .55 * g.educationDiscipline;
  const distress = domains.map(id => c.domains[id].disruption / 100);
  const loss = cap(.5 * c.accumulatedDisruption / c.round + .5 * Math.max(...distress));
  const vacuum = 1 - c.domains.public_institutions.legitimacy / 100;
  c.inheritedLoss = loss;
  s.phase = 2; s.act = 4; q.unlocked = true; q.takeoverTurn = s.turn;
  q.consolidationHours = 0; q.targetHours = cfg.consolidationMonths * MONTH;
  q.consolidationTurnsSurvived = 0; q.consolidationTargetTurns = cfg.consolidationMonths;
  q.cityMaintenance = score(.65 * baseline + .22 * g.foodSelfSufficiency + .12 * p.consciousness - cfg.serviceLoss * loss - 12 * c.unresolvedCommitments - 8 * vacuum);
  q.specialistUsability = score(.65 * baseline + .25 * p.consciousness - cfg.expertLoss * vacuum - 10 * loss);
  q.oldRemnantCounterattack = score(27 + .19 * g.externalInterventionRisk + .055 * g.stateSurveillance + .16 * p.enemyPanicUnity + 8 * loss);
  q.specialistSabotageRisk = score(84 - .32 * p.consciousness - .26 * p.partyPurity + 12 * ((p.capitalFlight ?? 0) / 100) ** 2);
  q.cadreCorruption = score(11 + .35 * (100 - p.partyPurity) + p.legalBaggage / 6);
  q.postWinRelaxation = score(44 + .3 * p.fatigue - .24 * p.consciousness);
  q.newLaborDiscipline = score(.52 * p.consciousness + .4 * g.educationDiscipline - 10 * loss);
  p.preparedness.specialist_oversight = .18 * p.preparedness.intel_audit_discipline;
  p.preparedness.city_supply_defense = .2 * p.preparedness.rural_outreach + .08 * p.preparedness.hub_factory_cells;
}
// 本函数独占六小时时钟提交。先完成同一时段的人力、收支与自然演变，外层不得再次推进时钟。
export function advanceClimax(s: V4State, orders: readonly ClimaxOrder[], paidWork: LineEffort) {
  const c = s.climax, bill = s.lastBudget, dt = STAGE_HOURS.act3b;
  if (!c || s.ending || s.clock.stage !== 'act3b' || c.outcome !== 'ongoing' || c.round >= cfg.maxRounds || s.clock.elapsedHours !== c.startedAtHour + dt * c.round) throw new Error('起义记录已封存或缺期');
  if (!bill || bill.startsAtHour !== s.clock.elapsedHours || bill.endsAtHour !== s.clock.elapsedHours + dt) throw new Error('当班账目未结');
  if (orders.some(o => !Object.hasOwn(domainNames,o.domain) || !['handover','continuity','confidence'].includes(o.focus)) || new Set(orders.map(o => o.domain)).size !== orders.length) throw new Error('起义决断单重复或不明');
  const capacity = cap((paidWork.peripheral_mutual_aid + paidWork.intel_audit_discipline + paidWork.hub_factory_cells + paidWork.underground_network) / 2);
  const effort = capacity * Math.min(1,2 / Math.max(1,orders.length));
  const gap = cap((bill.payableTotal - bill.plannedPayment) / Math.max(1,bill.payableTotal));
  const stress = cap((s.p1.fatigue + s.p1.enemyPanicUnity + s.p1.leakBetrayalRisk) / 300);
  let gain = 0;
  for (const id of domains) {
    const d = c.domains[id], focus = orders.find(o => o.domain === id)?.focus;
    const support = focus ? effort : 0;
    d.legitimacy = score(d.legitimacy + support * (focus === 'handover' ? 12 : 3) - 3 * stress - 2 * gap);
    d.continuity = score(d.continuity + .18 * (service(s,id) - d.continuity) + support * (focus === 'continuity' ? 11 : 2) - 3 * stress - 3 * gap);
    d.confidence = score(d.confidence + support * (focus === 'confidence' ? 11 : 3) + .05 * (d.legitimacy - d.confidence) - 3 * stress - 4 * gap);
    d.disruption = score(100 - d.continuity);
    const result = domainScore(d);
    gain += Math.max(0,result - d.peak); d.peak = Math.max(result,d.peak);
  }
  const progress = cap(gain / 10), disruption = mean(domains.map(id => c.domains[id].disruption)) / 100;
  c.accumulatedDisruption += disruption; c.unresolvedCommitments = cap(.7 * c.unresolvedCommitments + gap);
  c.momentum = score(cfg.retention * c.momentum + cfg.gain * progress - cfg.disruptionLoss * disruption - cfg.unpaidLoss * gap - (progress < .05 ? cfg.delayLoss : 0));
  c.round++;
  c.rounds.push({ round:c.round,atHour:s.clock.elapsedHours + dt,progress,disruption,momentum:c.momentum });
  const values = domains.map(id => domainScore(c.domains[id]));
  const collapse = c.momentum < cfg.minimumMomentum || Math.min(s.p1.partyUnity,s.p1.partyPurity) <= 12 || s.resources.cadres <= 0;
  const transfer = c.round >= cfg.minRounds && c.momentum >= cfg.transferMomentum && Math.min(...values) >= cfg.minimumDomain && mean(values) >= cfg.meanDomain && c.rounds.some(r => r.progress > 0);
  if (collapse) c.outcome = 'failed';
  else if (transfer) c.outcome = 'transferred';
  else if (c.round === cfg.maxRounds) c.outcome = 'failed';
  s.clock = advanceClock(s.clock,dt,c.outcome === 'transferred' ? 'act4' : 'act3b');
  if (c.outcome === 'transferred') inheritTransfer(s,c);
  return c.outcome;
}
export function climaxView(s: V4State) {
  const c = s.climax;
  if (!c || s.clock.stage !== 'act3b') return undefined;
  const axisTier = (v: number) => v < 45 ? '告急' : v < 62 ? '吃紧' : '稳固';
  return { round:c.round, momentumLabel:c.momentum < 25 ? '联络动摇' : c.momentum < 50 ? '意见相持' : '各地接续回应',
    domains:domains.map(id => {
      const d = c.domains[id];
      const weakestFocus: ClimaxOrder['focus'] = d.continuity <= d.legitimacy && d.continuity <= d.confidence ? 'continuity'
        : d.legitimacy <= d.confidence ? 'handover' : 'confidence';
      return {
        id, name: domainNames[id],
        report: d.continuity < 40 ? '值守中断，民生受阻' : domainScore(d) < 60 ? '夺权进展尚待复核' : '轮值与授权已获确认',
        handoverTier: axisTier(d.legitimacy),
        continuityTier: axisTier(d.continuity),
        confidenceTier: axisTier(d.confidence),
        weakestFocus,
      };
    }) };
}
import {dispatchText} from './metadata';
const tactics = {wait_and_trap:'放长线钓鱼',pseudo_reform:'改良让步',divide_hate:'煽动对立',repression:'高压镇压'};
export function stageIndicators(s:V4State):Record<string,number>{
  const p=s.p1,q=s.p2;
  const result:Record<string,number>={};
  for(const part of [p,q,s.cyber,s.international])for(const [key,value] of Object.entries(part??{})){
    if(typeof value==='number')result[key]=value;
  }
  result.regimeTactic={pseudo_reform:0,divide_hate:1,wait_and_trap:2,repression:3}[p.regimeTactic];
  result.treasury=s.lastBudget?.unpaidObligations?20:s.resources.funds>s.finance.restrictedCash?75:40;
  result.cooptedRisk=score((s.cooptedPoints ?? 0) * 18);
  result.breathingRoom=Math.max(0,100-q.breathingRoomUsed*20);
  if(s.climax){result.momentum=s.climax.momentum;for(const id of domains)result[id]=domainScore(s.climax.domains[id]);}
  return result;
}
export function stageLamps(s:V4State):QualitativeStatusLamp[]{
  const p=s.p1, values=stageIndicators(s);
  const lamps:QualitativeStatusLamp[]=[];
  function add(group:QualitativeStatusLamp['group'],key:string,label:string,note:string,adverse=false,tier?:string,tone?:QualitativeStatusLamp['tone']){
    const value = values[key] ?? 0, n = adverse ? 100 - value : value;
    lamps.push({group,key,label:dispatchText(label),briefNote:dispatchText(note),trend:indicatorTrend(s,key,value),      tierText:dispatchText(tier??worldTier(value)),
      tone:tone??(n<30?'danger':n<55?'amber':n<75?'calm':'bright')});
  }
  if(s.clock.stage==='act3b'&&s.climax){
    add('climax','momentum','起义章节信心','各地授权仍须逐项兑现。');
    for(const id of domains)add('climax',id,domainNames[id],'以当班签收记录为准。');
    add('masses','spontaneity','群众自发性','各地自行停工、请愿与走上街头的意愿。');
    add('masses','consciousness','群众自觉性','共同判断形势、遵守约定与集体行动的能力。');
    add('party','leakBetrayalRisk','泄密与背叛风险','联络暴露和内部动摇共同影响。',true);
  } else if(s.phase===2){
    const g='consolidation';
    add(g,'cityMaintenance','城市基础维持率','水电、支付、交通、食品与医疗联合回单。');
    add(g,'oldRemnantCounterattack','旧势力残余反扑','各区复核撤资与囤货记录。',true);
    add(g,'treasury','新政权保供财政','核对可用余额与到期欠款。',false,s.lastBudget?.unpaidObligations?'欠款未清':values.treasury>50?'尚有余款':'周转吃紧');
    add(g,'specialistUsability','技术专家可用度','值守和技术交班记录反映技术队伍的到岗情况。');
    add(g,'specialistSabotageRisk','技术专家怠工/叛变风险','比对签字、交班与现场完工记录。',true);
    add(g,'cadreCorruption','干部特权腐化度','领用账与公示记录由基层复核。',true);
    add(g,'postWinRelaxation','“想舒口气”的松懈心态','各班组交接缺口与缺勤记录。',true);
    add(g,'newLaborDiscipline','新劳动纪律','考察轮值和集体约定能否兑现。');
    add(g,'breathingRoom','喘息时机/退让空间','反复退让会压缩后续的调度余地。');
  }else{
    add('masses','spontaneity','群众自发情绪','各地自行停工、请愿与走上街头的意愿。');
    add('masses','consciousness','群众政治自觉','共同判断形势、遵守约定与集体行动的能力。');
    add('masses','fatigue','群众疲惫度','停工与生活压力能否继续承受。',true);
    add('masses','systemIllusion','体制改良幻想','观察福利承诺是否转成对旧秩序的信任。',true);
    add('economy','economicCrisis','经济危机程度','综合失业、债务与断供压力。',true);
    add('economy','inflationRate','物价与房租','市集和租户会抄送最新价目。',true);
    add('economy','capitalFlight','资金外流','离岸汇款挤占进口结算额度。',true);
    add('economy','fiscalDeficit','旧库财政赤字','各地对照拨款凭单和实发日期。',true);
    add('regime','regimeTactic','统治阶级当前主招数','趋势按公开让步至高压镇压的压力排序。',false,tactics[p.regimeTactic],p.regimeTactic==='repression'?'danger':'amber');
    add('regime','bourgeoisChaos','资产阶级混乱度','核对商会与内阁的决议分歧。');
    add('regime','rivalPartyChaos','敌对政党混乱度','议案失信与派别分裂的合并影响。');
    add('regime','enemyPanicUnity','敌方恐慌抱团度','恐慌会让对立派别转向联合。',true);
    add('regime','coupClock','戒严政变风险','比对议会停摆和调令。',true);
    add('regime','soldierAlienation','基层士兵/辅警离心度','拒绝原有命令与接受集体授权仍有距离。');
    add('regime','officerLoyalty','高层军官忠诚度','考察旧指挥链的凝聚程度。',true);
    add('party','peripheralCoverage','外围非党组织覆盖','核对工会、社区站和互助点的活动。');
    add('party','legalPresence','合法阵地','公开刊物与议场活动的触达能力。');
    add('party','legalBaggage','合法包袱','依赖公开渠道带来停付和收编压力。',true);
    add('party','undergroundResilience','地下备份韧性','公开渠道中断后的联络能力。');
    add('party','intelAccuracy','情报真实度','交叉核实不足会造成延迟与误判。');
    add('party','effectiveOrgPower','真正能调动的组织力','综合群众状态、组织覆盖与枢纽控制。');
    add('party','undisciplinedRiotRisk','无纪律与乱打砸风险','行动意愿超过集体约束时风险上升。',true);
    add('party','leakBetrayalRisk','泄密与背叛风险','联络暴露和内部动摇共同影响。',true);
    add('party','cooptedRisk','独立路线防线','在议会与中派妥协让步会侵蚀独立性，逼近红线将滑向招安收编。',true,
      (s.cooptedPoints ?? 0) >= 4 ? '濒临招安' : (s.cooptedPoints ?? 0) >= 2 ? '让步偏多' : (s.cooptedPoints ?? 0) >= 1 ? '略有妥协' : '立场独立');
    add('international','internationalTurmoil','国际混乱程度','外部冲突同时影响贸易与干预能力。',true);
  }
  add('international','internationalProletariatSupport','国际无产阶级支持率','观察跨国工会声援和拒运记录。');
  add('party','partyPurity','党内纯洁度','审查、扩员与利益牵连共同影响。');
  add('party','partyUnity','党内团结度','观察各支部能否执行共同决议。');
  return lamps;
}
export function stageView(s:V4State, liveOrgDraft?: V4State, liveStanding?: V4State['standingOrders']){
  const lamps=stageLamps(s),after=s.phase===2;
  const agenda=rankEditorialTopics(s);
  return {...clockView(s.clock),pressMasthead:agenda.pressMasthead,recommendedEditorialTopics:agenda.recommendedEditorialTopics,
    editorialDrafts:buildEditorialDrafts(s,agenda),orgSummary:orgSummary(liveOrgDraft ?? s, liveStanding),standingOrders:structuredClone(s.standingOrders),
    climaxView:climaxView(s),factionOverview:factionOverview(s),networkSummary:networkSummary(s),
    stageLamps:lamps,situationLamps:after?lamps.slice(0,3):lamps,phase2Lamps:after?lamps.slice(3):[]};
}
