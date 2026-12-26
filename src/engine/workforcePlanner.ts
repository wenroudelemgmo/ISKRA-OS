import balance from '../../data/balance/v4_balance.json';
import type { ExternalFactionId, StandingOrders, V4State, V4TurnOrders, WorkforceAvailability, WorkforcePlan, WorkforceReservation, WorklineAllocation, WorklineId } from '../../data/schema/data_contract';
import { rotationBase, activeProfessionals, availablePromotionSeats, newcomers, trainees } from './organizationGrowth';
import { deploymentRequests, eventCatalog, periodDemand, type EventCatalog } from './eventDeployment';
import { cap, count, hours, stepHours } from './simulationClock';
const cfg = balance.work, rates = balance.organization.attendance;
import {byLine,worklines,compressAllocations,bridgePhase2StandingOrders} from './stanceSystem';
import {currentCampaigns,campaignCap} from './modernSupplyChain';
import { secretCoreCoverage } from './cadreRoster';
import { factionIds } from './factionDynamics';
import type {RegionRoleTag} from '../../data/schema/data_contract';
export {byLine,worklines,compressAllocations,currentCampaigns};
export {computeWorklineEffectiveness} from './stanceSystem';
type Focus=Partial<Record<WorklineId,RegionRoleTag|null>>;
export const fieldLines:WorklineId[]=['hub_factory_cells','peripheral_mutual_aid','underground_network','rural_outreach','military_infiltration','city_supply_defense'];
import { cellCapacityMembers, vettingCapacity } from './organizationGrowth';
export const phaseTwoLine = (id: WorklineId) => id === 'specialist_oversight' || id === 'city_supply_defense';
/** Registered service capacity is not the nominal roll. Pre-consolidation and old saves fall back to the original counts. */
export function effectiveServiceRegister(s: V4State) {
  const o=s.organization, newCount=newcomers(o), mature=o.branchLeaders+o.veterans;
  const roster=rotationBase(s);
  const reg=s.phase===2?(o.serviceRegister??roster):roster;
  const registeredNew=count(reg.newcomers);
  if(registeredNew>count(reg.members))throw new RangeError('登记预备人数超出服务名册');
  const regularMembers=Math.min(mature,reg.members-registeredNew);
  const eligibleNew=Math.min(newCount,registeredNew);
  return {members:regularMembers+eligibleNew,regularMembers,newcomers:eligibleNew,helpers:Math.min(o.helpers,count(reg.helpers))};
}
export function initializeServiceRegister(s: V4State) {
  if(s.phase!==2)return;
  const {members,newcomers,helpers}=effectiveServiceRegister(s); // validate existing cap on load as well
  const r=s.organization.serviceRegister??={members,newcomers,helpers};
  r.lastSyncedHour??=s.clock.elapsedHours;
  r.verificationBacklog??=0;
}
function serviceAttendance(s: V4State) {
  const o=s.organization, reg=effectiveServiceRegister(s);
  const leaders=Math.min(o.branchLeaders,reg.regularMembers), veterans=reg.regularMembers-leaders;
  const subjects=veterans+reg.newcomers;
  const cellFactor=1-.5*Math.max(0,subjects-cellCapacityMembers(o))/Math.max(1,subjects);
  return {reg,leaders,veterans,cellFactor,fatigueFactor:1-cap(s.p1.fatigue/100)*.55};
}
export function availableWorkforce(s: V4State): WorkforceAvailability {
  const o=s.organization,{reg,leaders,veterans,cellFactor,fatigueFactor}=serviceAttendance(s);
  const regular=Math.max(0,leaders-trainees(o,'professional'))+Math.max(0,veterans-trainees(o,'branch'))*cellFactor;
  const a=s.phase===2&&o.serviceRegister?.attendance;
  if(a)return {professionalStaff:activeProfessionals(o),members:Math.min(Math.floor(a.members),Math.floor(regular)+reg.newcomers),helpers:Math.min(reg.helpers,Math.floor(a.helpers))};
  return {professionalStaff:activeProfessionals(o),members:Math.floor(regular*rates.members*fatigueFactor)+availableNew(s),helpers:Math.floor(reg.helpers*rates.helpers*fatigueFactor)};
}
function availableNew(s: V4State) {
  const {reg,cellFactor,fatigueFactor}=serviceAttendance(s);
  const a=s.phase===2&&s.organization.serviceRegister?.attendance;
  if(a)return Math.min(reg.newcomers,Math.floor(a.newcomers),availableWorkforce(s).members);
  return Math.floor(reg.newcomers*cellFactor*rates.newcomers*fatigueFactor);
}
export function inheritStandingOrders(s: V4State, o: V4TurnOrders = {}): StandingOrders {
  const last = s.standingOrders, free = availableWorkforce(s);
  const reserveMembers = Math.min(free.members,count(o.reserveMembers ?? last?.reserveMembers ?? 0));
  const reserveHelpers = Math.min(free.helpers,count(o.reserveHelpers ?? last?.reserveHelpers ?? 0));
  const allocations = byLine<WorklineAllocation>(k => {
    const a = o.allocations?.[k] ?? last?.allocations[k];
    if (!a || (s.phase === 1 && phaseTwoLine(k))) return { cadreAssigned:false, members:0, helpers:0, localStaff:0 };
    if (a.hours !== undefined) hours(a.hours);
    return { members: count(a.members), helpers: count(a.helpers), localStaff: count(a.localStaff ?? 0), cadreAssigned: !!a.cadreAssigned, hours: a.hours };
  });
  const m = compressAllocations(byLine(k => allocations[k].members),free.members - reserveMembers);
  const h = compressAllocations(byLine(k => allocations[k].helpers),free.helpers - reserveHelpers);
  const staff = compressAllocations(byLine(k => allocations[k].localStaff ?? 0),s.organization.local.active);
  const cadreAssignments: StandingOrders['cadreAssignments'] = {};
  const cadreTeamAssignments: Partial<Record<WorklineId, string[]>> = {};
  const used = new Set<string>();
  const activeIdSet = new Set(s.cadreRoster.filter(c => c.status === 'active').map(c => c.id));

  // Collect all explicitly referenced cadre IDs in the incoming order so inherited teams yield to explicit reassignments
  const explicitIds = new Set<string>();
  for (const list of Object.values(o.cadreTeamAssignments ?? {})) {
    for (const id of list ?? []) if (id) explicitIds.add(id);
  }
  for (const id of Object.values(o.cadreAssignments ?? {})) {
    if (id) explicitIds.add(id);
  }

  for (const k of worklines) {
    const a = allocations[k]; a.members = m[k]; a.helpers = h[k]; a.localStaff = staff[k];
    if (s.phase === 1 && phaseTwoLine(k)) {
      cadreTeamAssignments[k] = [];
      a.cadreAssigned = false;
      continue;
    }
    const hasTeamExplicit = Object.hasOwn(o.cadreTeamAssignments ?? {}, k);
    const hasSingleExplicit = Object.hasOwn(o.cadreAssignments ?? {}, k);
    let rawIds: string[] = [];
    if (hasTeamExplicit) {
      rawIds = (o.cadreTeamAssignments?.[k] ?? []).filter((v): v is string => Boolean(v));
      if (!rawIds.length) a.cadreAssigned = false;
    } else if (hasSingleExplicit) {
      const single = o.cadreAssignments?.[k];
      rawIds = single ? [single] : [];
      if (!single) a.cadreAssigned = false;
    } else if (a.cadreAssigned) {
      const prevTeam = last?.cadreTeamAssignments?.[k]?.length
        ? last.cadreTeamAssignments[k]!
        : last?.cadreAssignments?.[k] ? [last.cadreAssignments[k]!] : [];
      rawIds = prevTeam.filter(id => !explicitIds.has(id));
    }

    const cleanTeam: string[] = [];
    for (const id of rawIds) {
      if (used.has(id)) throw new Error('名册中一人兼占两席');
      if (!activeIdSet.has(id)) continue;
      used.add(id);
      cleanTeam.push(id);
    }
    cadreTeamAssignments[k] = cleanTeam;
    if (cleanTeam.length > 0) {
      cadreAssignments[k] = cleanTeam[0];
      a.cadreAssigned = true;
    }
  }
  for (const k of worklines) {
    if (!allocations[k].cadreAssigned || (cadreTeamAssignments[k]?.length ?? 0) > 0) continue;
    const c = s.cadreRoster
      .filter(x => x.status === 'active' && !used.has(x.id))
      .sort((a, b) => Number(b.specialty === k) - Number(a.specialty === k) || b.competence - a.competence)[0];
    if (c) {
      cadreTeamAssignments[k] = [c.id];
      cadreAssignments[k] = c.id;
      used.add(c.id);
    }
  }
  for (const k of worklines) {
    const team = cadreTeamAssignments[k] ?? [];
    allocations[k].cadreAssigned = team.length > 0;
    if (team.length > 0) cadreAssignments[k] = team[0];
  }
  const worklineFocusRegions:Focus={};
  for(const k of fieldLines){
    const v=Object.hasOwn(o.worklineFocusRegions??{},k)?o.worklineFocusRegions?.[k]:last?.worklineFocusRegions?.[k];
    if(v&&!s.regions?.some(r=>r.role===v))throw new Error('驻点地区不明');
    worklineFocusRegions[k]=v??null;
  }
  const rawTarget = Object.hasOwn(o, 'diplomacyTargetFaction') ? o.diplomacyTargetFaction : last?.diplomacyTargetFaction;
  if (rawTarget && !factionIds.includes(rawTarget)) throw new Error('统战目标政党不明');
  const diplomacyTargetFaction: ExternalFactionId | null = rawTarget ?? null;
  const standing={allocations,cadreAssignments,cadreTeamAssignments,reserveMembers,reserveHelpers,worklineFocusRegions,diplomacyTargetFaction};
  return s.phase===2?bridgePhase2StandingOrders(standing):standing;
}
export function planWorkforce(s: V4State, orders: V4TurnOrders = {}, dt = stepHours(s.clock), catalog: EventCatalog = eventCatalog): WorkforcePlan {
  if (hours(dt) > stepHours(s.clock)) throw new RangeError('排班超出本期');
  const standing = inheritStandingOrders(s,orders), available = availableWorkforce(s), remaining = { ...available };
  const eventLocked: WorkforceAvailability = { professionalStaff: 0, members: 0, helpers: 0 };
  const worklineOverbooked: WorkforceAvailability = { professionalStaff: 0, members: 0, helpers: 0 };
  const plan: WorkforcePlan = { standing, available, remaining, eventLocked, eventCentralUsed: 0, eventLocalUsed: 0, worklineOverbooked, startsAtHour:s.clock.elapsedHours, hours:dt, reservations:[], shortfalls:[] };

  const fixedTeamIds = new Set<string>();
  for (const k of worklines) for (const id of standing.cadreTeamAssignments?.[k] ?? []) fixedTeamIds.add(id);
  const freeCentral = s.cadreRoster.filter(c => c.status === 'active' && !fixedTeamIds.has(c.id)).map(c => c.id);
  let localPool = s.organization.local.active;
  const totalExperienced = available.members - availableNew(s);
  // 先按急件锁人，待常设线完成压缩后再按实派人数分配资历。

  function reserve(id: string, demand: WorkforceAvailability, duration: number, namedTeam?: string[], line = false) {
    const members = Math.min(remaining.members,count(demand.members));
    const helpers = Math.min(remaining.helpers,count(demand.helpers));
    const centralIds = namedTeam ? [...namedTeam] : [];
    const needExtra = Math.max(0, count(demand.professionalStaff) - centralIds.length);
    let deputies = 0;
    let usedFreeCentral = 0;
    if (!line) {
      // 急件优先使用机动待命中央骨干，其次再动用地方专职，避免常设工作线地方专职席位被无谓顶掉。
      const fromFree = freeCentral.splice(0, needExtra);
      usedFreeCentral = fromFree.length;
      centralIds.push(...fromFree);
      deputies = Math.min(localPool, needExtra - usedFreeCentral);
      localPool -= deputies;
    } else {
      deputies = Math.min(localPool, needExtra);
      localPool -= deputies;
    }
    const staff = deputies + centralIds.length;
    const missing = { professionalStaff: Math.max(0, demand.professionalStaff - staff), members: Math.max(0, demand.members - members), helpers: Math.max(0, demand.helpers - helpers) };
    if (missing.members || missing.helpers || missing.professionalStaff) plan.shortfalls.push({ id,missing });
    plan.reservations.push({ id, professionalStaff:staff, centralIds, members, helpers, hours:Math.min(dt,hours(duration)), newcomers:0 });
    remaining.members -= members;
    remaining.helpers -= helpers;
    remaining.professionalStaff -= staff;
    return { professionalStaff: staff, members, helpers, usedFreeCentral, usedLocal: deputies };
  }

  // 1. 急件优先锁定（先扣减急件所需机动兵力，绝不让常规工作线把急件的人抢光）
  const reqs = deploymentRequests(s,orders,catalog);
  for (const req of reqs) {
    const demand = periodDemand(s,req.demand,dt);
    const got = reserve(req.id,demand,Math.min(demand.durationHours,req.instance.expiresAtHour - s.clock.elapsedHours));
    eventLocked.professionalStaff += got.professionalStaff;
    eventLocked.members += got.members;
    eventLocked.helpers += got.helpers;
    plan.eventCentralUsed = (plan.eventCentralUsed ?? 0) + got.usedFreeCentral;
    plan.eventLocalUsed = (plan.eventLocalUsed ?? 0) + got.usedLocal;
  }

  // 2. 核验常驻工作线是否超出急件扣减后的剩余兵力（记录准确超编数并按实有余量安全分配）
  const reqM = worklines.reduce((n, k) => n + standing.allocations[k].members, 0);
  const reqH = worklines.reduce((n, k) => n + standing.allocations[k].helpers, 0);
  const reqL = worklines.reduce((n, k) => n + (standing.allocations[k].localStaff ?? 0), 0);
  worklineOverbooked.members = Math.max(0, reqM - remaining.members);
  worklineOverbooked.helpers = Math.max(0, reqH - remaining.helpers);
  worklineOverbooked.professionalStaff = Math.max(0, reqL - localPool);

  const allocM = worklineOverbooked.members > 0 ? compressAllocations(byLine(k => standing.allocations[k].members), remaining.members) : byLine(k => standing.allocations[k].members);
  const allocH = worklineOverbooked.helpers > 0 ? compressAllocations(byLine(k => standing.allocations[k].helpers), remaining.helpers) : byLine(k => standing.allocations[k].helpers);
  const allocL = worklineOverbooked.professionalStaff > 0 ? compressAllocations(byLine(k => standing.allocations[k].localStaff ?? 0), localPool) : byLine(k => standing.allocations[k].localStaff ?? 0);

  for (const k of worklines) {
    const a = standing.allocations[k];
    const team = standing.cadreTeamAssignments?.[k] ?? (standing.cadreAssignments[k] ? [standing.cadreAssignments[k]!] : []);
    reserve(k, { members: allocM[k], helpers: allocH[k], professionalStaff: allocL[k] + team.length }, a.hours ?? dt, team, true);
  }

  // 3. 历史遗留专项（兼容旧存档）
  for (const c of currentCampaigns(s,orders)) if (c.status === 'active') {
    const left = c.startedAtHour + c.plannedDurationHours - plan.startsAtHour;
    if (left <= 0) continue;
    reserve('campaign:' + c.id, c, Math.min(left, dt));
    const assigned = plan.reservations.at(-1)!;
    const daily = (assigned.members + .48 * assigned.helpers + assigned.professionalStaff) * cfg.maxShiftHours;
    if (daily > 0) {
      const needed = Math.ceil(24 * campaignCap(c, dt, s.clock.elapsedHours) / daily);
      assigned.hours = Math.min(assigned.hours, Math.max(1, needed));
    }
  }
  let experienced = totalExperienced;
  // 常设线优先使用老党员，急件其次，最后分给专项。保持原有的费用支付顺序。
  const priority = (r: WorkforceReservation) => r.id.startsWith('event:') ? 1 : r.id.startsWith('campaign:') ? 2 : 0;
  for (const r of [...plan.reservations].sort((a,b) => priority(a) - priority(b))) {
    const veterans = Math.min(experienced, r.members);
    r.newcomers = r.members - veterans;
    experienced -= veterans;
  }
  if (new Set(plan.reservations.map(r => r.id)).size !== plan.reservations.length) throw new Error('排班档号重复');
  return plan;
}
export function orgSummary(s: V4State, standingOverride?: V4State['standingOrders']) {
  const o=s.organization, cfg=balance.organization;
  const trainingBranch=trainees(o,'branch'), trainingProfessional=trainees(o,'professional');
  const free=Math.max(0,o.branchLeaders-trainingProfessional);
  const cov = secretCoreCoverage(s, standingOverride);
  const helperLoad = o.helpers / Math.max(1, o.centralActive * 180);
  const craftDanger = cov.covered <= 1 || (cov.covered <= 2 && helperLoad > 1.35);
  const craftWarn = !craftDanger && (cov.covered < 3 || helperLoad > 1.8);
  const craftRiskTone: 'calm' | 'amber' | 'danger' = craftDanger ? 'danger' : craftWarn ? 'amber' : 'calm';
  const craftRiskLabel = craftDanger ? '手工业分散警报' : craftWarn ? '核心承压偏紧' : '秘密核心稳固';
  const craftRiskNote = craftDanger
    ? '秘密核心工作线缺少职业革命家集中掌握，外围摊子扩大后极易遭警方顺藤摸瓜一锅端。'
    : craftWarn
      ? '部分秘密职能线尚缺职业革命家坐镇，外围扩张过快会放大审查与保密压力。'
      : '最秘密的联络、报刊与审查职能已集中在职业革命家核心手里，外围群众组织可安全展开活动。';
  return {formalMembers:s.resources.members, helpers:o.helpers, professionalStaff:activeProfessionals(o),
    branchLeaders:o.branchLeaders, training:trainingBranch+trainingProfessional, available:availableWorkforce(s),
    cellSubjectMembers:o.veterans + newcomers(o), availablePromotionSeats:availablePromotionSeats(s),
    cellCapacityMembers:cellCapacityMembers(o), vettingCapacityPerPeriod:vettingCapacity(o, stepHours(s.clock)),
    promotableLeaderPool:Math.floor(free/cfg.leadersPerSeat), centralActive:o.centralActive, localActive:o.local.active,
    trainingBranch, trainingProfessional,
    craftRiskLabel, craftRiskTone, craftRiskNote,
    secretCoreLinesCovered: cov.covered, secretCoreLinesTotal: cov.total};
}
