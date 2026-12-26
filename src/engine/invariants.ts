import { createClock } from './simulationClock';
import { createOrganization, syncOrganization } from './organizationGrowth';
import { createFinance } from './operatingBudget';
import { createStrategicNetwork } from './strategicNetwork';
import { createParliament } from './factionDynamics';
import { eventCatalog } from './eventDeployment';
import type { CountryTemplate, SimulationState, SimulationClock, V4State } from '../../data/schema/data_contract';
import balance from '../../data/balance/v4_balance.json';
import { count, hours, MONTH, STAGE_HOURS } from './simulationClock';
import { streamNames } from './prng';
import { activeProfessionals, totalMembers, trainees } from './organizationGrowth';
import { regions, services } from './strategicNetwork';
import { domains } from './climaxStateMachine';

import {ensure,bounded,unique,sum,assertClockMonotonicity,checkStageClock,assertFiniteNumbers} from './simulationClock';
import {assertPopulationConservation} from './classMatrix';
import {assertWorkforceReservations} from './stanceSystem';
export {assertPopulationConservation,assertWorkforceReservations,assertClockMonotonicity,assertFiniteNumbers};
export function assertMembershipConservation(s: V4State) {
  const o = s.organization;
  for (const n of [o.veterans,o.branchLeaders,o.helpers,o.centralActive,o.centralUnavailable,o.local.active,o.local.unavailable]) count(n);
  for (const c of o.newcomers) { count(c.count); count(c.eligibleAtHour); }
  for (const c of o.training) { count(c.count); count(c.startedAtHour); ensure(c.creditedHours >= 0 && c.creditedHours <= o.lastUpdatedHour - c.startedAtHour + 1e-7,'培养时长超出在册日期'); }
  for (const r of Object.values(o.remainder)) ensure(r >= 0 && r < 1,'人口尾数有误');
  bounded(o.regionalCoverage,1);
  ensure(trainees(o,'branch') <= o.veterans && trainees(o,'professional') <= o.branchLeaders,'培训名额超出名册');
  ensure(s.resources.members === totalMembers(o) && s.resources.helpers === o.helpers,'正式与外围名册不符');
}
export function assertProfessionalRoster(s: V4State) {
  const o = s.organization;
  unique(s.cadreRoster.map(c => c.id));
  ensure(s.cadreRoster.length >= 4 && s.cadreRoster.length <= 32 && o.centralActive === s.cadreRoster.filter(c => c.status === 'active').length &&
    o.centralUnavailable === s.cadreRoster.filter(c=>c.status==='arrested'||(c.status==='hiding'&&!c.onReserve)).length,'中央名册不符');
  ensure(s.resources.cadres === activeProfessionals(o),'地方与中央在岗记录不符');
  for (const c of s.cadreRoster) {
    ensure(['active','arrested','hiding','expelled','defected'].includes(c.status), '中央名册状态不明');
    ensure(c.status === 'active' || c.assignedWorkline === null, '离岗人员仍在排班');
    ensure(!c.onReserve || c.status === 'hiding', '后备人员状态不符');
    for (const value of [c.competence,c.loyalty,c.exposureHeat,c.corruptionDrift]) bounded(value);
  }
}
export function assertFinancialLedger(s: V4State) {
  const f = s.finance, b = s.lastBudget;
  const history=s.decisionMonthlyBudgets;
  if(history!==undefined){
    ensure(Array.isArray(history)&&history.length<=3,'自然月回执数有误');
    for(const [i,m] of history.entries()){
      ensure(count(m.startsAtHour)<count(m.endsAtHour)&&m.endsAtHour-m.startsAtHour<=MONTH,'自然月回执时段有误');
      const endingCash=count(m.projectedClosingCash+(m.eventAdjustment??0));
      ensure(m.openingCash+sum(Object.values(m.income).map(v=>v??0))===m.plannedPayment+m.projectedClosingCash,'自然月回执现金不平');
      ensure(m.openingDebt+m.newDebt===m.closingDebt+m.debtRepaid,'自然月回执欠款不平');
      if(i>0){
        const prior=history[i-1];
        ensure(prior.endsAtHour===m.startsAtHour,'自然月回执跨期不连续');
        const tags=(m.tagCashLogs??[]).reduce((n,v)=>n+v.amount,0);
        ensure(prior.projectedClosingCash+(prior.eventAdjustment??0)+tags===m.openingCash,'自然月回执跨期余额不平');
      }
      if(i===history.length-1)ensure(m.endsAtHour===f.settledThroughHour&&endingCash===s.resources.funds,'最后自然月回执未对账');
    }
  }
  ensure(count(s.resources.funds) >= count(f.restrictedCash),'受限款项超出余额');
  unique(f.obligations.map(c => c.id)); unique(f.usedAuthorizations); count(f.donationAdvance);
  const grants = f.recurringGrants ?? [];
  unique(grants.map(g => g.id));
  for (const grant of grants) {
    ensure(Number.isFinite(grant.monthlyWageUnits) && grant.monthlyWageUnits > 0 && !!grant.label, '常驻进项金额或名称有误');
    if (grant.expiresAtHour !== undefined) ensure(count(grant.expiresAtHour) > f.settledThroughHour, '过期进项未清理');
  }
  for (const claim of f.obligations) { count(claim.dueAtHour); count(claim.amount); }
  if (!b) return;
  ensure(b.endsAtHour === f.settledThroughHour && b.startsAtHour < b.endsAtHour,'财务账期重叠');
  // 延迟追缴已经反映在期初余额，只有期内流水进入事件调整。旧档可能没有明细。
  if (b.eventCashLogs !== undefined) {
    const adjustment = b.eventCashLogs.reduce((net, entry) => {
      ensure(Number.isSafeInteger(entry.amount) && ['event','seizure'].includes(entry.source), '期内流水来源或金额有误');
      return net + entry.amount;
    }, 0);
    ensure(adjustment === (b.eventAdjustment ?? 0), '事件流水与现金调整不符');
  }
  for (const entry of b.tagCashLogs ?? []) ensure(entry.source === 'tag' && Number.isSafeInteger(entry.amount) && entry.amount < 0, '期初追缴流水有误');
  ensure(sum(Object.values(b.due)) === b.payableTotal && sum(Object.values(b.paid)) === b.plannedPayment,'支出明细与总账不符');
  if (b.expenses.fieldAllowance !== undefined && b.expenses.worklineMaterials !== undefined) {
    ensure(b.expenses.fieldAllowance + b.expenses.worklineMaterials === sum(Object.values(b.expenses.worklines)),'各线食宿路费与物料合计不符');
  }
  ensure(b.openingCash + sum(Object.values(b.income).map(v => v ?? 0)) === b.plannedPayment + b.projectedClosingCash && count(b.projectedClosingCash + (b.eventAdjustment ?? 0)) === s.resources.funds,'现金账不平');
  ensure(b.openingDebt + b.newDebt === b.closingDebt + b.debtRepaid && b.closingDebt === sum(f.obligations.map(x => x.amount)),'未偿账款不平');
  ensure(b.payableTotal === b.plannedPayment + b.unpaidObligations + b.lostServices,'履约缺口不符');
  for (const [k,due] of Object.entries(b.due)) {
    bounded(b.paidRatio[k],1); ensure(b.paid[k] <= due && b.paidRatio[k] === (due ? b.paid[k] / due : 1),'付款比例与实付不符');
  }
}
export function assertEventUniqueness(s: V4State) {
  unique([...s.eventInstances.map(x => x.id),...s.resolvedInstanceIds]); unique(s.activeEventIds);
  const open = new Set(s.eventInstances.map(x => x.eventId));
  ensure(open.size === s.activeEventIds.length && s.activeEventIds.every(id => open.has(id)), '急件索引与来件不符');
  for (const x of s.eventInstances) {
    ensure(count(x.expiresAtHour) > count(x.openedAtHour),'急件期限倒置');
    ensure(eventCatalog.get(x.eventId)?.phase === s.phase, '急件跨阶段残留');
  }
  unique(s.delayedTags.map(t => t.id)); unique(s.parliament.notices.map(x => x.id)); unique((s.causalRecords ?? []).map(r => r.id));
}
export function assertNetworkIntegrity(s: V4State) {
  const net = s.strategicNetwork;
  ensure(net.nodes.length === regions.length * services.length,'地区服务档案不全');
  unique(net.nodes.map(n => n.regionId + ':' + n.serviceId)); unique(net.campaigns.map(c => c.id));
  ensure(sum(net.nodes.map(n => n.workforce)) === s.nationalScale.strategicWorkforce,'行业人力登记不符');
  for (const n of net.nodes) {
    ensure(regions.includes(n.regionId) && services.includes(n.serviceId) && count(n.organizedParticipants) <= n.workforce && n.serviceDemand > 0,'行业登记有误');
    const rated=balance.network.bufferDays[services.indexOf(n.serviceId)];
    const storage=net.materials&&['power_cloud','gig_delivery'].includes(n.serviceId)?Math.max(2,rated):rated;
    bounded(n.inventoryDays,storage+1e-8);
    for (const x of [n.serviceCapacity,n.institutionalTrust,n.disruption,n.recoveryProgress]) bounded(x);
  }
  for (const id of services) bounded(net.serviceLevels[id],1);
  if(net.transit)ensure(net.transit.length===net.nodes.length&&net.transit.every(v=>v>=0&&Number.isFinite(v)),'在途货物不符');
  for(const r of net.materials??[])ensure([r.opening,r.arrivals,r.used,r.closing,r.inTransit].every(n=>n>=0)&&Math.abs(r.opening+r.arrivals-r.used-r.closing)<1e-7,'实物过账不平');
  const reg=s.organization.serviceRegister;
  if(reg){
    count(reg.members);count(reg.newcomers);count(reg.helpers);
    ensure(reg.newcomers<=reg.members,'轮班预备登记超出党员登记');
    count(reg.verificationBacklog??0);
    if(reg.lastSyncedHour!==undefined)ensure(count(reg.lastSyncedHour)<=s.clock.elapsedHours,'轮班登记同步时点越界');
    if(reg.attendance)ensure(Object.values(reg.attendance).every(x=>Number.isFinite(x)&&x>=0),'出勤核验不符');
  }
  for(const f of Object.values(s.parliament.factions)){
    if(f.attitudeTowardUs!==undefined)ensure(Number.isFinite(f.attitudeTowardUs)&&f.attitudeTowardUs>=-100&&f.attitudeTowardUs<=100,'派别态度越界');
  }
  if(s.cyber){
    for(const k of ['scadaSovereignty','clearingAutonomy','counterDisinfoResilience','digitalAuditCoverage'] as const){
      const v=s.cyber[k];
      if(v!==undefined)bounded(v,100);
    }
    if(s.cyber.testedPipeline!==undefined)bounded(s.cyber.testedPipeline,1);
    if(s.cyber.auditQueue!==undefined)ensure(Number.isFinite(s.cyber.auditQueue)&&s.cyber.auditQueue>=0,'数字审计积压无效');
  }
  const b=s.finance.stateBudget;
  if(b){
    for(const n of [b.cash,b.debt,b.bonds,b.principal,...Object.values(b.receipts),...Object.values(b.spending)])count(n);
    ensure(b.spending.party===s.lastBudget?.income.publicAppropriation&&b.income===sum(Object.values(b.receipts))&&
      b.expenses===sum(Object.values(b.spending))&&b.opening+b.income+b.bonds===b.cash+b.expenses+b.principal&&
      b.debt===b.openingDebt+b.bonds-b.principal,'公共预算或对拨未闭合');
  }
  for (const c of net.campaigns) { hours(c.plannedDurationHours); bounded(c.completedWorkHours,hours(c.requiredWorkHours)); }
}
export function assertPhaseConsistency(s:V4State){
  checkStageClock(s,domains);
  const q = s.p2;
  const elapsed = count(q.consolidationHours ?? q.consolidationTurnsSurvived * MONTH);
  ensure(count(q.consolidationTurnsSurvived) === Math.floor(elapsed / MONTH), '巩固月份与累计时长不符');
  if (s.phase === 1) {
    ensure(!elapsed && q.takeoverTurn === null, '接管前已有巩固记录');
  } else {
    ensure(!!q.takeoverTurn && count(q.takeoverTurn) <= s.turn, '接管期号有误');
    // 旧版直接接管的存档没有交接轮次，沿用迁移时保留的历史时长。
    if (s.climax) {
      const transfer = s.climax.startedAtHour + s.climax.round * STAGE_HOURS.act3b;
      ensure(s.clock.stageEnteredAtHour === transfer && elapsed === s.clock.elapsedHours - transfer, '交接时刻与巩固时长不符');
      ensure(q.targetHours === balance.climax.consolidationMonths * MONTH &&
        q.consolidationTargetTurns === balance.climax.consolidationMonths, '巩固期限有误');
    }
  }
}
// 仅在已完成整期提交的快照上调用。各子模块在提交前可以暂时处于不同结转时刻。
export class InvariantError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'InvariantError';
  }
}
export function assertAllInvariants(s: V4State, previous?: SimulationClock) {
  try {
    assertFiniteNumbers(s);
    for (const n of [s.seed, s.rngState, ...(s.randomStreams ? streamNames.map(k => s.randomStreams![k]) : [])]) {
      ensure(count(n) <= 0xffffffff, '随机流游标越界');
    }
    assertPopulationConservation(s);
    assertMembershipConservation(s);
    assertWorkforceReservations(s);
    assertProfessionalRoster(s);
    assertFinancialLedger(s);
    assertClockMonotonicity(s, previous);
    assertEventUniqueness(s);
    assertNetworkIntegrity(s);
    assertPhaseConsistency(s);
  } catch (error) {
    throw new InvariantError(error);
  }
}

