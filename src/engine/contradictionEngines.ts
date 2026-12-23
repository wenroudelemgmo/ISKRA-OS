import type { CompiledEventDef, DelayedTag, EventTriggerCondition, SimulationState } from '../../data/schema/data_contract';
import { clamp } from './politicalEconomy';
import { changeCadres } from './cadreRoster';
import { meshCoverage } from './cyberSurveillance';

export function eventAllowed(s: SimulationState, e: CompiledEventDef) {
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
export function drawEvents(s:V4State){
  const now=s.clock.elapsedHours,dt=stepHours(s.clock);
  if(s.clock.stage==='act3b'||s.ending)return;
  const candidates=events.filter(e=>eventAllowed(s,e)&&e.phase===s.phase&&e.minAct<=s.act&&s.act<=e.maxAct&&
    !s.activeEventIds.includes(e.id)&&now-(s.triggeredEventHistory[e.id]??-Infinity)>=eventCooldownHours(e,dt)&&e.triggers.every(t=>matches(s,t)));
  const hearing=s.parliament.notices.some(n=>n.atHour>now-s.clock.lastStepHours);
  // 随局势升级递增并发急件数量：Act1=4、Act2=4-5、Act3a=5-6、Act4(P2)=4-5，逼玩家在高压期善用「暂不介入」做战略取舍。
  const targetActive = s.clock.stage === 'act3a'
    ? (s.p1.economicCrisis >= 62 || s.p1.bourgeoisChaos >= 55 || s.p1.coupClock >= 35 ? 6 : 5)
    : s.phase === 2
      ? (s.p2.cityMaintenance < 60 || s.p2.oldRemnantCounterattack >= 45 || hearing ? 5 : 4)
      : s.clock.stage === 'act2'
        ? (hearing || s.p1.economicCrisis >= 50 || s.p1.policeStingMeter >= 35 ? 5 : 4)
        : 4;
  const slots=Math.max(0,targetActive-s.eventInstances.length);
  if(!slots)return;
  const ranked=candidates.map(e=>{
    const pressure=e.triggers.reduce((v,t)=>v+(t.metric==='turn'?0:Math.abs(metric(s,t.metric)-t.value)),0);
    const agenda = hearingWeight(e,s.parliament.parliamentaryArenaHeat,hearing);
    const climaxFocus=s.clock.stage==='act3a'&&(e.minAct===3||e.id.startsWith('EV_P4U_'))?3:1;
    return {e,seen:Number(Object.hasOwn(s.triggeredEventHistory,e.id)),rank:-Math.log1p(-draw(s,'events'))/(e.weight*agenda*climaxFocus*(1+pressure/80))};
  }).sort((a,b)=>a.seen-b.seen || a.rank-b.rank);
  const open = new Set(s.eventInstances.map(x => classifyEventTrack(eventById.get(x.eventId)!)));
  const tracks: DispatchTrack[] = [];
  if (s.phase === 1) tracks.push('parliament');
  const pressure = s.p1.policeStingMeter >= 30 || (s.cyber?.censorshipWall ?? 0) >= 55 || s.enemyOps?.recentActions.some(a => a.atHour === now);
  if (pressure) tracks.push('crackdown');
  tracks.push(...(s.turn % 2 ? ['policy','crisis'] as const : ['crisis','policy'] as const));
  if (!pressure) tracks.push('crackdown');
  const picks:typeof ranked=[];
  for(const track of tracks){
    if (open.has(track)) continue;
    if(picks.length>=slots)break;
    const i=ranked.findIndex(x=>classifyEventTrack(x.e)===track);
    if(i>=0)picks.push(...ranked.splice(i,1));
  }
  for(const {e} of picks.concat(ranked.slice(0,slots-picks.length))){
    const id=e.id+'@'+now;
    if(s.resolvedInstanceIds.includes(id))continue;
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
