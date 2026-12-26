import countries from '../../data/countries/countries.json';
import balance from '../../data/balance/v4_balance.json';
import type {
  ChronicleEntry, ClimaxOrder, CountryArchetypeId, CountryTemplate,
  PopGroupState, SimulationStage, SimulationState, StancePlan, StruggleStance, TurnOrders, V4State, V4TurnOrders, WorklineId,
} from '../../data/schema/data_contract';
import { aggregate, groupIds, ideologies, normalize } from './classMatrix';
import {currentClaimsHold} from './worldPremises';
import { drawEvents, eventAllowed, eventById, rememberEventMilestones } from './contradictionEngines';
import { resolveEvents } from './eventResolver';
import { advanceEnemy, diplomacy, factions, enemyState } from './enemyAI';
import { advanceEconomy, clamp, initializeMacro } from './politicalEconomy';
import {advanceDemographics,ensureDemographics,assertCensus} from './demographics';
import {livingFeedback} from './classMatrix';
import { advanceRegions, createRegions, openSupply, REGION_ROLE_LABELS } from './regionalNodes';
import { advanceCadres, backfillLegacyCadreLeans, createRoster, getWorklineTeamIds, syncCadres } from './cadreRoster';
import { advanceInternational, createInternational } from './internationalSystem';
import { EDITORIAL_META, publishTurnEditorial } from './propagandaDesk';
import { advanceCyber, createCyber, CYBER_OP_META } from './cyberSurveillance';
import { createLifelines, LIFELINE_META, lifelineIds, projectLifelines, lifelineMeta } from './modernSupplyChain';
import { dispatchText, PHASE2_WORKLINE_IDS } from './metadata';
import { advanceParty, derive, lines } from './partySystem';
import { consolidate, currentAct, debrief, determineEnding, evaluateEnding, uprisingChecks } from './phaseAndEndings';
import { publishReports, turnSummary } from './translator';
import { advanceClock, count, createClock, MONTH, QUARTER, STAGE_HOURS, stepHours } from './simulationClock';
import { advanceOrganization, nationalOrgReadiness, syncOrganization } from './organizationGrowth';
import { availableWorkforce, fieldLines, inheritStandingOrders } from './workforcePlanner';
import { createFinance, fundedActivity, normalizeFundingOrders, preparePeriod, resolveStepHours, settleBudget, initializeConsolidationRegisters } from './operatingBudget';
import { advanceFactions, createParliament } from './factionDynamics';
import { advanceStrategicNetwork, createStrategicNetwork } from './strategicNetwork';
import { advanceClimax, beginClimax, domains, domainScore, stageIndicators } from './climaxStateMachine';
import { assertAllInvariants, createCheckedV4State } from './invariants';
import { createRandomStreams } from './prng';
import { archiveSuperseded, eventCatalog } from './eventDeployment';

export { buildClientView } from './translator';

const templates = countries as CountryTemplate[];
export function listCountries(): CountryTemplate[] { return structuredClone(templates); }
function record<K extends string, V>(ids: readonly K[], value: (key: K) => V): Record<K, V> {
  return Object.fromEntries(ids.map(k => [k, value(k)])) as Record<K, V>;
}

function recordChronicle(s: SimulationState, tag: ChronicleEntry['tag'], text: string, causeIds?: string[]) {
  const list = s.chronicle ??= [];
  const clean = dispatchText(text);
  if (list.some(item => item.turn === s.turn && item.tag === tag && item.text === clean)) return;
  list.push({ turn: s.turn, act: s.act, tag, text: clean, occurredAtHour: s.clock?.elapsedHours, ...(causeIds ? { causeIds } : {}) });
  if (list.length > 64) list.splice(0, list.length - 64);
}

function addCausal(s: V4State, category: string, summary: string, causeIds: string[] = [], consequenceIds: string[] = []) {
  const list = s.causalRecords ??= [];
  let seq = list.length;
  let id = `c-${s.turn}-${s.clock.elapsedHours}-${seq}`;
  while (list.some(r => r.id === id)) {
    seq++;
    id = `c-${s.turn}-${s.clock.elapsedHours}-${seq}`;
  }
  const linkedCauses = [...causeIds];
  if (!linkedCauses.length && list.length) {
    const prev = [...list].reverse().find(r => r.category === category || r.occurredAtHour === s.clock.elapsedHours);
    if (prev) {
      linkedCauses.push(prev.id);
      if (!prev.consequenceIds.includes(id)) prev.consequenceIds.push(id);
    }
  }
  list.push({ id, occurredAtHour: s.clock.elapsedHours, category, causeIds: linkedCauses, consequenceIds, summary: dispatchText(summary) });
  if (list.length > 160) list.splice(0, list.length - 160);
  s.causalHistory = list;
  return id;
}

function upgradeLegacyFields(s: SimulationState) {
  initializeMacro(s);
  s.international ??= createInternational(s);
  s.storyFlags ??= {};
  s.editorialHistory ??= [];
  if (!s.regions) {
    s.regions = createRegions(s);
    if (s.turn > 1) for (const r of s.regions) {
      const prep = s.p1.preparedness;
      const base = r.role === 'rural_granary' ? prep.rural_outreach : r.role === 'garrison_rail' ? prep.military_infiltration :
        r.role === 'suburban_gig' ? prep.peripheral_mutual_aid : prep.hub_factory_cells;
      r.workerOrg = clamp(r.workerOrg + .58 * base);
      r.regimeControl = clamp(r.regimeControl - .35 * base - (s.phase === 2 ? 25 : 0));
      if (r.workerOrg >= 50 && r.regimeControl < 40) r.hubStatus = 'committee_controlled';
      else if (r.workerOrg >= 35) r.hubStatus = r.unrest >= 49 ? 'strike_paralyzed' : 'contested';
    }
    if (s.phase === 2) openSupply(s);
  }
  if (!s.cadreRoster) {
    s.cadreRoster = createRoster(s.resources.cadres);
    s.resources.members += Math.max(0, s.resources.cadres - s.cadreRoster.length);
    syncCadres(s);
  }
  s.cyber ??= createCyber(s);
  s.lifelines ??= createLifelines(s);
  s.chronicle ??= [];
  s.randomStreams ??= createRandomStreams(s.rngState);
}

