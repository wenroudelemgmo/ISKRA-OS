import type { CompiledEventDef, DelayedTag, EventTriggerCondition, SimulationState } from '../../data/schema/data_contract';
import {currentClaimsHold} from './worldPremises';
import { clamp } from './politicalEconomy';
import { changeCadres } from './cadreRoster';
import { meshCoverage } from './cyberSurveillance';

export function eventAllowed(s: SimulationState, e: CompiledEventDef) {
  if (!currentClaimsHold(s,e.id)) return false;
  if (e.countryFilter && !e.countryFilter.includes(s.countryId)) return false;
  const flags = s.storyFlags ?? {};
  return (e.requireFlags ?? []).every(condition => {
    const negative = condition.startsWith('!');
    const key = negative ? condition.slice(1) : condition;
    const set = Object.hasOwn(flags,key) && Boolean(flags[key]);
    return negative ? !set : set;
  });
}
import { groupIds } from './classMatrix';
import { POP_GROUP_META } from './metadata';

import { eventCatalog, stageAllowsEvent, isNightServiceEvent, nightDomain } from './eventDeployment';
import type {V4State} from '../../data/schema/data_contract';
import {draw} from './prng';
import {QUARTER, MONTH, DAY, stepHours} from './simulationClock';
import {adjustPopulation} from './cadreRoster';
import {controlWeights} from './politicalEconomy';
import {nationalStock} from './strategicNetwork';
import {policyIds, type PolicyId} from './policyModifiers';
export const events=[...eventCatalog.values()];
export const eventById=eventCatalog;
const eventsByPhaseAct = new Map<string, CompiledEventDef[]>();
const milestoneEventsByPhaseAct = new Map<string, CompiledEventDef[]>();
const isMilestoneClause = (t: EventTriggerCondition) => t.op === '==' && (t.metric === 'turn' || t.metric === 'consolidationTurnsSurvived');
for (const e of events) {
  const hasMilestone = e.triggers.some(isMilestoneClause);
  for (let act = e.minAct; act <= e.maxAct; act++) {
    const key = `${e.phase}:${act}`;
    let bucket = eventsByPhaseAct.get(key);
    if (!bucket) { bucket = []; eventsByPhaseAct.set(key, bucket); }
    bucket.push(e);
    if (hasMilestone) {
      let mBucket = milestoneEventsByPhaseAct.get(key);
      if (!mBucket) { mBucket = []; milestoneEventsByPhaseAct.set(key, mBucket); }
      mBucket.push(e);
    }
  }
}
const policyIdSet = new Set<string>(policyIds);
export function metric(s:SimulationState,key:string):number{
  if(key.startsWith('story.'))return Number(Boolean(s.storyFlags?.[key.slice(6)]));
  if(key==='turn'&&s.clock)return 1+Math.floor(s.clock.elapsedHours/QUARTER);
  if(key==='funds'&&s.schemaVersion===4&&s.nationalScale){
    const W=Math.max(100,Math.round(s.nationalScale.medianMonthlyIncome));
    return Math.max(0,s.resources.funds-(s.finance?.restrictedCash??0))/W;
  }
  if(key==='exposureHeat'){
    const active=(s.cadreRoster??[]).filter(c=>c.status==='active');
    return active.length?active.reduce((a,c)=>a+c.exposureHeat,0)/active.length:0;
  }
  if(key==='avgCadreLoyalty'){
    const active=(s.cadreRoster??[]).filter(c=>c.status==='active');
    return active.length?active.reduce((a,c)=>a+c.loyalty,0)/active.length:0;
  }
  if(key==='regionMinHealth'){
    const list=s.regions??[];
    return list.length?Math.min(...list.map(r=>r.supplyHealth)):100;
  }
  if(key==='verificationBacklog')return s.organization?.serviceRegister?.verificationBacklog??0;
  if(key==='treasuryOperatingGap'){
    const b=s.finance?.stateBudget;
    return s.phase===2&&b?Math.max(0,(b.expenses-b.income)/Math.max(1,b.expenses)*100):0;
  }
  if(key==='treasuryLiquidMonths'){
    const b=s.finance?.stateBudget;
    return s.phase===2&&b?b.cash/Math.max(1,b.expenses):0;
  }
  if(key==='treasuryDebtRatio'){
    const b=s.finance?.stateBudget;
    return s.phase===2&&b?b.debt/Math.max(1,b.income*12)*100:0;
  }
  if(key==='bufferFoodMonths'||key==='bufferEnergyMonths'||key==='bufferIndustryMonths'){
    const idx=key==='bufferFoodMonths'?0:key==='bufferEnergyMonths'?1:2;
    const d=s.demographics;
    if(!d?.buffers?.[idx])return 0;
    return s.schemaVersion===4&&s.strategicNetwork?nationalStock(s as V4State,idx)/100:d.buffers[idx].bufferMonths;
  }
  if(key==='publicOwnershipShare'||key==='coopOwnershipShare'||key==='privateOwnershipShare'){
    const [pub,coop,priv]=s.schemaVersion===4?controlWeights(s as V4State):[0,0,1];
    return Math.round(1e8*(key==='publicOwnershipShare'?pub:key==='coopOwnershipShare'?coop:priv))/1e6;
  }
  if(key==='expropriationProgress')return Math.round(1e8*(s.demographics?.expropriationProgress??0))/1e6;
  if(key==='coopProgress')return Math.round(1e8*(s.demographics?.coopProgress??0))/1e6;
  if(key==='realWageIndex')return Math.round(1e8*(s.demographics?.realWageIndex??1))/1e6;
  if(key==='cpiIndex')return Math.round(1e8*(s.demographics?.cpiIndex??1))/1e6;
  if(key==='informalShare'){
    const d=s.demographics;
    return d&&d.laborForce>0?Math.round(1e8*d.informal/d.laborForce)/1e6:0;
  }
  if(key==='scadaSovereignty'||key==='clearingAutonomy'||key==='counterDisinfoResilience'||key==='digitalAuditCoverage'||key==='auditQueue'){
    const val=s.cyber?Reflect.get(s.cyber,key):undefined;
    return typeof val==='number'?val:0;
  }
  if(key.startsWith('policyMaturity_')){
    const pid=key.slice('policyMaturity_'.length);
    if(policyIdSet.has(pid))return Math.round(1e8*((s as V4State).policies?.entries[pid as PolicyId]?.m??0))/1e6;
  }
  for (const source of [s.p1, s.p2, s.params, s.resources, s.international??{}, s.parliament??{}, ...(s.enemyOps ? [s.enemyOps] : []), ...(s.cyber ? [s.cyber] : []), s]) {
    const n: unknown = Reflect.get(source, key);
    if (typeof n === 'number') return n;
  }
  throw new Error('事件指标未注册：' + key);
}
function matches(s: SimulationState, t: EventTriggerCondition) {
  const n = metric(s, t.metric);
  switch (t.op) {
    case '>=': return n >= t.value;
    case '<=': return n <= t.value;
    case '>': return n > t.value;
    case '<': return n < t.value;
    case '==': return n === t.value;
  }
}
import type { DispatchTrack } from '../../data/schema/data_contract';
import { classifyEventTrack } from './eventDeployment';
export { classifyEventTrack };
export const trackLabels: Record<DispatchTrack,string> = {parliament:'议会法案与党派交锋',crackdown:'统治阶级专政反扑',policy:'党内路线与组织决策',crisis:'社会危机与群众运动'};
export function eventCooldownHours(e: CompiledEventDef, dt: number) {
  // P2 used monthly steps before v13. Its historical cooling duration must not triple
  // simply because the next visible decision spans one quarter.
  const period = e.phase === 2 ? MONTH : dt;
  const turns = period === 3*DAY ? Math.max(3,Math.ceil(e.cooldownTurns/2)) : Math.max(5,e.cooldownTurns);
  return Math.max(e.cooldownHours ?? 0, period * turns);
}
// Calendar equality uses natural time, not the number of player clicks.
const milestoneClause = isMilestoneClause;
function crossedMilestone(s:V4State,t:EventTriggerCondition) {
  if(!milestoneClause(t)) return false;
  const previous = Math.max(0,s.clock.elapsedHours-s.clock.lastStepHours);
  const now = metric(s,t.metric);
  const before = t.metric==='turn' ? 1+Math.floor(previous/QUARTER) :
    Math.floor(Math.max(0,previous-s.clock.stageEnteredAtHour)/MONTH);
  return now===t.value || (before<t.value && now>=t.value);
}
function milestoneKnown(s:V4State,e:CompiledEventDef) {
  return e.triggers.some(milestoneClause) && Object.hasOwn(s.triggeredEventHistory,e.id);
}
function prerequisites(s:V4State,e:CompiledEventDef) {
  return !s.ending&&stageAllowsEvent(s,e)&&eventAllowed(s,e)&&e.phase===s.phase&&e.minAct<=s.act&&s.act<=e.maxAct;
}
export function rememberEventMilestones(s:V4State) {
  const pending = new Set((s.pendingEventMilestones??[]).filter(id=>{
    const e=eventById.get(id);
    return e && prerequisites(s,e) && !milestoneKnown(s,e);
  }));
  const stageMilestones = milestoneEventsByPhaseAct.get(`${s.phase}:${s.act}`) ?? [];
  for(const e of stageMilestones) {
    if(milestoneKnown(s,e)||!prerequisites(s,e))continue;
    if(e.triggers.every(t=>milestoneClause(t)?crossedMilestone(s,t):matches(s,t)))pending.add(e.id);
  }
  s.pendingEventMilestones=[...pending].sort();
}
// Shared by the live draw and deterministic eligibility-witness tests.
export function dispatchCandidate(s:V4State,e:CompiledEventDef,dt=stepHours(s.clock),activeSet?:Set<string>,pendingSet?:Set<string>){
  if(!prerequisites(s,e)||milestoneKnown(s,e)||(activeSet?activeSet.has(e.id):s.activeEventIds.includes(e.id))||
    s.clock.elapsedHours-(s.triggeredEventHistory[e.id]??-Infinity)<eventCooldownHours(e,dt))return false;
  return e.triggers.every(t=>matches(s,t)||(milestoneClause(t)&&
    ((pendingSet?pendingSet.has(e.id):s.pendingEventMilestones?.includes(e.id))||crossedMilestone(s,t))));
}
import {eventTopic,type Domain} from './eventTopics';
type Ranked={e:CompiledEventDef,rank:number,track:DispatchTrack,limit:number};
const domains:Domain[]=['A','I','S','M','G'];
const counters=()=>({A:0,I:0,S:0,M:0,G:0});
export function fairSeat(s:V4State,band:Ranked[]){
  const track=band[0].track;
  const records=s.dispatchFairness??={};
  const f=records[track]??={deficit:counters(),age:counters(),recent:[] as string[][]};
  const shares=s.demographics?.employmentSectorShares;
  const weight={A:.14+.18*(shares?.agriculture??1/3),I:.14+.18*(shares?.industry??1/3),S:.14+.18*(shares?.services??1/3),M:.2,G:.2};
  const eligible=new Set(band.map(x=>eventTopic(x.e).domain));
  const total=[...eligible].reduce((sum,k)=>sum+weight[k],0);
  for(const k of domains){
    if(!eligible.has(k))f.deficit[k]=f.age[k]=0;
    else f.deficit[k]=.9*f.deficit[k]+weight[k]/total;
  }
  const [winner]=domains.filter(k=>eligible.has(k)).sort((a,b)=>
    Math.max(3,f.age[b])-Math.max(3,f.age[a])||f.deficit[b]-f.deficit[a]);
  for(const k of eligible){
    f.deficit[k]=Math.max(-2,Math.min(2,f.deficit[k]-Number(k===winner)));
    f.age[k]=k===winner?0:f.age[k]+1;
  }
  const adjusted=band.filter(x=>eventTopic(x.e).domain===winner).map(row=>{
    const {tags}=eventTopic(row.e);
    const fatigue=Math.max(0,...f.recent.map(prev=>tags.filter(t=>prev.includes(t)).length/new Set([...tags,...prev]).size));
    return {row,value:row.rank-2*fatigue};
  });
  const best=Math.max(...adjusted.map(x=>x.value));
  const tied=adjusted.filter(x=>x.value===best).sort((a,b)=>a.row.e.id<b.row.e.id?-1:1);
  const {row}=tied[tied.length===1?0:Math.floor(draw(s,'events')*tied.length)];
  f.recent=[eventTopic(row.e).tags,...f.recent.slice(0,2)];
  return row;
}
export function drawEvents(s:V4State){
  const now=s.clock.elapsedHours,dt=stepHours(s.clock);
  if(s.ending)return;
  rememberEventMilestones(s);
  const activeSet = new Set(s.activeEventIds);
  const pendingSet = new Set(s.pendingEventMilestones ?? []);
  const resolvedSet = new Set(s.resolvedInstanceIds);
  const stagePool = eventsByPhaseAct.get(`${s.phase}:${s.act}`) ?? [];
  const candidates=stagePool.filter(e=>dispatchCandidate(s,e,dt,activeSet,pendingSet));
  const openEvent = (e:CompiledEventDef, duration:number) => {
    const id=e.id+'@'+now;
    if(resolvedSet.has(id)||activeSet.has(e.id)) return false;
    s.eventInstances.push({id,eventId:e.id,openedAtHour:now,expiresAtHour:now+duration});
    s.triggeredEventHistory[e.id]=now;s.activeEventIds.push(e.id);activeSet.add(e.id);
    if(pendingSet.has(e.id)){
      pendingSet.delete(e.id);
      s.pendingEventMilestones=s.pendingEventMilestones?.filter(k=>k!==e.id);
    }
    return true;
  };
  if(s.clock.stage==='act3b'){
    const queue=candidates.filter(isNightServiceEvent);
    const covered=new Set(s.eventInstances.map(x=>nightDomain(eventById.get(x.eventId)!)));
    while(s.eventInstances.length<3 && queue.length){
      const fresh=queue.filter(e=>!covered.has(nightDomain(e)));
      const pool=fresh.length?fresh:queue;
      let point=draw(s,'events')*pool.reduce((n,e)=>n+e.weight,0);
      const pick=pool.find(e=>(point-=e.weight)<=0)??pool[0];
      queue.splice(queue.indexOf(pick),1);
      if(openEvent(pick,6))covered.add(nightDomain(pick));
    }
    return;
  }
  const hearing=s.parliament.notices.some(n=>n.atHour>now-s.clock.lastStepHours);
  // Dispatch is a current-state queue, not four appointments. No supported track, no card.
  const p=s.p1, q=s.p2, live=s.phase===2;
  const lack= Math.max(0,...(s.regions??[]).map(r=>100-r.supplyHealth));
  const pressures:Record<DispatchTrack,number>={
    parliament: live?Math.max(q.cadreCorruption,q.postWinRelaxation,100-q.newLaborDiscipline):Math.max(s.parliament.parliamentaryArenaHeat,p.bourgeoisChaos,p.rivalPartyChaos,hearing?60:0),
    crisis:live?Math.max(lack,100-q.cityMaintenance,100-q.specialistUsability):Math.max(p.economicCrisis,p.inflationRate??0,p.fiscalDeficit??0,p.capitalFlight??0,p.spontaneity,.8*lack),
    policy:live?Math.max(q.cadreCorruption,q.postWinRelaxation,100-q.cityMaintenance):Math.max(p.fatigue,p.peripheralCoverage*.7,100-p.partyUnity),
    crackdown:live?q.oldRemnantCounterattack:Math.max(p.policeStingMeter,s.cyber?.surveillanceHeat??0,
      s.enemyOps.recentActions.some(a=>a.atHour===now)?60:0)
  };
  // A monthly service docket does not reopen a whole nationwide crisis every month.
  const peak=Math.max(...Object.values(pressures));
  const maxSlots= live ? (peak>=65?5:4) : Math.min(s.clock.stage==='act1'?4:6,2+Math.floor(peak/22));
  if(s.eventInstances.length>=maxSlots)return;
  const open=Object.fromEntries(Object.keys(pressures).map(k=>[k,s.eventInstances.filter(inst=>classifyEventTrack(eventById.get(inst.eventId)!)===k).length]));
  const score=(e:CompiledEventDef)=>{
    const track=classifyEventTrack(e), heat=pressures[track];
    const clauses=e.triggers.filter(t=>t.metric!=='turn'&&t.metric!=='act'&&!t.metric.startsWith('story.'));
    const scores=clauses.map(t=>{
      const n=metric(s,t.metric), high=t.op==='>='||t.op==='>';
      const old=s.history.at(-2)?.indicators?.[t.metric];
      const change=typeof old==='number'?(high?n-old:old-n):0;
      return Math.min(10,Math.abs(n-t.value)/5)+Math.min(6, Math.max(0,change));
    });
    const follow=(e.requireFlags??[]).some(f=>!f.startsWith('!'));
    let cardDrive=0;
    if(live){
      for(const t of clauses){
        if(t.metric==='oldRemnantCounterattack')cardDrive=Math.max(cardDrive,q.oldRemnantCounterattack);
        else if(t.metric==='consolidationTurnsSurvived')cardDrive=Math.max(cardDrive,t.op==='=='?68:26);
        else if(t.metric==='specialistSabotageRisk')cardDrive=Math.max(cardDrive,q.specialistSabotageRisk);
        else if(t.metric==='specialistUsability')cardDrive=Math.max(cardDrive,100-q.specialistUsability);
        else if(t.metric==='newLaborDiscipline')cardDrive=Math.max(cardDrive,100-q.newLaborDiscipline);
        else if(t.metric==='internationalProletariatSupport'||t.metric==='monopolyConcentration')cardDrive=Math.max(cardDrive,26);
      }
    }
    // 只给已通过全部世界事实及触发条件的建设议程托底。
    const crisis=clauses.some(t=>
      (['cityMaintenance','specialistUsability','newLaborDiscipline','partyPurity'].includes(t.metric)&&t.op.startsWith('<'))||
      (['oldRemnantCounterattack','specialistSabotageRisk','cadreCorruption','postWinRelaxation'].includes(t.metric)&&t.op.startsWith('>')));
    const agenda=live&&(!crisis||follow);
    const pressure=Math.max(heat,follow?48:0,cardDrive,agenda?36:0);
    const limit=Math.max(agenda?2:0,pressure<24?0:pressure<53?1:pressure<76?2:3);
    const seen=Object.hasOwn(s.triggeredEventHistory,e.id);
    return {e,track,limit,rank:pressure+(scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:0)
       +Math.min(5,e.weight*.22)+(follow?12:0)-(seen?11:0)};
  };
  const ranked=candidates.map(score).sort((a,b)=>b.rank-a.rank||a.e.id.localeCompare(b.e.id));
  // A three-day tick is not a month. Distinguish NEW arrivals from the concurrent docket cap.
  const arrivalBudget=dt<=3*DAY ? (peak<45?1:peak<60?2:peak<75?3:peak<85?4:5) : maxSlots;
  let slots=Math.min(arrivalBudget,Math.max(0,maxSlots-s.eventInstances.length));
  const resolved=new Set(s.resolvedInstanceIds);
  const available=ranked.filter(x=>!resolved.has(x.e.id+'@'+now));
  while(slots>0){
    const eligible=available.filter(x=>open[x.track]<x.limit);
    const diverse=live?eligible.filter(x=>!open[x.track]):[];
    const pool=diverse.length?diverse:eligible;
    const top=pool[0];
    if(!top)break;
    const milestone=(x:Ranked)=>x.e.triggers.some(t=>t.op==='=='&&['turn','consolidationTurnsSurvived'].includes(t.metric));
    const row=fairSeat(s,pool.filter(x=>x.track===top.track&&open[x.track]<x.limit&&x.rank>=top.rank-4&&milestone(x)===milestone(top)));
    const {e,track}=row;
    available.splice(available.indexOf(row),1);
    if(openEvent(e,Math.min(dt,e.durationHours??dt))){slots--;open[track]++;}
  }
}

