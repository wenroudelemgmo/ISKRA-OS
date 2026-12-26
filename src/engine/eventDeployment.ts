import { currentClaimsHold } from './worldPremises';
import cfg from '../../data/balance/v4_balance.json';
import compiled from '../../data/events/events_compiled.json';
import type { CompiledEventDef, DeploymentBatch, EventChoiceDef, EventDeclineSeverity, EventDemandTier, EventInstance, EventOutcomeRule, EventResourceDemand, LineEffort, SimulationState,
  ResolutionGrade, V4State, V4TurnOrders, WorkforceReservation } from '../../data/schema/data_contract';
import { cap, count, hours, STAGE_HOURS } from './simulationClock';
const tuning = cfg.events;
export const partialPrepGap = 14;

function deploymentExecution(gap: number, supplied: number) {
  // 尚欠火候时，满员也只能部分成功。保留原有薄弱准备的失败曲线。
  const quality = gap <= 0 ? 1 : gap <= partialPrepGap
    ? .74 - .20 * (gap / partialPrepGap)
    : cap(.49 - gap / 100);
  const execution = quality * supplied ** tuning.fulfillmentExponent;
  return supplied < .8 ? Math.min(execution, tuning.partial - .01) : execution;
}
// 只放行逐条核过语义的组合。第三项与两条路线均冲突。
const parallel: Record<string,string[]> = { EV_P1_FLEX_EMPLOYMENT:['A','B'], EV_P4_02:['A','B'], EV_P4_14:['A','C'] };
import type {DispatchTrack} from '../../data/schema/data_contract';
// 在编译目录初始化前归类，避免抽件模块与目录互相读取尚未初始化的常量。
export function classifyEventTrack(e:CompiledEventDef):DispatchTrack {
  // 已编目急件以所属系列为准，例如涉及保密的党内整编仍是路线决议。
  if (e.phase === 1 && /^EV_(P5_PARL|P4)_/.test(e.id)) return 'parliament';
  if (e.id.startsWith('EV_P5_BLOOD_')) return 'crisis';
  if (e.id.startsWith('EV_P5_CRACK_')) return 'crackdown';
  if (e.id.startsWith('EV_P5_POLICY_')) return 'policy';
  const text = e.category + e.title;
  if (/议会|政党|多党|中派|圆桌|结盟|选举|法案|立法|表决|议案|听证/.test(text)) return 'parliament';
  if (/反扑|封杀|封号|查封|收网|暗桩|保密|黑帮|禁令|镇压/.test(text)) return 'crackdown';
  return /党内|纯洁|清党|纪律|干训|专家|公社|腐化|松懈|退让/.test(text) ? 'policy' : 'crisis';
}
const NON_FIELD_WORKLINES = new Set(['intel_audit_discipline', 'underground_network', 'legal_platform', 'interparty_diplomacy', 'political_exposure']);
const PASSIVE_COMPROMISE_RE = /递交请愿|劝说.*撤离|劝.*先停|撤销罢工|认罪换|附和中派|合并竞选|冲进中产选区|等.*接管|外资接管|财务统一接管|调取清场|镇压罢工|签下.*退让|撤离.*软件|静默撤离|跳过.*接管|晒出.*抢修/;
const FIELD_ACTION_RE = /(?:组织|发动|号召|派出|调派|动用|发起|鼓动|放任).{0,24}(?:纠察|上街|街头动员|联合停机|警示停摆|全线停摆|封锁厂门|堵死|冲进.{0,6}(?:大厅|议会|车间|机房|豪宅|地铁|招商)|武装(?:查抄|征粮|巡逻|围剿|小组|纠察|护粮|起义)|围堵(?:大门|电视台|房东|厂门)|护厂|接管(?:冷库|机房|控制台|指挥|电网))|跨厂纠察|联合停机|全城罢工|全线停摆|警示停摆|秘密大转移/;