// 无损迁移旧版存档到 v4，保留真实历史、人手与余额，不重复发放启动资金。
function migrateLegacyToV4(s: SimulationState): V4State {
  if (s.schemaVersion === 4) return s as V4State;
  upgradeLegacyFields(s);
  const country = templates.find(t => t.id === s.countryId);
  if (!country) throw new Error('未知国家档案');
  const stage: SimulationStage = s.phase === 2 ? 'act4' : s.act === 3 ? 'act3a' : s.act === 2 ? 'act2' : 'act1';
  const elapsedHours = Math.max(0, (s.turn - 1) * QUARTER);
  const clock = createClock(stage, elapsedHours);
  clock.decisionIndex = s.history.length;
  clock.lastStepHours = s.history.length ? QUARTER : 0;
  clock.stageEnteredAtHour = s.phase === 2 && s.p2.takeoverTurn ? Math.min(elapsedHours, Math.max(0, (s.p2.takeoverTurn - 1) * QUARTER)) : 0;

  const roster = s.cadreRoster!;
  const centralActive = roster.filter(c => c.status === 'active').length;
  const centralUnavailable = roster.filter(c => c.status === 'arrested' || (c.status === 'hiding' && !c.onReserve)).length;
  const localActive = Math.max(0, s.resources.cadres - centralActive);
  const totalFormal = Math.max(s.resources.members, centralActive + centralUnavailable + localActive);
  const pool = totalFormal - centralActive - centralUnavailable - localActive;
  const branchLeaders = Math.min(pool, Math.floor(pool * 0.08));
  const veterans = pool - branchLeaders;
  const organization = {
    centralActive,
    centralUnavailable,
    local: { active: localActive, unavailable: 0 },
    branchLeaders,
    veterans,
    newcomers: [],
    helpers: count(s.resources.helpers),
    training: [],
    remainder: { outreach: 0, exit: 0, join: 0, review: 0 },
    lastUpdatedHour: elapsedHours,
    regionalCoverage: clamp(s.p1.peripheralCoverage / 100, 0, 1),
  };

  const scale = { ...country.nationalScale };
  const finance = createFinance(elapsedHours);
  const parliament = createParliament(s, organization, scale, elapsedHours);
  const strategicNetwork = createStrategicNetwork(s, scale, elapsedHours);
  for (const tag of s.delayedTags) {
    tag.dueAtHour ??= elapsedHours + Math.max(1, tag.turnsRemaining) * STAGE_HOURS[stage];
  }
  if (s.phase === 2) {
    s.p2.targetHours ??= s.p2.consolidationTargetTurns * MONTH;
    s.p2.consolidationHours ??= s.p2.consolidationTurnsSurvived * MONTH;
  }
  const eventInstances = s.activeEventIds.map(eventId => {
    const event = eventCatalog.get(eventId);
    if (!event) throw new Error('急件档号未登记');
    return { id: `migrated:${eventId}@${elapsedHours}`, eventId, openedAtHour: elapsedHours, expiresAtHour: elapsedHours + (event.durationHours ?? STAGE_HOURS[stage]) };
  });

  const v4: V4State = {
    ...s, enemyOps:enemyState(s),
    schemaVersion: 4,
    clock,
    nationalScale: scale,
    organization,
    cadreRoster: roster,
    finance,
    parliament,
    strategicNetwork,
    eventInstances,
    resolvedInstanceIds: [],
    causalRecords: [],
    causalHistory: [],
  };
  syncOrganization(v4);
  ensureDemographics(v4);
  initializePhase2(v4);
  assertAllInvariants(v4);
  return v4;
}

export function createInitialState(countryId: CountryArchetypeId, seed = 1972): V4State {
  const c = templates.find(t => t.id === countryId);
  if (!c || !Number.isSafeInteger(seed)) throw new RangeError('国家或种子无效');
  const popGroups = record<keyof CountryTemplate['initialPop'], PopGroupState>(groupIds, id => ({ id, ...structuredClone(c.initialPop[id]) }));
  const sum = groupIds.reduce((n, id) => n + popGroups[id].popShare, 0);
  let used = 0;
  for (const id of groupIds) {
    const g = popGroups[id];
    g.popShare = id === groupIds.at(-1) ? 1 - used : g.popShare / sum;
    used += g.popShare;
    normalize(g.ideology);
  }
  const m = c.initialMacro;
  const base: SimulationState = {
    seed: seed >>> 0, rngState: seed >>> 0, randomStreams: createRandomStreams(seed >>> 0),
    turn: 1, act: 1, phase: 1, countryId, countryName: c.codeName,
    archetypeLabel: c.archetypeLabel, params: { ...c.params }, industryShares: { ...c.industryShares },
    popGroups, resources: { ...c.initialResources }, cooptedPoints: 0, lostContactCount: 0,
    p1: { ...m, profitRate: (1 - m.wageShare) / m.capitalOutputRatio, systemIllusion: 52 + c.params.laborAristocracyPool * 0.23,
      regimeTactic: 'wait_and_trap', coupClock: 0, partyPurity: 76, partyUnity: 72, partyRuleMode: 'formal_centralism',
      peripheralCoverage: 18, legalPresence: 12, undergroundResilience: 23, legalBaggage: 4, intelAccuracy: 54,
      rhetoricHypocrisy: 0, policeStingMeter: 8, effectiveOrgPower: 0, undisciplinedRiotRisk: 0, leakBetrayalRisk: 0,
      parliamentaryArenaHeat: 12,
      factionStrength: { hard_right_oligarchs: m.officerLoyalty * 0.7, establishment_liberals: 75 - m.bourgeoisChaos / 2,
        centrist_reformists: 52 + c.params.laborAristocracyPool * 0.3, petty_left_democrats: 34,
        street_anarchists: m.spontaneity * 0.7, church_clan_network: clamp(aggregate(popGroups).ideology.feudal_religious * 2) },
      factionRelations: record(factions, () => 'independent' as const),
      preparedness: record(lines, id => id === 'specialist_oversight' || id === 'city_supply_defense' ? 0
        : ['political_exposure','underground_network','peripheral_mutual_aid','hub_factory_cells','intel_audit_discipline'].includes(id) ? 18 : 14) },
    p2: { unlocked: false, takeoverTurn: null, consolidationTurnsSurvived: 0, consolidationTargetTurns: balance.climax.consolidationMonths,
      consolidationHours: 0, targetHours: balance.climax.consolidationMonths * MONTH,
      specialistUsability: 0, specialistSabotageRisk: 0, cityMaintenance: 0, oldRemnantCounterattack: 0,
      cadreCorruption: 0, postWinRelaxation: 0, newLaborDiscipline: 0, breathingRoomUsed: 0 },
    lastStance: 'clandestine_buildup', lastFundraising: 'mass_dues', delayedTags: [], activeEventIds: [],
    triggeredEventHistory: {}, recentResolvedLogs: [], reportHistory: [], delayedReportQueue: [], history: [], ending: null,
  };
  base.resources.cadres = Math.max(4, Math.min(6, base.resources.cadres));
  upgradeLegacyFields(base);
  derive(base);
  base.act = currentAct(base);
  const state = createCheckedV4State(base, c);
  projectLifelines(state);
  state.initialIndicators = stageIndicators(state);
  ensureDemographics(state);
  drawEvents(state);
  publishReports(state, [], c.briefing);
  assertAllInvariants(state);
  return state;
}