// 只接受新局底稿。旧档须按其真实历史迁移，不能再领取启动储备。
export function createCheckedV4State(base: SimulationState, country: CountryTemplate): V4State {
  if (base.schemaVersion === 4 || base.organization || base.finance || base.turn !== 1 || base.history.length || base.ending || base.phase !== 1 || base.countryId !== country.id || !base.cadreRoster || base.cadreRoster.length<4 || base.cadreRoster.length>32) throw new Error('本次登记只适用于新建名册');
  const draft = structuredClone(base), scale = { ...country.nationalScale };
  const roster = structuredClone(base.cadreRoster);
  const central = count(base.resources.cadres);
  roster.forEach((c,i) => Object.assign(c,{ status:i < central ? 'active' : 'hiding', onReserve:i >= central, assignedWorkline:null }));
  const organization = createOrganization(country,central);
  const clock = createClock(base.act === 3 ? 'act3a' : base.act === 2 ? 'act2' : 'act1');
  const state: V4State = { ...draft, schemaVersion:4, enemyOps:{sealedPressChannels:{},publicAccountBanUntilHour:0,provocateurDepth:0,recentActions:[]}, nationalScale:scale, clock, organization, cadreRoster:roster,
    finance:createFinance(), parliament:createParliament(draft,organization,scale), strategicNetwork:createStrategicNetwork(draft,scale,0),
    causalRecords:[], resolvedInstanceIds:[], eventInstances:base.activeEventIds.map(eventId => {
      const event = eventCatalog.get(eventId); if (!event) throw new Error('急件档号未登记');
      return { id:'opening:' + eventId,eventId,openedAtHour:0,expiresAtHour:event.durationHours ?? STAGE_HOURS[clock.stage] };
    }) };
  state.resources.funds = count(country.initialOrg.startingCash); syncOrganization(state);
  assertAllInvariants(state); return state;
}
