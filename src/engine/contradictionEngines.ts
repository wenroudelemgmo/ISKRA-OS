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

import { eventCatalog } from './eventDeployment';
import type {V4State} from '../../data/schema/data_contract';
import {draw} from './prng';
import {QUARTER, MONTH, DAY, stepHours, probForHours} from './simulationClock';
import {adjustPopulation} from './cadreRoster';
export const events=[...eventCatalog.values()];
export const eventById=eventCatalog;
export function metric(s:SimulationState,key:string):number{
  if(key.startsWith('story.'))return Number(Boolean(s.storyFlags?.[key.slice(6)]));
  if(key==='turn'&&s.clock)return 1+Math.floor(s.clock.elapsedHours/QUARTER);
  if(key==='funds'&&s.schemaVersion===4&&s.nationalScale){
    const W=Math.max(100,Math.round(s.nationalScale.medianMonthlyIncome));
    return Math.max(0,s.resources.funds-(s.finance?.restrictedCash??0))/W;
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
  const turns = dt === 3*DAY ? Math.max(3,Math.ceil(e.cooldownTurns/2)) : Math.max(5,e.cooldownTurns);
  return Math.max(e.cooldownHours ?? 0, dt * turns);
}
export function hearingWeight(e: CompiledEventDef, heat: number, hearing: boolean) {
  return classifyEventTrack(e) === 'parliament' ? 1 + heat / 60 + (hearing ? 6 : 0) : 1;
}
// Shared by the live draw and deterministic eligibility-witness tests (no ranking/jitter here).
export function dispatchCandidate(s:V4State,e:CompiledEventDef,dt=stepHours(s.clock)){
  return !s.ending&&s.clock.stage!=='act3b'&&eventAllowed(s,e)&&e.phase===s.phase&&e.minAct<=s.act&&s.act<=e.maxAct&&
    !s.activeEventIds.includes(e.id)&&s.clock.elapsedHours-(s.triggeredEventHistory[e.id]??-Infinity)>=eventCooldownHours(e,dt)&&e.triggers.every(t=>matches(s,t));
}
export function drawEvents(s:V4State){
  const now=s.clock.elapsedHours,dt=stepHours(s.clock);
  if(s.clock.stage==='act3b'||s.ending)return;
  const candidates=events.filter(e=>dispatchCandidate(s,e,dt));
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
  const maxSlots= live ? Math.min(3,1+Math.floor(peak/40)) : Math.min(s.clock.stage==='act1'?4:6,2+Math.floor(peak/22));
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
    const pressure=Math.max(heat,follow?48:0,cardDrive);
    const limit=pressure<24?0:pressure<53?1:pressure<76?2:3;
    const seen=Object.hasOwn(s.triggeredEventHistory,e.id);
    return {e,track,limit,rank:pressure+(scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:0)
       +Math.min(5,e.weight*.22)+(follow?12:0)-(seen?11:0)+draw(s,'events')*.75};
  };
  const ranked=candidates.map(score).sort((a,b)=>b.rank-a.rank||a.e.id.localeCompare(b.e.id));
  // A three-day tick is not a month. Distinguish NEW arrivals from the concurrent docket cap.
  const arrivalBudget=dt<=3*DAY ? (peak<45?1:peak<60?2:peak<75?3:peak<85?4:5) : maxSlots;
  let slots=Math.min(arrivalBudget,Math.max(0,maxSlots-s.eventInstances.length));
  for(const {e,track,limit} of ranked){
    if(slots===0)break;
    if(open[track]>=limit)continue;
    const id=e.id+'@'+now;
    if(s.resolvedInstanceIds.includes(id))continue;
    slots--;open[track]++;
    s.eventInstances.push({id,eventId:e.id,openedAtHour:now,expiresAtHour:now+Math.min(dt,e.durationHours??dt)});
    s.triggeredEventHistory[e.id]=now;s.activeEventIds.push(e.id);
  }
}

type Payload = DelayedTag['payloadType'];
const labels: Record<Payload, string> = {
  police_sting: '警方收网，联络点失联', frozen_dirty_money: '经费遭追缴冻结', foreign_agent_scandal: '外援账本曝光',
  insider_leak: '内部名单外泄', small_owner_panic: '沿街商户联名求援', reformist_trap_backfire: '圆桌承诺落空',
  expert_sabotage: '技术部门集体拖延', grain_hoarding: '粮仓闭门惜售',
};
export function plant(s: SimulationState, payloadType: Payload, severity = 50, delay = 2 + Math.floor(draw(s,'obligations') * 2)) {
  const period=s.clock ? stepHours(s.clock) : QUARTER;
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