function defaultClimaxOrders(state: V4State): ClimaxOrder[] {
  if (!state.climax || state.clock.stage !== 'act3b') return [];
  const weakest = [...domains].sort((a, b) => domainScore(state.climax!.domains[a]) - domainScore(state.climax!.domains[b])).slice(0, 2);
  return weakest.map(domain => {
    const d = state.climax!.domains[domain];
    const focus: ClimaxOrder['focus'] = d.continuity <= d.legitimacy && d.continuity <= d.confidence ? 'continuity'
      : d.legitimacy <= d.confidence ? 'handover' : 'confidence';
    return { domain, focus };
  });
}

import { distributeLines, bridgePhase2StandingOrders, phase2GovernanceEffort } from './stanceSystem';
export function createDefaultOrders(state: SimulationState,autoDistribute=false): TurnOrders {
  const v4 = state.schemaVersion === 4 ? (state as V4State) : migrateLegacyToV4(state);
  let standing = v4.standingOrders ? inheritStandingOrders(v4) : null;
  const hasAnyAlloc = standing && lines.some(k => {
    const a = standing!.allocations[k];
    return a.members > 0 || a.helpers > 0 || a.cadreAssigned || (a.localStaff ?? 0) > 0;
  });
  if (standing && v4.phase === 2) standing = bridgePhase2StandingOrders(standing);
  if (autoDistribute || !standing || !hasAnyAlloc) {
    const avail = availableWorkforce(v4);
    const priority: WorklineId[] = v4.phase === 1
      ? ['political_exposure', 'underground_network', 'peripheral_mutual_aid', 'hub_factory_cells', 'intel_audit_discipline','economic_agitation','rural_outreach','legal_platform','military_infiltration','interparty_diplomacy']
      : [...PHASE2_WORKLINE_IDS];
    const activeCentral = v4.cadreRoster.filter(c => c.status === 'active').length;
    // 地方专职骨干 >= 3 人时保留 1 人机动应对急件，避免首期批件即刻超编。
    const usableLocal = v4.organization.local.active >= 3 ? v4.organization.local.active - 1 : v4.organization.local.active;
    // 开局草案保留急件机动池。一键排满时仍由急件优先锁人。
    const ratio=!autoDistribute&&v4.turn===1?.58:.9;
    const allocations=distributeLines(priority,Math.floor(avail.members*ratio),Math.floor(avail.helpers*ratio),usableLocal,activeCentral);
    standing = inheritStandingOrders(v4, { allocations, reserveMembers: 0, reserveHelpers: 0 });
  }
  const eventResponses: Record<string, { choiceIds: string[]; priority: number; declined?: boolean }> = {};
  return {
    allocations: structuredClone(standing.allocations),
    worklineFocusRegions:structuredClone(standing.worklineFocusRegions),
    diplomacyTargetFaction: standing.diplomacyTargetFaction ?? null,
    cadreAssignments: structuredClone(standing.cadreAssignments),
    cadreTeamAssignments: structuredClone(standing.cadreTeamAssignments ?? {}),
    reserveMembers: standing.reserveMembers,
    reserveHelpers: standing.reserveHelpers,
    riskyFundraising: null,
    stance: v4.lastStance === 'armed_uprising' ? 'clandestine_buildup' : v4.lastStance,
    emergencyFunding: [],
    partyRuleMode: v4.p1.partyRuleMode,
    purgeAction: 'none',
    factionRelations: { ...v4.p1.factionRelations },
    eventChoices: {},
    eventResponses,
    campaignOrders: [],
    transitionRequest: 'none',
    climaxOrders: defaultClimaxOrders(v4),
    reliefRecipients: 0,
  };
}

function snapshot(s: V4State, titles: string[]) {
  const { economicCrisis, profitRate, spontaneity, consciousness, fatigue, partyPurity, partyUnity, effectiveOrgPower,
    undisciplinedRiotRisk, leakBetrayalRisk, enemyPanicUnity, internationalProletariatSupport } = s.p1;
  s.history.push({
    turn: s.turn, act: s.act, phase: s.phase, elapsedHours: s.clock.elapsedHours, stage: s.clock.stage,
    members: s.resources.members, helpers: s.organization.helpers, cash: s.resources.funds,
    indicators:stageIndicators(s),centralActive:s.organization.centralActive,
    economicCrisis, profitRate, spontaneity, consciousness, fatigue,
    partyPurity, partyUnity, effectiveOrgPower, undisciplinedRiotRisk, leakBetrayalRisk, enemyPanicUnity, internationalProletariatSupport,
    cityMaintenance: s.p2.cityMaintenance, socialistAvg: aggregate(s.popGroups).ideology.socialist,
    keyEventTitles: [...s.recentResolvedLogs.map(log => log.title), ...titles],
  });
}