function fieldAction(c: EventChoiceDef) {
  if (c.demandTier) return c.demandTier === 'field_normal' || c.demandTier === 'field_intense';
  if (PASSIVE_COMPROMISE_RE.test(c.label) || restrainedChoice(c)) return false;
  if (NON_FIELD_WORKLINES.has(c.rule.checkWorkline ?? '')) return false;
  const action = c.label.replace(/罢工考验|罢工家庭|罢工权|停止罢工|放弃罢工|取消罢工|暂缓罢工|罢工准备/g, '');
  return FIELD_ACTION_RE.test(action);
}
function restrainedChoice(c: EventChoiceDef) {
  if (c.demandTier === 'micro') return true;
  const text = c.label + ' ' + c.stanceHint;
  return /按兵不动|装作看不见|只发通稿|鸵鸟回避|暂不触碰|切割声明|拒绝|暂缓|软化措辞|口头答应|避重就轻|保存实力|暂退|退却|顺应|忍痛冻结|停止一切街头|收回|低调|只帮|单谈/.test(text);
}
export function politicalStance(e: CompiledEventDef, c: EventChoiceDef) {
  if (c.demandTier) return c.demandTier === 'political_small' || c.demandTier === 'political_big';
  if (fieldAction(c)) return false;
  const track = classifyEventTrack(e), line = c.rule.checkWorkline;
  return track === 'parliament' || !!c.rule.checkMetric ||
    ['interparty_diplomacy','legal_platform','political_exposure'].includes(line ?? '') ||
    (track === 'policy' && (e.id.startsWith('EV_P5_POLICY_') || /决议|表态|表决|路线|章程|纪律|通过|否决|反对|宣布/.test(c.label + c.stanceHint)));
}
const TIER_BASE: Record<EventDemandTier, { m: number; h: number; k: (scale: number) => number; hours: number; cost: number }> = {
  community_service: {m:16,h:38,k:()=>1,hours:20,cost:160},
  city_service: {m:60,h:150,k:()=>3,hours:36,cost:600},
  public_forum: { m: 36, h: 96, k: s => s >= 2 ? 3 : 2, hours: 30, cost: 380 },
  micro: { m: 3, h: 8, k: () => 0, hours: 12, cost: 25 },
  political_small: { m: 5, h: 12, k: () => 0, hours: 12, cost: 55 },
  political_big: { m: 8, h: 20, k: s => (s >= 2 ? 1 : 0), hours: 18, cost: 90 },
  technical: { m: 12, h: 24, k: s => (s >= 2 ? 2 : 1), hours: 24, cost: 160 },
  field_normal: { m: 18, h: 44, k: s => (s >= 1.5 ? 1 : 0), hours: 24, cost: 250 },
  field_intense: { m: 46, h: 118, k: () => 2, hours: 36, cost: 650 },
};
function inferDemandTier(e: CompiledEventDef, c: EventChoiceDef): EventDemandTier {
  if (c.demandTier) return c.demandTier;
  const line = c.rule.checkWorkline;
  const isRestrained = !fieldAction(c) && (restrainedChoice(c) || PASSIVE_COMPROMISE_RE.test(c.label));
  if (isRestrained) return 'micro';
  if (politicalStance(e, c)) {
    const bigStage = line === 'political_exposure' || line === 'legal_platform' || line === 'interparty_diplomacy' || (c.rule.threshold ?? 0) >= 48;
    return bigStage ? 'political_big' : 'political_small';
  }
  const isField = fieldAction(c) || ['rural_outreach','military_infiltration','peripheral_mutual_aid','hub_factory_cells','economic_agitation','city_supply_defense'].includes(line ?? '');
  if (isField) {
    const intense = fieldAction(c) || (c.rule.threshold ?? 0) >= 52;
    return intense ? 'field_intense' : 'field_normal';
  }
  const isTechnical = ['specialist_oversight','intel_audit_discipline','underground_network'].includes(line ?? '');
  if (isTechnical) return 'technical';
  return 'political_big';
}
export function inferDeclineSeverity(e: CompiledEventDef): EventDeclineSeverity {
  if (e.declineSeverity) return e.declineSeverity;
  const track = classifyEventTrack(e);
  if (track === 'crackdown') return 'severe';
  if (e.id.startsWith('EV_P5_BLOOD_') || e.id.startsWith('EV_P4U_') ||
    ['EV_P1_DUAL_POWER_COUNCIL', 'EV_P1_JULY_PROVOCATION', 'EV_P1_WILDCAT_LOOTING'].includes(e.id)) return 'severe';
  if (e.phase === 2 && /断供|破坏|囤粮|怠工|电网|粮荒|清场|反扑|叛变|挤兑/.test(e.title + e.summary)) return 'severe';
  if (track === 'parliament') {
    return /反罢工|私有化|戒严|紧急状态|军管|取缔|清算|涨税|削减/.test(e.title + e.summary) ? 'moderate' : 'mild';
  }
  return 'moderate';
}
export function declinePreviewFor(e: CompiledEventDef): { severity: EventDeclineSeverity; riskLabel: string; riskNote: string } {
  const severity = inferDeclineSeverity(e);
  const track = classifyEventTrack(e);
  if (track === 'crackdown') {
    const raid = /收网|搜捕|突袭|抓捕|内鬼|暗桩|泄密|钓鱼|潜伏|安全屋|斩首|暗杀|查抄|清场|反恐|通缉|线人/.test(e.title + e.summary);
    return {
      severity: 'severe',
      riskLabel: raid ? '高危 · 极易遭收网抓捕与骨干暴露' : '高危 · 阵地受损并牵连基层失联',
      riskNote: raid ? '零投入观望将放任搜捕推进，可能造成党员与外围被捕流失、在岗职业革命家暴露被迫潜伏或被捕。' : '放任封禁与压制将收缩公开阵地、抬高警务盯梢并导致部分联络失联。',
    };
  }
  if (severity === 'severe') {
    return {
      severity,
      riskLabel: e.phase === 2 ? '高危 · 危及城市保供与新政权稳固' : '高危 · 事态失控或错失关键节点',
      riskNote: e.phase === 2 ? '不介入将放任旧势力反扑或关键供应滑坡，削弱保供与群众信任。' : '坐视危局发酵会挫伤群众信任、助长无纪律骚动，危急期还将缩短戒严倒计时。',
    };
  }
  if (severity === 'moderate') {
    return {
      severity,
      riskLabel: track === 'policy' ? '中危 · 党内分歧搁置与纪律松动' : '中危 · 外围声势与群众信任受挫',
      riskNote: track === 'policy' ? '搁置内部路线或纪律议题会缓慢消耗党内团结与纯洁度，但不消耗本期兵力与经费。' : '保存本期兵力与经费，但让出议题主动权，外围覆盖与工农支持略有回落。',
    };
  }
  return {
    severity: 'mild',
    riskLabel: '轻危 · 战略保存实力',
    riskNote: '零兵力零经费观望，保存主力应对更紧迫急件；对手借机主导议场口径，改良幻想略有抬头。',
  };
}
function enrich(source:CompiledEventDef):CompiledEventDef {
  const pair = parallel[source.id];
  const period = source.phase === 2 ? STAGE_HOURS.act4 : source.minAct >= 3 ? STAGE_HOURS.act3a : source.minAct >= 2 ? STAGE_HOURS.act2 : STAGE_HOURS.act1;
  const e: CompiledEventDef = {
    ...source,
    cooldownHours: source.cooldownHours ?? period * source.cooldownTurns,
    durationHours: source.durationHours ?? period,
    declineSeverity: source.declineSeverity ?? inferDeclineSeverity(source),
    onTimeout: source.onTimeout ?? (source.phase === 2 ? {effects:{postWinRelaxation:2,specialistUsability:-1},narrative:'回单逾期，值守缺口无人补上。'} : {effects:{fatigue:1,peripheralCoverage:-1},narrative:'联络员未等到答复，约定到期撤销，外围声势略有回落。'}),
    choices: source.choices.map((orig) => {
      const c: EventChoiceDef = { ...orig };
      if (!c.demand) {
        const tier = inferDemandTier(source, c);
        const base = TIER_BASE[tier];
        c.demand = {
          scope:tier,
          members: base.m,
          helpers: base.h,
          professionalStaff: base.k(1),
          durationHours: base.hours,
          fixedCost: base.cost,
        };
      }
      c.exclusionGroups ??= pair ? (pair.includes(c.id) ? [source.id+':'+c.id] : pair.map(k=>source.id+':'+k)) : [source.id+':route'];
      c.sharedBenefitGroup ??= source.id;
      return c;
    }),
  };
  return e;
}
export const eventCatalog = new Map<string,CompiledEventDef>((compiled as unknown as CompiledEventDef[]).map(e => [e.id,enrich(e)]));
// 档号是协议键，不能用文案替换。只在视图边界转义，存档仍使用原始档号。
export function clientEventKey(id: string) {
  return id.replace(/~/g,'~~').replace(/AI/g,'~1');
}
export function canonicalEventKey(id: string) {
  return id.replace(/~~|~1/g, token => token === '~~' ? '~' : 'AI');
}
export function getEventChoiceDemand(eventId:string, choiceId:string) {
  eventId = canonicalEventKey(eventId);
  const c = eventCatalog.get(eventId)?.choices.find(x=>x.id===choiceId);
  if (!c) throw new RangeError('未登记的急件方案');
  return {choiceId,isPoliticalStance:politicalStance(eventCatalog.get(eventId)!,c),demand:eventDemand(c),exclusionGroups:[...(c.exclusionGroups??[])],requiresChoices:[...(c.requiresChoices??[])],incompatibleChoices:[...(c.incompatibleChoices??[])]};
}
export const EVENT_CHOICE_RULES = Object.fromEntries([...eventCatalog].map(([k,e]) => [k,Object.fromEntries(e.choices.map(c=>[c.id,getEventChoiceDemand(k,c.id)]))]));
export type EventCatalog = ReadonlyMap<string, CompiledEventDef>;
export interface DeploymentRequest { id: string; instance: EventInstance; choice: EventChoiceDef; demand: EventResourceDemand; priority: number }
export function eventDemand(choice: EventChoiceDef): EventResourceDemand {
  const demand = choice.demand ?? { professionalStaff: 0, members: 1, helpers: 1, durationHours: tuning.defaultDurationHours, fixedCost: tuning.defaultFixedCost };
  count(demand.professionalStaff); count(demand.members); count(demand.helpers); count(demand.fixedCost); hours(demand.durationHours);
  return { ...demand };
}
export function validateChoices(event: CompiledEventDef, ids: readonly string[]) {
  const chosen = new Set(ids), groups = new Set<string>();
  if (chosen.size !== ids.length || event.choices.length !== new Set(event.choices.map(c => c.id)).size) throw new Error('急件选项重复');
  return [...chosen].sort().map(id => {
    const c = event.choices.find(x => x.id === id);
    if (!c || c.requiresChoices?.some(k => !chosen.has(k)) || c.incompatibleChoices?.some(k => chosen.has(k))) throw new Error('急件方案与前置约定不符');
    // 未完成多选标注的旧表仍按原互斥语义处理。空数组显式允许并行。
    for (const group of c.exclusionGroups ?? (c.demand ? [] : ['legacy'])) {
      if (groups.has(group)) throw new Error('同一议案不能同时签署对立意见');
      groups.add(group);
    }
    return c;
  });
}
export function isUprisingNightEvent(e: CompiledEventDef) {
  return e.id.startsWith('EV_V13_UPR_') && e.phase === 1 && e.minAct === 3 && e.maxAct === 3;
}
export const isNightServiceEvent = isUprisingNightEvent;
export const nightDomains = {
  信息联络:'communication', 能源交通:'energy_transport', 支付行政:'payment_administration', 公共机构与兵营:'public_institutions',
} as const;
export function nightDomain(e:CompiledEventDef) {
  return isUprisingNightEvent(e) ? nightDomains[e.category.split('/')[1] as keyof typeof nightDomains] : undefined;
}
export function stageAllowsEvent(s: V4State, e: CompiledEventDef) {
  if (s.clock.stage === 'act3b') return isNightServiceEvent(e);
  return !e.id.startsWith('EV_V13_UPR_');
}
export function applicable(s: V4State, e: CompiledEventDef) {
  return stageAllowsEvent(s,e) && currentClaimsHold(s,e.id) && e.phase === s.phase && e.minAct <= s.act && e.maxAct >= s.act && (!e.countryFilter || e.countryFilter.includes(s.countryId)) &&
    (e.requireFlags ?? []).every(k => { const key = k.replace(/^!/, ''); const set = Object.hasOwn(s.storyFlags ?? {},key) && Boolean(s.storyFlags?.[key]); return k.startsWith('!') ? !set : set; });
}
// 起义短班可能早于原急件期限结束。换幕后撤回不再适用的来件，不重复施加逾期惩罚。
export function archiveSuperseded(s: V4State, terminal = false) {
  s.eventInstances = s.eventInstances.filter(x => {
    const event = eventCatalog.get(x.eventId);
    if (!event) throw new Error('急件档号未登记');
    if (!terminal && applicable(s,event)) return true;
    s.resolvedInstanceIds.push(x.id);
    return false;
  });
  s.activeEventIds = [...new Set(s.eventInstances.map(x => x.eventId))];
}
function response(o: V4TurnOrders, x: EventInstance) {
  const legacy = o.eventChoices?.[x.eventId] ?? o.eventChoices?.[clientEventKey(x.eventId)];
  return o.eventResponses?.[x.id] ?? o.eventResponses?.[clientEventKey(x.id)] ?? (legacy ? { choiceIds: [legacy], priority: 0 } : undefined);
}
export function deploymentRequests(s: V4State, o: V4TurnOrders, catalog: EventCatalog = eventCatalog): DeploymentRequest[] {
  const items: DeploymentRequest[] = [], seen = new Set(s.resolvedInstanceIds);
  for (const x of s.eventInstances) {
    const event = catalog.get(x.eventId);
    if (!event || seen.has(x.id) || x.expiresAtHour <= x.openedAtHour) throw new Error('急件档号或时限有误');
    seen.add(x.id);
    if (s.clock.elapsedHours < x.openedAtHour || x.expiresAtHour <= s.clock.elapsedHours || !applicable(s,event)) continue;
    const r = response(o,x);
    for (const c of validateChoices(event,r?.choiceIds ?? [])) items.push({ id: `event:${x.id}:${c.id}`, instance: x, choice: c, demand: eventDemand(c), priority: count(r?.priority ?? 0) });
  }
  return items.sort((a,b) => b.priority - a.priority || a.instance.expiresAtHour - b.instance.expiresAtHour || (a.id < b.id ? -1 : 1));
}
// 规模弹性、重复布点的场地印务费、跨区交通与法律医疗预备（工资单位）。
const schedules:Record<EventDemandTier,[number,number,number]>={
  micro:[0,0,0], political_small:[0,0,0], political_big:[.22,.9,.45],
  technical:[.22,.75,.3], community_service:[.22,.8,.32], field_normal:[.24,.95,.42],
  public_forum:[.25,1.7,.85],field_intense:[.26,2.35,1.3],city_service:[.29,1.6,.9],
};
import {rotationBase} from './organizationGrowth';
export function periodDemand(s: V4State, demand: EventResourceDemand, dt: number): EventResourceDemand {
  const W = Math.max(100, count(Math.round(s.nationalScale.medianMonthlyIncome)));
  // 六小时只调一班，保留器材起付额；未标层级的旧报价同样结算。
  if (s.clock.stage === 'act3b' && dt === STAGE_HOURS.act3b) {
    return {...demand, members:Math.ceil(demand.members*.22), helpers:Math.ceil(demand.helpers*.16),
      professionalStaff:Math.min(1,demand.professionalStaff), fixedCost:Math.ceil(W*demand.fixedCost/100*.08),
      durationHours:Math.min(dt,demand.durationHours)};
  }
  const [elasticity,venue,reserve]=schedules[demand.scope??'micro'];
  const radius=(s.nationalScale.adultPopulation/cfg.organization.referenceAdults)**.32;
  const softCap=(n:number,knee:number)=>n<=knee?n:Math.round(knee+knee*Math.log1p((n-knee)/knee));
  const service = s.phase === 2 ? s.organization.serviceRegister??rotationBase(s) : undefined;
  const membersCount = service
    ? Math.min(s.resources.members, service.members + s.resources.cadres)
    : softCap(s.resources.members, Math.round(6200 * radius));
  const helperCount = service
    ? Math.min(s.organization.helpers, service.helpers)
    : softCap(s.organization.helpers, Math.round(48000 * radius));
  const reach=Math.max(1,membersCount*14);
  const excess=Math.max(0,helperCount-reach);
  const connected=helperCount-excess+.25*reach*Math.log1p(4*excess/reach);
  const network=.55*membersCount/420+.45*connected/2600;
  const geography=(s.nationalScale.adultPopulation/36e6)**.13;
  const stage=s.phase===2?1.26:s.act===3?1.18:s.act===2?1.1:1;
  // 三日窗口改办现场分班，重案仍需连续值守。器材和人手按同一批次缩放。
  const shift=dt<=72?(demand.scope==='field_intense'||demand.scope==='city_service'?.23:.085):
    elasticity&&s.act===2?.32+.68*Math.min(1,network/16):1;
  const scale=elasticity?Math.max(.6,geography*stage*network**elasticity):1;
  const members=Math.round(demand.members*scale),helpers=Math.round(demand.helpers*scale);
  const fixedCost=Math.round(W*(demand.fixedCost/100*(.45+.55*scale)+(venue+reserve)*Math.sqrt(scale)));
  // A signed response during handover needs one full shift, even for a longer Act 3A order.
  const durationHours = (s.clock.stage === 'act3a' || s.clock.stage === 'act3b') && dt === STAGE_HOURS.act3b
    ? Math.min(dt, demand.durationHours) : demand.durationHours;
  const professionalStaff=elasticity?Math.max(demand.professionalStaff,Math.round(Math.max(1,demand.professionalStaff)*scale**.72)):demand.professionalStaff;
  return { professionalStaff:Math.ceil(professionalStaff*shift), members:Math.ceil(members*shift), helpers:Math.ceil(helpers*shift), fixedCost:Math.ceil(fixedCost*shift), durationHours };
}
export function fulfillment(d: EventResourceDemand, r: WorkforceReservation | undefined, funding: number) {
  if (!r) return 0;
  const fraction = (assigned: number, wanted: number) => wanted ? cap(assigned / wanted) : 1;
  return Math.min(fraction(r.members,d.members),fraction(r.helpers,d.helpers),fraction(r.professionalStaff,d.professionalStaff),fraction(r.hours,d.durationHours),cap(funding));
}
export function deploymentPreparation(s: SimulationState, rule: EventOutcomeRule, work: LineEffort | undefined, metric: (key: string) => number) {
  const oldLine = rule.checkWorkline;
  const line = s.phase !== 2 ? oldLine : oldLine === 'legal_platform' ? 'political_exposure'
    : oldLine === 'military_infiltration' ? 'underground_network' : oldLine;
  if (line) return cap(s.p1.preparedness[line] + 32 * (work?.[line] ?? 0),100);
  return rule.checkMetric ? metric(rule.checkMetric) : 100;
}
export function gradeExecution(n: number): ResolutionGrade {
  return n >= tuning.full ? 'full_success' : n >= tuning.partial ? 'partial_success' : n >= tuning.failed ? 'failed' : 'backfire';
}
const losses: ReadonlySet<string> = new Set([
  'fatigue','policeStingMeter','enemyPanicUnity','coupClock','legalBaggage','cadreCorruption','cooptedPoints',
  'leakBetrayalRisk','undisciplinedRiotRisk','oldRemnantCounterattack','specialistSabotageRisk','postWinRelaxation',
  'systemIllusion','surveillanceHeat','botNoise','censorshipWall','officerLoyalty','inflationRate','capitalFlight',
  'fiscalDeficit','debtStress','rhetoricHypocrisy','exposureHeat','provocateurDepth','breathingRoomUsed',
  'ideology_anarchist_workers','ideology_nationalist_all','ideology_petty_workers','ideology_feudal_rural','lostContactCount',
]);
export function resolveDeclineOutcome(s: V4State, e: CompiledEventDef): { effects: Record<string, number>; narrative: string; flags?: Record<string, boolean | number | string>; severeCrackdownRaid?: boolean } {
  if (e.onDecline) return { ...e.onDecline };
  const track = classifyEventTrack(e);
  const severity = inferDeclineSeverity(e);
  if (track === 'crackdown') {
    const raid = /收网|搜捕|突袭|抓捕|内鬼|暗桩|泄密|钓鱼|潜伏|安全屋|斩首|暗杀|查抄|清场|反恐|通缉|线人/.test(e.title + e.summary) ||
      s.p1.policeStingMeter >= 35 || s.p1.undergroundResilience < 40;
    const actK = s.act === 1 ? 1 : s.act === 2 ? 1.35 : 1.7;
    if (raid) {
      const resShield = 1 - 0.005 * s.p1.undergroundResilience;
      const lostMembers = Math.max(3, Math.min(24, Math.round(s.resources.members * 0.018 * actK * resShield)));
      const lostHelpers = Math.max(15, Math.min(120, Math.round(s.organization.helpers * 0.022 * actK * resShield)));
      return {
        severeCrackdownRaid: true,
        effects: {
          members: -lostMembers,
          helpers: -lostHelpers,
          exposureHeat: s.act >= 2 ? 18 : 14,
          policeStingMeter: 10,
          legalPresence: -8,
          lostContactCount: 1,
        },
        narrative: `中枢选择暂不介入，敌方趁隙推进收网，${lostMembers} 名党员与 ${lostHelpers} 名外围帮手失联或被捕，在岗核心骨干暴露风险陡增。`,
      };
    }
    const lostMembers = Math.max(2, Math.min(12, Math.round(s.resources.members * 0.008 * actK)));
    const lostHelpers = Math.max(10, Math.min(60, Math.round(s.organization.helpers * 0.012 * actK)));
    return {
      effects: {
        members: -lostMembers,
        helpers: -lostHelpers,
        legalPresence: -10,
        ...(s.cyber ? { censorshipWall: 8 } : {}),
        policeStingMeter: 5,
        exposureHeat: 8,
      },
      narrative: `中枢选择暂不介入，对手借机封锁阵地并追查名单，${lostMembers} 名党员与 ${lostHelpers} 名外围帮手脱队，警务盯梢上升。`,
    };
  }
  if (severity === 'severe') {
    if (s.phase === 2) {
      return {
        effects: { cityMaintenance: -5, oldRemnantCounterattack: 5, specialistUsability: -4, postWinRelaxation: 3 },
        narrative: '中枢选择暂不介入，旧势力与怠工链条趁隙扩大缺口，城市保供与专家配合度同步承压。',
      };
    }
    const lostHelpers = Math.max(10, Math.min(80, Math.round(s.organization.helpers * 0.012)));
    return {
      effects: {
        support_workers: -4,
        peripheralCoverage: -4,
        undisciplinedRiotRisk: 6,
        ...(s.act >= 3 ? { coupClock: 5 } : {}),
        helpers: -lostHelpers,
        fatigue: 2,
      },
      narrative: '中枢选择暂不介入，危局任由自发发酵，部分外围群众失望离去，街头失控与反扑风险抬升。',
    };
  }
  if (severity === 'moderate') {
    if (track === 'policy') {
      return s.phase === 2
        ? { effects: { postWinRelaxation: 3, cadreCorruption: 2 }, narrative: '中枢暂时搁置该项内部议题，基层松懈与特权苗头略有滋长，但保住了本期机动人手。' }
        : { effects: { partyUnity: -2, partyPurity: -1 }, narrative: '中枢暂时搁置党内路线与纪律议题，分歧留待后续化解，本期未消耗额外人手与经费。' };
    }
    if (track === 'parliament') {
      return {
        effects: { systemIllusion: 4, legalPresence: -3, support_workers: -2 },
        narrative: '中枢选择暂不介入议会交锋，保存了机动力量；旧派与中派顺势主导议案口径，改良幻想有所抬头。',
      };
    }
    return {
      effects: { peripheralCoverage: -2, support_workers: -2, systemIllusion: 2, fatigue: 1 },
      narrative: '中枢选择暂不介入，保存了本期人手与经费；基层未能看到我方身影，外围声势略有回落。',
    };
  }
  return {
    effects: { systemIllusion: 2, peripheralCoverage: -1 },
    narrative: '中枢选择暂不介入，保存了本期机动兵力与经费；对手借机主导议场口径，改良幻想略有抬头。',
  };
}
export function resolveDeploymentBatch(s: V4State, o: V4TurnOrders, work: LineEffort, metric: (key: string) => number, catalog: EventCatalog = eventCatalog): DeploymentBatch {
  const plan = s.workforcePlan, bill = s.lastBudget, now = s.clock.elapsedHours;
  if (!plan || !bill || plan.startsAtHour !== now || bill.startsAtHour !== now || bill.endsAtHour !== now + plan.hours) throw new Error('未找到本期人手与付款记录');
  const requests = deploymentRequests(s,o,catalog);
  const batch: DeploymentBatch = { results: [], effects: {}, flags: {}, tags: [], closedIds: [] };
  const benefits = new Map<string,number>();
  function merge(effects: Record<string,number>, flags?: DeploymentBatch['flags'], group?: string, gain = 1): Record<string, number> {
    const applied: Record<string, number> = {};
    for (const [key,delta] of Object.entries(effects)) {
      if (!Number.isFinite(delta) || Object.hasOwn(Object.prototype,key)) throw new Error('急件账目有误');
      const positive = losses.has(key) ? delta < 0 : delta > 0;
      let net = positive ? delta * gain : delta;
      if (group && positive) {
        const k = JSON.stringify([group,key]), previous = benefits.get(k) ?? 0;
        if (Math.abs(previous) >= Math.abs(net)) continue;
        benefits.set(k,net); net -= previous;
      }
      batch.effects[key] = (batch.effects[key] ?? 0) + net;
      applied[key] = (applied[key] ?? 0) + net;
    }
    for (const [k,v] of Object.entries(flags ?? {})) {
      if (Object.hasOwn(Object.prototype,k) || (Object.hasOwn(batch.flags,k) && batch.flags[k] !== v)) throw new Error('同批急件记载相互矛盾');
      batch.flags[k] = v;
    }
    return applied;
  }
  for (const x of [...s.eventInstances].sort((a,b) => a.id < b.id ? -1 : 1)) {
    if (x.openedAtHour > now) continue;
    const e = catalog.get(x.eventId)!;
    const selected = requests.filter(r => r.instance.id === x.id);
    if (!selected.length) {
      const resp = response(o, x);
      const isDeclined = Boolean(resp?.declined) || (resp !== undefined && resp.choiceIds.length === 0 && x.expiresAtHour > bill.endsAtHour);
      const grade = !applicable(s,e) ? 'superseded'
        : resp?.declined ? 'declined'
        : x.expiresAtHour <= now ? 'expired'
        : isDeclined ? 'declined'
        : x.expiresAtHour <= bill.endsAtHour ? 'expired' : null;
      if (!grade) continue;
      if (grade === 'declined') {
        const outcome = resolveDeclineOutcome(s, e);
        const applied = merge(outcome.effects, outcome.flags);
        if (outcome.severeCrackdownRaid) batch.effects.__severeCrackdownRaid = (batch.effects.__severeCrackdownRaid ?? 0) + 1;
        batch.results.push({ instanceId: x.id, choiceId: null, grade, fulfillment: 0, execution: 0, ...(applied.funds ? { rawFundsDelta: applied.funds } : {}), narrative: outcome.narrative } as typeof batch.results[number]);
      } else {
        const rule = grade === 'expired' ? e.onTimeout : undefined;
        const applied = rule ? merge(rule.effects,rule.flags) : grade !== 'superseded' ? merge({ fatigue: 1, partyUnity: -1 }) : {};
        batch.results.push({ instanceId: x.id, choiceId: null, grade, fulfillment: 0, execution: 0, ...(applied.funds ? { rawFundsDelta: applied.funds } : {}), narrative: rule?.narrative ?? (grade === 'superseded' ? '局势已变，来件撤回。' : '未能作出答复，联络员撤回了承诺。') } as typeof batch.results[number]);
      }
    }
    for (const req of selected) {
      const c = req.choice, rule = c.rule, r = plan.reservations.find(a => a.id === req.id);
      const supplied = fulfillment(periodDemand(s,req.demand,plan.hours),r,bill.paidRatio[req.id] ?? 0);
      const prep = deploymentPreparation(s,rule,work,metric);
      const execution = deploymentExecution((rule.threshold ?? 0) - prep, supplied);
      const grade = gradeExecution(execution);
      const ok = grade === 'full_success' || grade === 'partial_success';
      const applied = merge(ok ? rule.successEffects : rule.failureEffects, ok ? rule.setFlagsOnSuccess : rule.setFlagsOnFail,
        c.sharedBenefitGroup, grade === 'partial_success' ? execution : 1);
      const tag = ok ? rule.plantTagOnSuccess : rule.plantTagOnFail;
      if (tag && !batch.tags.includes(tag)) batch.tags.push(tag);
      batch.results.push({ instanceId: x.id, choiceId: c.id, grade, fulfillment: supplied, execution,
        ...(applied.funds ? { rawFundsDelta: applied.funds } : {}),
        narrative: grade === 'partial_success' ? '【部分落实】' + rule.successNarrative : ok ? rule.successNarrative : rule.failureNarrative } as typeof batch.results[number]);
    }
    batch.closedIds.push(x.id);
  }
  return batch;
}
// 只改副本。效果登记器由接入层提供，发生冲突或写入失败时原档完整保留。
export function commitDeploymentBatch(s: V4State, batch: DeploymentBatch, apply: (draft: V4State, effects: DeploymentBatch['effects'], tags: DeploymentBatch['tags']) => void): V4State {
  const ids = new Set(batch.closedIds);
  if (ids.size !== batch.closedIds.length || batch.closedIds.some(id => s.resolvedInstanceIds.includes(id) || !s.eventInstances.some(x => x.id === id))) throw new Error('急件已经归档');
  const draft = structuredClone(s);
  apply(draft,{ ...batch.effects },[...batch.tags]);
  draft.storyFlags = { ...draft.storyFlags, ...batch.flags };
  draft.eventInstances = draft.eventInstances.filter(x => !ids.has(x.id)); draft.resolvedInstanceIds.push(...ids);
  draft.activeEventIds = [...new Set(draft.eventInstances.map(x => x.eventId))];
  return draft;
}
