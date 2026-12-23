import balance from '../../data/balance/v4_balance.json';
import type { CountryTemplate, OrganizationState, SimulationState, TrainingCohort, V4State, LineEffort } from '../../data/schema/data_contract';
import { cap, count, DAY, naturalSteps, score } from './simulationClock';
const cfg = balance.organization;
export const trainees = (o: OrganizationState, track: TrainingCohort['track']) => o.training.reduce((n,c) => n + (c.track === track ? c.count : 0), 0);
export const newcomers = (o: OrganizationState) => o.newcomers.reduce((n,c) => n + c.count, 0);
export const cellCapacityMembers = (o: OrganizationState) => o.branchLeaders * cfg.membersPerCell;
export function cellAttendance(o: OrganizationState) {
  const members = o.veterans + newcomers(o);
  const overflow = Math.max(0, members - cellCapacityMembers(o));
  return 1 - .5 * overflow / Math.max(1, members);
}
export function vettingCapacity(o: OrganizationState, dt: number) {
  const free = Math.max(0, o.branchLeaders - trainees(o, 'professional'));
  return Math.floor(free * cfg.reviewPerLeaderDay * (dt / DAY));
}
export const activeProfessionals = (o: OrganizationState) => o.centralActive + o.local.active;
export const professionals = (o: OrganizationState) => activeProfessionals(o) + o.centralUnavailable + o.local.unavailable;
export const totalMembers = (o: OrganizationState) => professionals(o) + o.branchLeaders + o.veterans + newcomers(o);
export function createOrganization(country: CountryTemplate, centralActive = country.initialResources.cadres, now = 0): OrganizationState {
  const r = country.initialOrg;
  if (count(centralActive)>32 || r.members + r.helpers > country.nationalScale.adultPopulation) throw new RangeError('名册与人口不符');
  return { centralActive, centralUnavailable: 0, local: { active: count(r.localStaff), unavailable: 0 },
    branchLeaders: count(r.branchLeaders), veterans: count(r.members - centralActive - r.localStaff - r.branchLeaders),
    newcomers: [], helpers: count(r.helpers), training: [], remainder: { outreach: 0, exit: 0, join: 0, review: 0 },
    lastUpdatedHour: count(now), regionalCoverage: 0.18 };
}
export function syncOrganization(s: V4State) {
  const o = s.organization;
  s.resources.cadres = activeProfessionals(o); s.resources.members = totalMembers(o); s.resources.helpers = o.helpers;
}
export function reconcileCentralRoster(s: V4State) {
  const o = s.organization, active = s.cadreRoster.filter(c => c.status === 'active').length;
  const offline = s.cadreRoster.filter(c => c.status === 'arrested' || (c.status === 'hiding' && !c.onReserve)).length;
  const change = active + offline - o.centralActive - o.centralUnavailable;
  if (change > o.veterans - trainees(o, 'branch')) throw new RangeError('正式名册不足');
  if (change > 0) o.veterans -= change;
  if (change < 0) s.parliament.nonaligned -= change;
  o.centralActive = active; o.centralUnavailable = offline; syncOrganization(s);
}
export function nationalOrgReadiness(s: Pick<V4State, 'organization' | 'nationalScale' | 'p1'>) {
  const o = s.organization, scale = (s.nationalScale.adultPopulation / cfg.referenceAdults) ** cfg.scaleExponent;
  const mature = o.branchLeaders + o.veterans + activeProfessionals(o);
  const targets = { members: Math.ceil(cfg.referenceMembers * scale), helpers: Math.ceil(cfg.referenceHelpers * scale), staff: Math.ceil(cfg.referenceStaff * Math.sqrt(scale)) };
  const components = { members: cap(mature / targets.members), helpers: cap(o.helpers * (1 - s.p1.fatigue / 150) / targets.helpers),
    staff: cap(activeProfessionals(o) / targets.staff), coverage: cap(o.regionalCoverage / cfg.coverageGoal) };
  const readiness = Math.min(...Object.values(components));
  return { targets, components, readiness, ready: readiness >= 1 };
}
export function availablePromotionSeats(s: V4State): number {
  const o = s.organization, training = trainees(o,'professional');
  // Multiple enrollments in a period share the same opening cohort and mentors.
  const enrolled = o.training.reduce((n,c) => n + (c.track === 'professional' && c.startedAtHour === s.clock.elapsedHours ? c.count : 0), 0);
  const leaders = Math.floor((o.branchLeaders - training + enrolled) / cfg.leadersPerSeat) - enrolled;
  const mentors = Math.floor(activeProfessionals(o) / cfg.mentorsPerSeat) - training;
  return Math.max(0, Math.min(leaders, mentors));
}
export function enrollTraining(s: V4State, track: TrainingCohort['track'], requested: number): number {
  if (s.finance.settledThroughHour !== s.clock.elapsedHours || !['branch','professional'].includes(track)) throw new Error('本期排班已经封账或课程不明');
  const o=s.organization, b=trainees(o,'branch'), t=trainees(o,'professional');
  const free = o.branchLeaders - t;
  const slots = track === 'professional' ? availablePromotionSeats(s)
    : Math.min(o.veterans-b,Math.floor(totalMembers(o)*cfg.branchRatio)-b,free-b);
  const n=Math.max(0,Math.min(count(requested),slots));
  if (n) o.training.push({ track, count: n, startedAtHour: s.clock.elapsedHours, creditedHours: 0 });
  return n;
}
function flow(o:OrganizationState,k:keyof OrganizationState['remainder'],x:number,max:number){
  const r=o.remainder,v=Math.max(0,x)+r[k],n=Math.min(count(max),Math.floor(v));
  r[k]=v>=max?0:v-n;
  return n;
}
export function dilutedQuality(quality: number, retained: number, joined: number, intake = cfg.newQuality) {
  const mass = count(retained) + count(joined);
  return mass ? score((quality * retained + intake * joined) / mass) : 0;
}
import {promote} from './cadreRoster';
function graduate(s:V4State,end:number,length:number,credit:number){
  const o=s.organization;
  o.training = o.training.filter(c => {
    c.creditedHours += Math.min(length, Math.max(0, end - c.startedAtHour)) * credit;
    const required = DAY * (c.track === 'professional' ? cfg.professionalDays : cfg.branchDays);
    if (c.creditedHours < required) return true;
    if (c.track === 'professional') promote(s,c.count);
    else { o.veterans -= c.count; o.branchLeaders += c.count; }
    return false;
  });
  o.newcomers = o.newcomers.filter(c => { if (c.eligibleAtHour > end) return true; o.veterans += c.count; return false; });
}
export function advanceOrganization(s: V4State, work: LineEffort, dt: number, paidTraining = 0, unmet = 0, relief = 0) {
  const o=s.organization,p=s.p1,arena=s.parliament,w=work;
  s.lastPromotionNames=[];
  const b=s.lastBudget;
  if(b&&b.startsAtHour===s.clock.elapsedHours&&b.endsAtHour===b.startsAtHour+dt){
    const r=b.paidRatio;
    paidTraining=r.training;
    unmet=Math.max(unmet,1-r.relief,1-r.professionalStaff);
  }else paidTraining=0;
  if (o.lastUpdatedHour !== s.clock.elapsedHours) throw new Error('名册已结转或缺期');
  const fatigue = cap(p.fatigue / 100), crisis = cap(p.economicCrisis / 100), gap = cap(unmet);
  const approval = cap(Object.values(s.popGroups).reduce((n,g) => n + g.popShare * Math.max(0,g.support) / 100,0));
  const effort=cap((w.peripheral_mutual_aid+w.hub_factory_cells+w.rural_outreach+w.political_exposure)/1.95);
  const capacity = Math.floor(s.nationalScale.adultPopulation * cfg.outreachCapacity * approval ** cfg.supportExponent * (.25 + .75 * o.regionalCoverage));
  const contacts = (cfg.outreachBase + cfg.outreachCrisis * crisis ** 2) * effort * (1 - .7 * fatigue);
  const joinRate = (cfg.joinBase + cfg.joinCrisis * crisis ** 2) * effort * (.35 + .65 * approval) * (1 - .65 * fatigue) * cap(p.partyUnity / 70);
  let joined = 0, exits = 0, recruited = 0;
  // 完成基础覆盖后，接触对象逐渐重叠。全国组织目标已按成年人口的幂律缩放。
  const { targets } = nationalOrgReadiness(s);
  const saturation = (size:number,target:number,limit:number) =>
    cap((limit - size / target) / (limit - 1));
  const serviceRadius=(s.nationalScale.adultPopulation/cfg.referenceAdults)**cfg.serviceRadiusExponent;
  for (const step of naturalSteps(o.lastUpdatedHour,dt)) {
    const days = step.length / DAY, m = totalMembers(o);
    const lost = flow(o,'exit',o.helpers * -Math.expm1(-(cfg.exitBase + cfg.exitFatigue * fatigue ** 2 + cfg.exitUnpaid * gap) * (1 - .25 * cap(relief)) * days),o.helpers);
    o.helpers -= lost; arena.nonaligned += lost; exits += lost;
    // 已覆盖人口不再重复触达。接近支持者上限时，日净增连续趋零。
    const headroom = Math.max(0, capacity - o.helpers);
    const reach = contacts * headroom / Math.max(1,capacity) * saturation(o.helpers,targets.helpers,cfg.helperSaturation);
    // Registration/contact throughput, not compound interest on every existing helper.
    const contactBase = Math.min(o.helpers+2*m, serviceRadius*cfg.contactDeskCapacity + 2*Math.min(m,serviceRadius*cfg.memberDeskCapacity));
    const incoming = flow(o,'outreach',contactBase * Math.expm1(reach * days),Math.min(arena.nonaligned, headroom));
    const matureLeaders = Math.max(0, o.branchLeaders - trainees(o,'professional'));
    const review = flow(o,'review', matureLeaders * cfg.reviewPerLeaderDay * days * (.35 + .65 * cap(work.intel_audit_discipline)),o.helpers);
    // review 已按在岗人数、实付工作和小时尾数累计；再用期初整数上限会吞掉短班结转的名额。
    const cellRoom = Math.max(0, cellCapacityMembers(o) - (m - professionals(o) - o.branchLeaders));
    const overload = Math.max(0,m / (serviceRadius*cfg.memberDeskCapacity)-1);
    const conversion = joinRate * saturation(m,targets.members,cfg.memberSaturation) / (1+overload**1.4);
    const intake = flow(o,'join',m * Math.expm1(conversion * days), Math.min(o.helpers, review, cellRoom, Math.max(0,Math.floor(capacity / 2) - m)));
    arena.nonaligned -= incoming; o.helpers += incoming - intake; recruited += incoming; joined += intake;
    if (intake) {
      o.newcomers.push({ count: intake, eligibleAtHour: step.end + cfg.observationDays * DAY });
      p.partyPurity = dilutedQuality(p.partyPurity,m,intake,Math.min(p.partyPurity,cfg.newQuality + 12 * cap(work.intel_audit_discipline)));
    }
    const quality = cap(work.intel_audit_discipline) * cap(p.partyUnity / 70) * (1 - gap);
    p.partyPurity = score(p.partyPurity + (100 - p.partyPurity) * -Math.expm1(-cfg.qualityRecovery * quality * days));
    graduate(s,step.end,step.length,cap(paidTraining) * cap(p.partyUnity / 60) * cap(work.intel_audit_discipline * 2));
    o.lastUpdatedHour = step.end;
  }
  syncOrganization(s);
  return { joined, exits, recruited };
}