function summarizePrimaryStance(plan: StancePlan, fallback: StruggleStance): StruggleStance {
  if (plan.generalPoliticalStrike) return 'general_political_strike';
  if (plan.sectorAction) return 'sector_strikes';
  if (plan.legalPublicActivity) return 'legal_public_agitation';
  if (plan.strategicRetreat) return 'strategic_retreat';
  if (plan.clandestineBuildup) return 'clandestine_buildup';
  return fallback === 'armed_uprising' ? 'clandestine_buildup' : fallback;
}

import {initializeSovereignty} from './cyberSurveillance';
import {emptyPolicies,maturePolicies,validatePolicies} from './policyModifiers';
function initializePhase2(s:V4State) {
  if(s.phase!==2)return;
  ensureDemographics(s);
  initializeConsolidationRegisters(s);
  initializeSovereignty(s);
  s.policies??=emptyPolicies();
  if(s.standingOrders)s.standingOrders=bridgePhase2StandingOrders(s.standingOrders);
  for(const c of s.cadreRoster){
    if(c.assignedWorkline==='legal_platform')c.assignedWorkline='political_exposure';
    else if(c.assignedWorkline==='military_infiltration')c.assignedWorkline='underground_network';
  }
}
type DecisionContext = {
  start: V4State['clock']; left: number; first: boolean;
  due: string[]; logs: V4State['recentResolvedLogs'];
  bills: NonNullable<V4State['decisionMonthlyBudgets']>;
};
export function continuationOrders(orders: V4TurnOrders): V4TurnOrders {
  // One-shot instructions apply once. Standing allocations continue as monthly rotations.
  return { ...orders, eventChoices:{}, eventResponses:{}, emergencyFunding:[], riskyFundraising:null,
    campaignOrders:[], cadreDirectives:[], reliefRecipients:0, purgeAction:'none',
    transitionRequest:'none', climaxOrders:[], editorialTopic:undefined };
}
export function stepTurn(state: SimulationState, orders: V4TurnOrders): V4State {
  const migrated = state.schemaVersion===4?structuredClone(state as V4State):migrateLegacyToV4(structuredClone(state));
  if(migrated.ending)return migrated;
  initializePhase2(migrated);
  if(migrated.phase!==2)return stepTurnSlice(migrated,orders);
  const total=stepHours(migrated.clock);
  migrated.decisionMonthlyBudgets=undefined;
  const context:DecisionContext={start:structuredClone(migrated.clock),left:total,first:true,due:[],logs:[],bills:[]};
  let result=migrated;
  while(context.left>0&&!result.ending){
    const dt=Math.min(MONTH,context.left,stepHours(result.clock));
    const monthly = context.first ? orders : continuationOrders(orders);
    result=stepTurnSlice(result,monthly,dt,context);
    context.first=false;
  }
  return result;
}

