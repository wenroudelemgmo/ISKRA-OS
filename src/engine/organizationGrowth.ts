import balance from '../../data/balance/v4_balance.json';
import type { CountryTemplate, OrganizationState, TrainingCohort, V4State, LineEffort } from '../../data/schema/data_contract';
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
  const targets = { members: Math.ceil(cfg.referenceMembers * scale), helpers: Math.ceil(cfg.referenceHelpers * scale), staff: Math.ceil(cfg.referenceStaff * scale) };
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
// 区域轮班站能承接的名册。由支部留守人员承担其余工作，晚期不按全党人数报价。
export function rotationBase(s:V4State) {
  const o=s.organization, members=totalMembers(o)-professionals(o);
  const radius=(s.nationalScale.adultPopulation/cfg.referenceAdults)**.32;
  const slots=(n:number,k:number)=>Math.round(k*radius*-Math.expm1(-n/(k*radius)));
  const eligible=slots(members,4700);
  return {members:eligible,newcomers:Math.floor(eligible*newcomers(o)/Math.max(1,members)),helpers:slots(o.helpers,48000)};
}
import {phase2GovernanceEffort} from './stanceSystem';
import {promote} from './cadreRoster';
import {availableWorkforce} from './workforcePlanner';
import {modifiers} from './policyModifiers';
import {MONTH} from './simulationClock';
export function graduate(s:V4State,end:number,length:number,credit:number){
  const o=s.organization;
  o.training = o.training.filter(c => {
    c.creditedHours += Math.min(length, Math.max(0, end - c.startedAtHour)) * credit;
    const required = DAY * (c.track === 'professional' ? cfg.professionalDays : cfg.branchDays);
    if (c.creditedHours < required) return true;
    if (c.track === 'professional') promote(s,c.count);
    else { o.veterans -= c.count; o.branchLeaders += c.count; }
    return false;
  });
  const before=newcomers(o),r=o.serviceRegister;
  o.newcomers = o.newcomers.filter(c => { if (c.eligibleAtHour > end) return true; o.veterans += c.count; return false; });
  if(r&&before){
    const promoted=before-newcomers(o);
    r.newcomers-=Math.min(promoted,r.newcomers,Math.round(promoted*r.newcomers/before));
    if(r.attendance)r.attendance.newcomers*=1-promoted/before;
  }
}
function synchronize(s:V4State,w:LineEffort,end:number,added:number,lost:number,priorHelpers:number){
  const o=s.organization,r=o.serviceRegister,d=s.demographics;
  if(!r||!d)return;
  const dt=(end-(r.lastSyncedHour??o.lastUpdatedHour))/MONTH;
  if(dt<=0)return;
  const policy=modifiers(s),audit=cap(w.intel_audit_discipline), aid=cap(w.peripheral_mutual_aid);
  const fresh=newcomers(o), mature=o.branchLeaders+o.veterans;
  const regular=Math.min(mature,r.members-r.newcomers);
  r.newcomers=Math.min(fresh,r.newcomers);
  r.members=regular+r.newcomers;
  r.helpers=Math.min(o.helpers,Math.round(r.helpers*(1-cap(lost/Math.max(1,priorHelpers)))));
  const queue=(r.verificationBacklog??0)+added;
  const cells=cap(cellCapacityMembers(o)/Math.max(1,mature+fresh));
  const throughput=(o.branchLeaders+Math.sqrt(mature))*(.3+.7*cells)*(.4+.6*o.regionalCoverage);
  const surge=cap((w.city_supply_defense-.8)*2);
  const verified=Math.floor(dt*throughput*(8+30*audit+12*aid)*(1-.35*surge));
  const missing=mature+fresh-r.members;
  const n=Math.min(missing,Math.ceil(verified*(.12+.08*audit)));
  const helpers=Math.min(o.helpers-r.helpers,verified-n);
  r.newcomers+=Math.round(n*(fresh-r.newcomers)/Math.max(1,missing));
  r.members+=n;r.helpers+=helpers;
  r.verificationBacklog=Math.max(0,queue-verified);
  r.lastSyncedHour=end;
  const overload=r.verificationBacklog/(r.verificationBacklog+Math.max(1,throughput*110));
  s.p1.intelAccuracy=score(s.p1.intelAccuracy+dt*(8*(1-policy.errors)-6*overload));
  s.p2.cadreCorruption=score(s.p2.cadreCorruption+dt*1.8*overload*(1-.65*audit)*policy.infiltration);
  const burden=Math.log(d.cpiIndex/d.realWageIndex)+(s.p1.inflationRate??0)/180+(100-s.p2.cityMaintenance)/120;
  const response=.43*(o.regionalCoverage-.5)+.45*(s.p1.partyUnity/100-.6)-1.1*s.p1.fatigue/100-.58*burden;
  const span=(x:number,base:number,rate:number)=>base*Math.expm1(.8*Math.log1p(x/base))/.8/(1+(1/rate-1)*Math.exp(-response));
  const blend=-Math.expm1(-dt/2.4),a=r.attendance!;
  const traineesOut=trainees(o,'professional')+trainees(o,'branch');
  const provisional=span(r.newcomers,5000,cfg.attendance.newcomers);
  a.members+=blend*(span(Math.max(0,r.members-r.newcomers-traineesOut),6000,cfg.attendance.members)+provisional-a.members);
  a.helpers+=blend*(span(r.helpers,65000,cfg.attendance.helpers)-a.helpers);
  a.newcomers+=blend*(provisional-a.newcomers);
  const q=s.finance.confirmedContributors;
  const ability=cap(d.realWageIndex*(d.formal+.72*d.informal)/d.laborForce);
  if(q)for(const k of ['members','helpers'] as const)
    q[k]=Math.min(r[k],Math.round(q[k]+(r[k]*ability-q[k])*-Math.expm1(-dt/3)));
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
  const publicParty=s.phase===2, governance=phase2GovernanceEffort(w);
  for (const step of naturalSteps(o.lastUpdatedHour,dt)) {
    const days = step.length / DAY, m = totalMembers(o),priorHelpers=o.helpers;
    const register=o.serviceRegister;
    if(publicParty&&register&&!register.attendance){
      const {members,helpers}=availableWorkforce(s);
      register.attendance={members,helpers,newcomers:Math.floor(register.newcomers*cfg.attendance.newcomers)};
    }
    const lost = flow(o,'exit',o.helpers * -Math.expm1(-(cfg.exitBase + cfg.exitFatigue * fatigue ** 2 + cfg.exitUnpaid * gap) * (1 - .25 * cap(relief)) * days),o.helpers);
    o.helpers -= lost; arena.nonaligned += lost; exits += lost;
    // 已覆盖人口不再重复触达。接近支持者上限时，日净增连续趋零。
    const adults=s.nationalScale.adultPopulation;
    const publicReach=adults*.009*(.5+.5*effort);
    const headroom = Math.max(0, (publicParty?Math.floor(publicReach):capacity) - o.helpers);
    const reach = contacts * headroom / Math.max(1,capacity) * saturation(o.helpers,targets.helpers,cfg.helperSaturation);
    // Registration/contact throughput, not compound interest on every existing helper.
    const contactBase = Math.min(o.helpers+2*m, serviceRadius*cfg.contactDeskCapacity + 2*Math.min(m,serviceRadius*cfg.memberDeskCapacity));
    const incoming = flow(o,'outreach',publicParty ? headroom*-Math.expm1(-.008*days*effort) : contactBase * Math.expm1(reach * days),Math.min(arena.nonaligned, headroom));
    const matureLeaders = Math.max(0, o.branchLeaders - trainees(o,'professional'));
    const review = flow(o,'review', matureLeaders * cfg.reviewPerLeaderDay * days * (.35 + .65 * cap(work.intel_audit_discipline)),o.helpers);
    // review 已按在岗人数、实付工作和小时尾数累计；再用期初整数上限会吞掉短班结转的名额。
    const cellRoom = Math.max(0, cellCapacityMembers(o) - (m - professionals(o) - o.branchLeaders));
    const overload = Math.max(0,m / (serviceRadius*cfg.memberDeskCapacity)-1);
    const conversion = joinRate * saturation(m,targets.members,cfg.memberSaturation) / (1+overload**1.4);
    // 公开登记由工厂和乡村支部共同承接，复核岗位受实付、出勤和群众监督约束。
    const scrutiny=cap(.6*w.intel_audit_discipline+.4*governance.strategic_retreat);
    const applications=Math.max(0,adults*.0031-m)*-Math.expm1(-days*.0036*effort*(1-gap));
    const publicReview=Math.floor(days*(matureLeaders+adults*.000006*effort)*(.32+.48*scrutiny));
    const intake = publicParty
      ? flow(o,'join',applications,Math.min(o.helpers,publicReview))
      : flow(o,'join',m * Math.expm1(conversion * days), Math.min(o.helpers, review, cellRoom, Math.max(0,Math.floor(capacity / 2) - m)));
    arena.nonaligned -= incoming; o.helpers += incoming - intake; recruited += incoming; joined += intake;
    if (intake) {
      o.newcomers.push({ count: intake, eligibleAtHour: step.end + cfg.observationDays * DAY });
      if(publicParty){
        const surge=cap(intake/Math.max(1,m)*5);
        const infiltration=(1-scrutiny)*(.18+.65*surge);
        p.partyPurity=dilutedQuality(p.partyPurity,m,intake,score(92-72*infiltration));
        s.p2.cadreCorruption=score(s.p2.cadreCorruption+infiltration*surge*days/10);
      }else p.partyPurity = dilutedQuality(p.partyPurity,m,intake,Math.min(p.partyPurity,cfg.newQuality + 12 * cap(work.intel_audit_discipline)));
    }
    const quality = cap(work.intel_audit_discipline) * cap(p.partyUnity / 70) * (1 - gap);
    p.partyPurity = score(p.partyPurity + (100 - p.partyPurity) * -Math.expm1(-cfg.qualityRecovery * quality * days));
    graduate(s,step.end,step.length,cap(paidTraining) * cap(p.partyUnity / 60) * cap(work.intel_audit_discipline * 2));
    if(publicParty){
      // 从已过观察期且未在训的老党员中补充兼职支书，不增加人口。
      const needs=Math.max(0,Math.ceil(totalMembers(o)/cfg.membersPerCell)-o.branchLeaders);
      const seats=Math.min(Math.max(0,o.veterans-trainees(o,'branch')),needs,Math.floor(days*effort*adults/3000000));
      o.veterans-=seats;
      o.branchLeaders+=seats;
    }
    if(publicParty)synchronize(s,w,step.end,incoming+intake,lost+intake,priorHelpers);
    o.lastUpdatedHour = step.end;
  }
  syncOrganization(s);
  return { joined, exits, recruited };
}