type Payload = DelayedTag['payloadType'];
const labels: Record<Payload, string> = {
  police_sting: '警方收网，联络点失联', frozen_dirty_money: '经费遭追缴冻结', foreign_agent_scandal: '外援账本曝光',
  insider_leak: '内部名单外泄', small_owner_panic: '沿街商户联名求援', reformist_trap_backfire: '圆桌承诺落空',
  expert_sabotage: '技术部门集体拖延', grain_hoarding: '粮仓闭门惜售',
};
export function plant(s: SimulationState, payloadType: Payload, severity = 50, delay = 2 + Math.floor(draw(s,'obligations') * 2)) {
  const period=s.clock ? (s.phase===2?MONTH:stepHours(s.clock)) : QUARTER;
  let idx = s.delayedTags.length;
  let id = [s.turn, payloadType, idx].join('-');
  while (s.delayedTags.some(t => t.id === id)) {
    idx++;
    id = [s.turn, payloadType, idx].join('-');
  }
  s.delayedTags.push({id,payloadType,label:labels[payloadType],sourceTurn:s.turn,
    dueAtHour:(s.clock?.elapsedHours??0)+delay*period,turnsRemaining:delay,severity:clamp(severity,1)});
}
export function settleTags(s:V4State){
  const {p1:p,resources:r,p2:q}=s, due:string[]=[];
  s.delayedTags=s.delayedTags.filter(t=>{
    if(t.dueAtHour===undefined)throw new Error('延迟事项缺少日期');
    if(t.dueAtHour>s.clock.elapsedHours)return true;
    due.push(t.label);
    const role=t.payloadType==='grain_hoarding'?'rural_granary':t.payloadType==='expert_sabotage'?'heavy_energy':null;
    if(role&&s.phase===2)for(const n of s.strategicNetwork.nodes)if(n.regionId===role)n.serviceCapacity=clamp(n.serviceCapacity-.45*t.severity);
    const f = t.severity / 50, loss = f * (1 - 0.008 * p.undergroundResilience);
    switch (t.payloadType) {
      case 'police_sting': case 'insider_leak': {
        const lost = Math.ceil(3 * loss);
        s.lostContactCount = (s.lostContactCount ?? 0) + lost;
        adjustPopulation(s,'members',-2*lost);
        changeCadres(s, -Math.floor(loss));
        p.undergroundResilience = clamp(p.undergroundResilience - 12 * loss * (1 - 0.25 * meshCoverage(s)));
        p.legalPresence = clamp(p.legalPresence - 20 * f);
        p.partyUnity = clamp(p.partyUnity - loss * (5 + p.legalBaggage / 5));
        break;
      }
      case 'frozen_dirty_money': {
        const shield=1-.28*p.preparedness.intel_audit_discipline/100;
        const W=Math.max(100,Math.round(s.nationalScale?.medianMonthlyIncome??4600));
        r.funds = Math.max(s.finance.restrictedCash, r.funds - Math.round(85 * 0.25 * W * f * shield));
        p.policeStingMeter = clamp(p.policeStingMeter + 21 * f * shield); break;
      }
      case 'foreign_agent_scandal': case 'small_owner_panic':
        for (const id of groupIds) {
          const g = s.popGroups[id];
          const cost = t.payloadType === 'foreign_agent_scandal' ? g.ideology.nationalist * 0.8 :
            POP_GROUP_META[id].classCategory === 'petty_bourgeoisie' ? 14 : 0;
          g.support = clamp(g.support - f * cost, -100);
        }
        p.enemyPanicUnity = clamp(p.enemyPanicUnity + 10 * f); break;
      case 'reformist_trap_backfire':
        p.rhetoricHypocrisy = clamp(p.rhetoricHypocrisy + 15 * f);
        p.partyPurity = clamp(p.partyPurity - 8 * f); break;
      case 'expert_sabotage': q.specialistUsability = clamp(q.specialistUsability - 18 * f);
        break;
      case 'grain_hoarding':
        q.oldRemnantCounterattack = clamp(q.oldRemnantCounterattack + 7 * f); break;
    }
    return false;
  });
  return due;
}