function stepTurnSlice(state: SimulationState, orders: V4TurnOrders, duration?:number, decision?:DecisionContext): V4State {
  const migrated = state.schemaVersion === 4 ? structuredClone(state as V4State) : migrateLegacyToV4(structuredClone(state));
  if (migrated.ending) return migrated;

  let s = migrated;
  enemyState(s);
  const prior=state.schemaVersion===4?state as V4State:structuredClone(migrated);
  const prevClock = structuredClone(s.clock);
  const prevAct = s.act, prevPhase = s.phase;

  const existingEval = evaluateEnding(s);
  if (existingEval) {
    s.ending = debrief(s, existingEval.endingId, existingEval.matchedPredicates);
    archiveSuperseded(s, true);
    return s;
  }

  let normalizedOrders = normalizeFundingOrders(s,structuredClone(orders));
  if(s.phase===2){
    normalizedOrders={...normalizedOrders,cadreDirectives:normalizedOrders.cadreDirectives?.filter(d=>d.action!=='expel_cadre')};
  }
  const wantClimax = s.phase === 1 && (normalizedOrders.transitionRequest === 'begin_climax' || normalizedOrders.stance === 'armed_uprising');
  const dt = duration ?? resolveStepHours(s,normalizedOrders);
  const entering = s.clock.stage === 'act3a' && dt === STAGE_HOURS.act3b;
  const enterClimaxAfterPrelude = entering && !normalizedOrders.climaxOrders?.length;
  if (entering && !enterClimaxAfterPrelude) {
    beginClimax(s, true);
    archiveSuperseded(s);
    addCausal(s, 'climax', '历史剧情进入第三幕B起义之夜。');
  }


  // 1. 期初准备：到期延迟标签、干部指令、行动单校验、干训班自动在编
  const due = preparePeriod(s, normalizedOrders,dt);
  s.lastFundraising = normalizedOrders.emergencyFunding?.[0]?.kind === 'armed_expropriation'
    ? 'armed_expropriation'
    : normalizedOrders.emergencyFunding?.[0]?.kind === 'foreign_covert_aid'
      ? 'foreign_covert_aid'
      : 'mass_dues';

  // 2. 自动收支预算与人手排班结算（不消费随机流）
  const bill = settleBudget(s, normalizedOrders, dt);
  if (bill.unpaidObligations > 0) {
    addCausal(s, 'finance', `本期出现 ${bill.unpaidObligations.toLocaleString('zh-CN')} 元未结欠款，已转入下期账簿并折减工作线实效。`);
  }

  // 3. 计算受实付比例与协调损耗共同约束的各线实效
  const { work, stances, stancePlan } = fundedActivity(s, normalizedOrders);
  if(s.phase===2){
    const governance=phase2GovernanceEffort(work);
    s.lastStance=(Object.keys(governance) as Array<keyof typeof governance>).sort((a,b)=>governance[b]-governance[a])[0];
  }else s.lastStance = summarizePrimaryStance(stancePlan, 'clandestine_buildup');

  // 4. 数字暗战能力推进（无独立随机抽样）
  maturePolicies(s,work,dt);
  advanceCyber(s, work, dt);

  // 5. 辩证党报发行（切换阶段时自动回退到当前报头推荐议题）

  // 后续 derive 会重算风险，先保存刊发前的基线，保留报刊和急件各自的影响。
  const before = { riot: s.p1.undisciplinedRiotRisk, leak: s.p1.leakBetrayalRisk };
  if(!decision||decision.first)publishTurnEditorial(s, normalizedOrders, work);

  // 6. 急件多选实兵处置（原子批处理提交）
  s = resolveEvents(s, normalizedOrders, work);
  const p = s.p1;
  for (const log of s.recentResolvedLogs) {
    recordChronicle(s, 'exposure', log.outcomeGrade === 'declined'
      ? `面对急件《${log.title}》选择暂不介入：${log.narrative}`
      : `处置急件《${log.title}》：${log.outcomeGrade === 'prepared_win' ? '事前准备与人力投放见效，稳住阵脚。' : log.outcomeGrade === 'partial_tradeoff' ? '部分落实或以阶段让步换取缓冲空间。' : '准备不足或人力经费缺口造成反噬，代价转入账簿。'}`);
    addCausal(s, 'event', `急件《${log.title}》结案（${log.choiceLabel}）：${log.narrative}`);
  }

  const chair = (line:WorklineId)=>{
    const countActive = getWorklineTeamIds(s, line).filter(id => s.cadreRoster.some(c => c.status === 'active' && c.id === id)).length;
    return countActive > 0 ? work[line] * Math.min(1.5, 1 + 0.25 * (countActive - 1)) : 0;
  };
  const riot = p.undisciplinedRiotRisk-before.riot-2.5*chair('hub_factory_cells');
  const leak = p.leakBetrayalRisk-before.leak-1.5*chair('underground_network')-chair('intel_audit_discipline');
  if(s.phase===2)s.p2.specialistSabotageRisk=clamp(s.p2.specialistSabotageRisk-2*chair('specialist_oversight')*dt/MONTH);
  const immediate: ReturnType<typeof determineEnding> =
    s.resources.cadres <= 0 ? 'internal_collapse'
    : (s.phase === 1 && (s.cooptedPoints ?? 0) >= 6) ? 'coopted_pseudo_win'
    : null;

  // 7. 同时间窗 [now, now + dt] 内推进所有连续子系统，确保跨期账目同步
  const prevNoticeCount = s.parliament.notices.length;
  const strikePressure = stances.levels.sector_strikes + stances.levels.general_political_strike;
  advanceInternational(s, dt);
  advanceEconomy(s, work, strikePressure, dt);
  const relief = advanceParty(s, normalizedOrders, work, stances, dt);
  if(s.phase===1)diplomacy(s, normalizedOrders, work, dt, prior.p1.factionRelations);
  advanceFactions(s, work, dt);
  if (s.parliament.notices.length > prevNoticeCount) {
    for (const notice of s.parliament.notices.slice(prevNoticeCount)) {
      if (notice.text.includes('联席会') || notice.text.includes('撤回授权')) {
        addCausal(s, 'faction', notice.text);
      }
    }
  }
  const eventIntake = Math.max(0, s.resources.members - prior.resources.members);
  const { joined } = advanceOrganization(s, work, dt, 0, 0, relief);
  if(s.lastPromotionNames?.length){
    const message='干训结业，中央新任骨干 '+s.lastPromotionNames.join('、');
    due.push(message);recordChronicle(s,'cadre',message);
  }
  derive(s, stances.exposure, riot, leak);
  if (s.phase === 1) {
    const growth = Math.min(1, 4 * (eventIntake + joined) / Math.max(1, prior.resources.members));
    s.enemyOps.provocateurDepth = clamp(s.enemyOps.provocateurDepth + growth * 24 * (1 - Math.min(1, work.intel_audit_discipline)));
    const publishedLastTurn = prior.editorialHistory?.at(-1)?.turn === prior.turn - 1;
    advanceEnemy(s, work, dt, publishedLastTurn ? prior.lastEditorialChannel ?? null : null);
  }
  advanceStrategicNetwork(s, normalizedOrders, work, dt);
  advanceRegions(s, dt, work);
  advanceDemographics(s,dt,work);
  livingFeedback(s,dt);
  projectLifelines(s);
  advanceCadres(s, normalizedOrders, stances, dt, work.intel_audit_discipline);

  for (const c of s.cadreRoster) {
    const previous = prior.cadreRoster.find(old => old.id === c.id);
    const forcedHiding = c.status === 'hiding' && previous?.status === 'active' &&
      !normalizedOrders.cadreDirectives?.some(d=>d.cadreId===c.id && d.action==='protect_hide');
    if (previous?.status !== c.status && (c.status === 'defected' || c.status === 'arrested' || forcedHiding)) {
      const msg = `“${c.codename}”${c.title}${c.status === 'defected' ? '变节，联络簿外泄' : c.status === 'arrested' ? '被捕' : '被迫中断联络'}`;
      due.push(msg);
      recordChronicle(s, 'cadre', msg + '。');
      addCausal(s, 'cadre', msg);
    }
  }
  derive(s, stances.exposure, riot, leak);

  // 8. 推进阶段/交接状态机并提交时钟到 now + dt
  let ending: ReturnType<typeof determineEnding> = immediate;
  if (s.clock.stage === 'act3b') {
    const outcome = advanceClimax(s, normalizedOrders.climaxOrders ?? [], work);
    const roundNum = s.climax?.round ?? 0;
    addCausal(s, 'climax', `起义之夜第 ${roundNum} 轮结算完成（状态：${outcome === 'transferred' ? '政权转入巩固' : outcome === 'failed' ? '起义未竟' : '尚未结案'}）。`);
    if (outcome === 'transferred') {
      for (const r of s.regions ?? []) {
        const nodes = s.strategicNetwork.nodes.filter(n => n.regionId === r.role);
        r.supplyHealth = clamp(100 - nodes.reduce((a, x) => a + x.disruption, 0) / Math.max(1, nodes.length));
      }
      recordChronicle(s, 'uprising', `起义之夜历经 ${roundNum} 轮，历史剧情转入新政权巩固期。`);
    }
    ending = ending ?? determineEnding(s);
  } else if (s.phase === 2) {
    consolidate(s, work, dt);
    s.clock = advanceClock(s.clock, dt, 'act4');
    ending = ending ?? determineEnding(s);
  } else {
    if (!ending && wantClimax && !enterClimaxAfterPrelude) {
      const checks = uprisingChecks(s);
      const failures = Object.values(checks).filter(ok => !ok).length;
      if (!checks.window || failures >= 2 || s.p1.leakBetrayalRisk >= 60) {
        ending = 'adventurist_defeat';
        addCausal(s, 'uprising', '客观窗口或组织准备未成熟时仓促起事，遭到全面反扑。');
      } else {
        s.p1.coupClock = clamp(s.p1.coupClock + 33);
        s.p1.fatigue = clamp(s.p1.fatigue + 14);
        s.p1.spontaneity = clamp(s.p1.spontaneity - 16);
        due.push('仓促发动遇阻，戒严时钟剧增且基层受挫');
        addCausal(s, 'uprising', '起义准备尚差一环便提前行动，动员受挫并惊动军警。');
      }
    }
    const nextAct = currentAct(s);
    s.act = nextAct;
    const nextStage: SimulationStage = nextAct === 3 ? 'act3a' : nextAct === 2 ? 'act2' : 'act1';
    s.clock = advanceClock(s.clock, dt, nextStage);
    if (!ending && enterClimaxAfterPrelude) {
      if (s.clock.stage === 'act3a' && nationalOrgReadiness(s).ready) {
        beginClimax(s, true);
        recordChronicle(s, 'uprising', '全国危机窗口与组织条件成熟，全党进入第三幕B起义之夜（每 6 小时一轮）。');
        addCausal(s, 'climax', '完成六小时动员复核，正式开启第三幕B起义之夜。');
      } else {
        due.push('最后一轮复核出现缺口，起义章节尚未开启');
      }
    }
    ending = ending ?? determineEnding(s);
  }

  if (s.phase === 1 && s.act !== prevAct) {
    recordChronicle(s, 'crisis', s.act === 3 ? '全国局势步入决断窗口，推进节奏切换为每 3 日一次。' : s.act === 2 ? '经济承压与生活成本攀升，转为按月推进。' : '局势暂缓，恢复按季推进。');
    addCausal(s, 'stage', s.act===3?'全国局势进入决断前夜。':s.act===2?'各地改按月汇报危机进展。':'各地恢复按季汇报。');
  }
  if (s.phase === 2 && prevPhase === 1) {
    initializePhase2(s);
    addCausal(s, 'stage', '起义章节结束，进入二十四个月巩固建设期；前六个月逐月，后十八个月逐季。');
  }
  if (s.phase === 2 && s.lifelines) {
    const strained = (['power_cloud', 'payment_clearing', 'port_coldchain', 'medical_food'] as const).find(id => s.lifelines![id].stability < 40);
    if (strained) recordChronicle(s, 'consolidation', `${lifelineMeta(s,strained).name}服务兑现不足，具体原因及修复进度待复核。`);
  }

  const progress:string[]=[];
  const status=['regime_held','contested','strike_paralyzed','committee_controlled'];
  for(const r of s.regions??[]){
    const old=prior.regions?.find(x=>x.role===r.role);
    if(!old)continue;
    const upgraded=status.indexOf(r.hubStatus)>status.indexOf(old.hubStatus);
    const focus=Object.entries(s.standingOrders?.worklineFocusRegions??{}).some(([k,v])=>v===r.role&&work[k as WorklineId]>0);
    const gain=r.workerOrg-old.workerOrg;
    if(upgraded||gain>=(focus?1:5)||(s.phase===2&&r.supplyHealth-old.supplyHealth>=5)){
      const result=upgraded?['','转入拉锯','罢工停摆','委员会接管'][status.indexOf(r.hubStatus)]:gain>=1?'基层扎根加深':'保供改善';
      progress.push(dispatchText(r.name+' · '+result));
    }
  }
  if(progress.length)due.push(progress.join('；'));
  for(const a of s.enemyOps.recentActions)if(a.atHour>prevClock.elapsedHours&&a.atHour<=s.clock.elapsedHours)addCausal(s,'security',a.title+' · '+a.detail);
  // Natural month checkpoints are real settlements, not additional visible decisions.
  // Capture the calendar milestone before resetting the visible decision counter.
  rememberEventMilestones(s);
  if(decision){
    if(s.lastBudget)decision.bills.push(structuredClone(s.lastBudget));
    decision.due.push(...due);decision.logs.push(...s.recentResolvedLogs);
    decision.left-=dt;
    archiveSuperseded(s,!!ending);
    if(!ending&&decision.left>0){
      assertAllInvariants(s,prevClock);
      s.clock.decisionIndex=decision.start.decisionIndex;
      return s;
    }
    s.decisionMonthlyBudgets=decision.bills;
    s.recentResolvedLogs=[...decision.logs];
    due.splice(0,due.length,...decision.due);
    s.clock.lastStepHours=s.clock.elapsedHours-decision.start.elapsedHours;
  }else if(s.phase===2){
    s.decisionMonthlyBudgets=s.lastBudget?[structuredClone(s.lastBudget)]:[];
  }
  const resolvedTurn = s.turn;
  s.lastTurnSummary=turnSummary(prior,s,work,progress);
  snapshot(s, due);
  archiveSuperseded(s, !!ending);
  if (ending) {
    recordChronicle(s, s.phase === 2 ? 'consolidation' : 'uprising', ending === 'total_victory' ? '守过二十四个月巩固期，新秩序在反扑与断供考验中站稳脚跟。' : '局势走向终局结算，全盘档案正式解密归档。');
    s.ending = debrief(s, ending);
  } else {
    s.turn++;
    drawEvents(s);
  }
  publishReports(s, due, undefined, resolvedTurn);
  assertAllInvariants(s, decision?.start ?? prevClock);
  return s;
}

function finite(_key: string, value: unknown) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('存档包含非有限数');
  return value;
}
export function serializeState(state: SimulationState): string { return JSON.stringify(state, finite); }

export function deserializeState(raw: string): V4State {
  const s = JSON.parse(raw, finite) as SimulationState;
  const between = (n: number, lo = 0, hi = 100) => Number.isFinite(n) && n >= lo && n <= hi;
  const isCount = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!s || !templates.some(t => t.id === s.countryId) || !isCount(s.turn) || !s.turn || !isCount(s.rngState) || !isCount(s.seed) ||
    ![1, 2].includes(s.phase) || ![1, 2, 3, 4].includes(s.act) || !s.p1 || !s.p2 || s.p2.unlocked !== (s.phase === 2) ||
    !Array.isArray(s.history) || !Array.isArray(s.reportHistory) || !Array.isArray(s.delayedTags) || !Array.isArray(s.delayedReportQueue) ||
    !Array.isArray(s.activeEventIds) || s.activeEventIds.some(id => !eventById.has(id)) || !s.triggeredEventHistory ||
    !isCount(s.resources?.cadres) || !isCount(s.resources.members) || !isCount(s.resources.helpers) || !isCount(s.resources.funds) ||
    !lines.every(k => between(s.p1.preparedness?.[k])) || !factions.every(k => between(s.p1.factionStrength?.[k]) && s.p1.factionRelations?.[k]))
    throw new Error('存档缺损或版本不兼容');

  s.cooptedPoints ??= 0;
  s.lostContactCount ??= 0;
  const ops = enemyState(s);
  const channels = ['encrypted_mirror','factory_pamphlet','legal_tech_shell'];
  if (s.lastEditorialChannel !== undefined && !channels.includes(s.lastEditorialChannel)) throw new Error('发行渠道不明');
  if (s.lastPromotionNames !== undefined && (!Array.isArray(s.lastPromotionNames) || s.lastPromotionNames.some(name => typeof name !== 'string'))) throw new Error('提拔记录缺损');
  if (!between(ops.provocateurDepth) || !isCount(ops.publicAccountBanUntilHour) || !ops.sealedPressChannels ||
    typeof ops.sealedPressChannels !== 'object' || Array.isArray(ops.sealedPressChannels) ||
    Object.entries(ops.sealedPressChannels).some(([k,v])=>!['encrypted_mirror','factory_pamphlet','legal_tech_shell'].includes(k)||!isCount(v))||
    !Array.isArray(ops.recentActions)||ops.recentActions.length>12||new Set(ops.recentActions.map(a=>a.id)).size!==ops.recentActions.length||
    ops.recentActions.some(a=>!isCount(a.atHour)||a.atHour>(s.clock?.elapsedHours??0)||!['press_seizure','account_ban','fund_freeze','provocateur_raid','zubatov_split','local_sweep','cadre_search'].includes(a.kind)||![a.id,a.title,a.detail,a.counterHint].every(t=>typeof t==='string')))
    throw new Error('反扑记录缺损');
  const summary=s.lastTurnSummary;
  if(summary&&(!isCount(summary.turn)||summary.turn>s.turn||!Array.isArray(summary.enemyActionLines)||
    ![summary.resourceLine,summary.worklineLine,summary.pressLine,summary.shiftLine,...summary.enemyActionLines].every(t=>typeof t==='string')))throw new Error('上期回执缺损');
  for(const [k,v] of Object.entries(s.standingOrders?.worklineFocusRegions??{})){
    if (!fieldLines.includes(k as WorklineId) || (v !== null && (typeof v !== 'string' || !Object.hasOwn(REGION_ROLE_LABELS, v)))) throw new Error('驻点记录缺损');
  }

  if (s.schemaVersion === 4) {
    const v4 = s as V4State;
    if (!v4.clock || !v4.organization || !v4.finance || !v4.parliament || !v4.strategicNetwork || !Array.isArray(v4.cadreRoster) ||
      !Array.isArray(v4.eventInstances) || !Array.isArray(v4.resolvedInstanceIds)) {
      throw new Error('v4 存档关键账簿缺失');
    }
    syncCadres(v4);
    // 兼容旧版交接后仍挂着前一幕来件的存档。
    if(v4.phase===2 || v4.clock.stage==='act3b' || v4.ending) archiveSuperseded(v4, !!v4.ending);
    else if(v4.eventInstances.some(x=>!currentClaimsHold(v4,x.eventId))) {
      const indexed=v4.eventInstances.map(x=>x.eventId);
      if(!Array.isArray(v4.activeEventIds)||indexed.length!==v4.activeEventIds.length||indexed.some(id=>!v4.activeEventIds.includes(id)))throw new Error('急件目录不一致');
      archiveSuperseded(v4);
    }
    if (!between(v4.p1.wageShare, 0.2, 0.85) || !between(v4.p1.employmentRate, 0.4, 0.98) || !between(v4.p1.capitalOutputRatio, 1.5, 6)) {
      throw new Error('存档宏观读数越界');
    }
    const reg = v4.organization.serviceRegister;
    if (reg) {
      if (!isCount(reg.members) || !isCount(reg.newcomers) || !isCount(reg.helpers) || reg.newcomers > reg.members) {
        throw new Error('存档轮班名册越界');
      }
      if (reg.lastSyncedHour !== undefined && (!isCount(reg.lastSyncedHour) || reg.lastSyncedHour > v4.clock.elapsedHours)) {
        throw new Error('存档轮班同步时点越界');
      }
      if (reg.verificationBacklog !== undefined && !isCount(reg.verificationBacklog)) {
        throw new Error('存档核验积压无效');
      }
    }
    for (const f of Object.values(v4.parliament.factions ?? {})) {
      if (f.attitudeTowardUs !== undefined && !between(f.attitudeTowardUs, -100, 100)) {
        throw new Error('存档派别态度越界');
      }
    }
    if (v4.cyber) {
      for (const k of ['scadaSovereignty', 'clearingAutonomy', 'counterDisinfoResilience', 'digitalAuditCoverage'] as const) {
        const val = v4.cyber[k];
        if (val !== undefined && !between(val, 0, 100)) throw new Error('存档数字主权读数越界：' + k);
      }
      if (v4.cyber.testedPipeline !== undefined && !between(v4.cyber.testedPipeline, 0, 1)) throw new Error('存档数字验收管线越界');
      if (v4.cyber.auditQueue !== undefined && (!Number.isFinite(v4.cyber.auditQueue) || v4.cyber.auditQueue < 0)) throw new Error('存档数字审计积压无效');
    }
    if(v4.clock.stage==='act3b'&&!v4.ending)drawEvents(v4);
    assertCensus(ensureDemographics(v4));
    const preV14Save = v4.policies === undefined;
    if (preV14Save) backfillLegacyCadreLeans(v4);
    validatePolicies(v4);
    const firstPhase2Load=v4.phase===2&&v4.decisionMonthlyBudgets===undefined;
    initializePhase2(v4);
    if(firstPhase2Load){
      v4.decisionMonthlyBudgets=v4.lastBudget?[structuredClone(v4.lastBudget)]:[];
      if(!v4.ending)drawEvents(v4);
    }
    assertAllInvariants(v4);
    return v4;
  }

  upgradeLegacyFields(s);
  const reference = createInitialState(s.countryId, s.seed);
  const regions = s.regions!, roster = s.cadreRoster!, world = s.international!, archive = s.editorialHistory!;
  if (!Array.isArray(regions) || regions.length !== 6 || new Set(regions.map(r => r.role)).size !== 6 ||
      regions.some(r => r.id !== r.role || !Object.hasOwn(REGION_ROLE_LABELS,r.role) || !['regime_held','contested','strike_paralyzed','committee_controlled'].includes(r.hubStatus) ||
        ![r.workerOrg,r.unrest,r.regimeControl,r.supplyHealth].every(n => between(n))) ||
      (s.priorityRegionId != null && !regions.some(r => r.id === s.priorityRegionId)) ||
      !Array.isArray(roster) || roster.length < 4 || roster.length > 32 || new Set(roster.map(c => c.id)).size !== roster.length ||
      roster.filter(c => c.status === 'active').length !== s.resources.cadres ||
      roster.some(c => !c.id || !c.codename ||
        !['active','hiding','arrested','expelled','defected'].includes(c.status) || !between(c.competence,40,98) || !between(c.loyalty,20) ||
        !between(c.exposureHeat) || !between(c.corruptionDrift) || (c.assignedWorkline !== null && (c.status !== 'active' || !lines.includes(c.assignedWorkline)))) ||
      !between(world.globalCapitalCycle,-50,50) || ![world.hegemonPressure, world.foreignLaborWave, world.greatPowerRivalry].every(n => between(n)) ||
      (world.shock!==undefined && (!['normal','demand','credit','supply'].includes(world.shock) || typeof world.shockUntil !== 'number' || !isCount(world.shockUntil) || typeof world.shockStrength !== 'number' || !between(world.shockStrength,0,1))) ||
      typeof s.storyFlags !== 'object' || Array.isArray(s.storyFlags) || Object.values(s.storyFlags!).some(v => !['boolean','number','string'].includes(typeof v)) ||
      !Array.isArray(archive) || archive.some((v,i) => v.issueNumber !== i + 1 || !isCount(v.turn) || v.turn > s.turn || !Object.hasOwn(EDITORIAL_META,v.topicId)) ||
      !s.cyber || ![s.cyber.surveillanceHeat, s.cyber.censorshipWall, s.cyber.meshResilience, s.cyber.opsecHygiene, s.cyber.botNoise].every(n => between(n)) ||
      (s.lastCyberOp!==undefined && !Object.hasOwn(CYBER_OP_META, s.lastCyberOp)) ||
      !s.lifelines || !lifelineIds.every(id => {
        const lf = s.lifelines![id];
        return lf?.id === id && [lf.stability, lf.workerLeverage, lf.oligarchStrikeRisk].every(n => between(n));
      }) ||
      (s.priorityLifelineId != null && !Object.hasOwn(LIFELINE_META, s.priorityLifelineId)) ||
      !Array.isArray(s.chronicle) || s.chronicle.some(c => !isCount(c.turn) || ![1,2,3,4].includes(c.act) || typeof c.text !== 'string') ||
      s.activeEventIds.some(id => !eventAllowed(s,eventById.get(id)!))) throw new Error('地区、名册、刊物、数字或命脉记录缺损');

  const signed = new Set(['creditorDebtorIndex', 'imperialStatus']);
  const counters = new Set(['consolidationTurnsSurvived', 'consolidationTargetTurns', 'breathingRoomUsed', 'consolidationHours', 'targetHours']);
  for (const [obj, shape] of [[s.params, reference.params], [s.p1, reference.p1], [s.p2, reference.p2]] as const) {
    for (const [key, v] of Object.entries(shape)) {
      if (typeof v !== 'number') continue;
      const value = Reflect.get(obj, key);
      if (value === undefined && (key === 'parliamentaryArenaHeat' || key === 'consolidationHours' || key === 'targetHours')) continue;
      if (counters.has(key) ? !isCount(value) : !between(value, signed.has(key) ? -100 : 0)) {
        throw new Error('存档数值缺失或越界：' + key);
      }
    }
  }
  if (s.p2.consolidationTargetTurns < 1 || (s.phase === 2) !== (s.act === 4) ||
    (s.phase === 2 && (!s.p2.takeoverTurn || !isCount(s.p2.takeoverTurn) || s.p2.takeoverTurn > s.turn)) ||
    s.rngState > 0xffffffff || s.seed > 0xffffffff || new Set(s.activeEventIds).size !== s.activeEventIds.length ||
    s.activeEventIds.some(id => eventById.get(id)?.phase !== s.phase) ||
    s.delayedTags.some(t => !isCount(t.turnsRemaining) || !between(t.severity, 1)) ||
    s.delayedReportQueue.some(d => !isCount(d.deliverOnTurn) || !d.report) ||
    !isCount(s.cooptedPoints) || !isCount(s.lostContactCount) || !between(s.p1.wageShare, 0.2, 0.85) ||
    !between(s.p1.employmentRate, 0.4, 0.98) || !between(s.p1.capitalOutputRatio, 1.5, 6) ||
    !groupIds.every(id => {
      const g = s.popGroups?.[id];
      return g?.id === id && between(g.support, -100) && between(g.popShare, 0, 1) && ideologies.every(k => between(g.ideology?.[k])) &&
        Math.abs(ideologies.reduce((n, k) => n + g.ideology[k], 0) - 100) < 1e-7;
    }) || Math.abs(aggregate(s.popGroups).weight - 1) > 1e-7) throw new Error('存档数值越界');
  return migrateLegacyToV4(s);
}
