import cfg from '../../data/balance/v4_balance.json';
import type { SimulationClock, SimulationStage, SimulationState } from '../../data/schema/data_contract';

export function indicatorTrend(s: SimulationState, key: string, value: number): 'up' | 'down' | 'flat' {
  const prior = s.history.at(-2);
  const older = prior?.indicators?.[key] ?? (prior ? Reflect.get(prior,key) : s.initialIndicators?.[key]);
  const delta = typeof older === 'number' ? value - older : 0;
  return Math.abs(delta) < 1e-6 ? 'flat' : delta > 0 ? 'up' : 'down';
}

export const DAY = 24, MONTH = 30 * DAY, QUARTER = 3 * MONTH, YEAR = 12 * MONTH;
export const STAGE_HOURS: Readonly<Record<SimulationStage, number>> = Object.freeze({ ...cfg.clock });
export const STAGE_LABELS: Record<SimulationStage, string> = {
  act1: '地下筑网与国情摸底', act2: '危机发酵与多方角逐', act3a: '决断窗口', act3b: '起义之夜', act4: '接管与重建',
};
export function count(n: number, label = '数量'): number {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(label + '须为非负整数');
  return n;
}
export function hours(n: number): number {
  if (!count(n, '时长')) throw new RangeError('时长须大于零');
  return n;
}
export function cap(n: number, max = 1): number {
  if (!Number.isFinite(n) || !Number.isFinite(max) || max < 0) throw new RangeError('记录越界');
  return Math.max(0, Math.min(max, n));
}
export const score = (n: number) => cap(n, 100);
export function createClock(stage: SimulationStage = 'act1', elapsedHours = 0): SimulationClock {
  if (!Object.hasOwn(STAGE_HOURS, stage)) throw new RangeError('时期不明');
  return { elapsedHours: count(elapsedHours), decisionIndex: 0, stage, stageEnteredAtHour: elapsedHours, lastStepHours: 0 };
}
export function decayForHours(retention: number, dt: number, period = QUARTER): number {
  if (cap(retention) !== retention) throw new RangeError('留存率越界');
  return retention ** (count(dt) / hours(period));
}
export function probForHours(probability: number, dt: number, period = QUARTER): number {
  if (cap(probability) !== probability) throw new RangeError('风险率越界');
  const t = count(dt) / hours(period);
  return t === 0 || probability === 0 ? 0 : -Math.expm1(Math.log1p(-probability) * t);
}
export function relax(current: number, target: number, dt: number, tau: number): number {
  return current + (target - current) * -Math.expm1(-count(dt) / hours(tau));
}
export function stepHours(clock: SimulationClock, nextBoundary?: number): number {
  let max = hours(STAGE_HOURS[clock.stage]);
  if (clock.stage === 'act4') {
    const age = clock.elapsedHours - clock.stageEnteredAtHour;
    const first = cfg.climax.monthlyConsolidationMonths * MONTH, target = cfg.climax.consolidationMonths * MONTH;
    max = age < first ? MONTH : QUARTER;
    // Preserve exact milestones for old saves that reached a partial interval.
    const boundary = [first, target, target + YEAR].find(h => h > age);
    if (boundary !== undefined) max = Math.min(max, boundary - age);
    const grid = age < first ? MONTH : QUARTER;
    const offset = age < first ? age : age - first;
    if (offset % grid !== 0) max = Math.min(max, grid - (offset % grid));
  }
  if (nextBoundary === undefined || clock.stage === 'act3b') return max;
  return Math.min(max, hours(nextBoundary - clock.elapsedHours));
}
export function advanceClock(clock: SimulationClock, dt = stepHours(clock), next = clock.stage): SimulationClock {
  if (!Object.hasOwn(STAGE_HOURS, next) || hours(dt) > stepHours(clock) || (clock.stage === 'act3b' && dt !== STAGE_HOURS.act3b)) throw new RangeError('推进时长与时期不符');
  const end = count(clock.elapsedHours + dt);
  return { elapsedHours: end, decisionIndex: count(clock.decisionIndex + 1), stage: next,
    stageEnteredAtHour: next === clock.stage ? clock.stageEnteredAtHour : end, lastStepHours: dt };
}
// 子步锚定自然日，跨零点不重复发放当日流量。
export function* naturalSteps(start: number, dt: number) {
  const end = count(count(start) + hours(dt));
  for (let at = start; at < end;) {
    const length = Math.min(DAY - at % DAY, end - at);
    yield { at, length, end: at + length };
    at += length;
  }
}
export function formatDate(clock: SimulationClock): string {
  const t = count(clock.elapsedHours);
  return `第${1 + Math.floor(t / YEAR)}年 ${1 + Math.floor(t % YEAR / MONTH)}月${1 + Math.floor(t % MONTH / DAY)}日 ${String(t % DAY).padStart(2, '0')}时`;
}
export function formatTimeStep(stage: SimulationStage | SimulationClock): string {
  const n = typeof stage === 'string' ? STAGE_HOURS[stage] : stepHours(stage);
  return n < DAY ? `每次${n}小时` : n === MONTH ? '按月推进' : n === QUARTER ? '按季推进' : `每次${n / DAY}日`;
}
export function clockView(clock: SimulationClock) {
  return { clock: { ...clock }, dateLabel: formatDate(clock), stage: clock.stage, actLabel: STAGE_LABELS[clock.stage], timeStepLabel: formatTimeStep(clock) };
}

import type {V4State, DomainId} from '../../data/schema/data_contract';
export function ensure(condition:boolean,message:string):asserts condition {
  if(!condition)throw new Error(message);
}
export function bounded(n:number,max=100){ensure(Number.isFinite(n)&&n>=0&&n<=max,'记录超出允许范围');}
export function unique(ids:string[]){ensure(ids.every(id=>typeof id==='string'&&id.length>0)&&ids.length===new Set(ids).size,'档号重复或缺失');}
export const sum=(ns:number[])=>count(ns.reduce((a,v)=>a+count(v),0));
export function assertClockMonotonicity(s:V4State,previous?:SimulationClock){
  const t=s.clock,now=count(t.elapsedHours);
  ensure(count(t.stageEnteredAtHour)<=now&&count(t.lastStepHours)<=now&&Object.hasOwn(STAGE_HOURS,t.stage),'日期记录有误');
  if(count(t.decisionIndex))hours(t.lastStepHours);
  if(previous)ensure(t.decisionIndex===previous.decisionIndex+1&&now===previous.elapsedHours+t.lastStepHours&&t.lastStepHours<=stepHours(previous),'时间跳跃或重复推进');
  for(const through of [s.finance.settledThroughHour,s.parliament.lastUpdatedHour,s.organization.lastUpdatedHour,s.strategicNetwork.lastUpdatedHour])ensure(through===now,'跨期账目未同步');
}
export function checkStageClock(s:V4State,domains:readonly DomainId[]){
  const stage=s.clock.stage,expected={act1:1,act2:2,act3a:3,act3b:3,act4:4}[stage];
  ensure(s.act===expected&&s.phase===(stage==='act4'?2:1)&&s.p2.unlocked===(s.phase===2),'时期与授权不符');
  const c=s.climax;
  if(!c){ensure(stage!=='act3b','缺少交接记录');return;}
  ensure(c.maxRounds===cfg.climax.maxRounds&&count(c.round)===c.rounds.length&&c.round<=c.maxRounds,'交接次数有误');
  ensure(c.rounds.every((r,i)=>r.round===i+1&&r.atHour===c.startedAtHour+(i+1)*STAGE_HOURS.act3b),'交接时刻有误');
  ensure(c.outcome==='transferred'?stage==='act4'&&c.round>=cfg.climax.minRounds:stage==='act3b'&&s.clock.elapsedHours===c.startedAtHour+c.round*STAGE_HOURS.act3b,'交接尚未完成或重复接管');
  ensure(c.round<c.maxRounds||c.outcome!=='ongoing','交接已到最后期限');bounded(c.momentum);
  for(const id of domains)for(const v of Object.values(c.domains[id]))bounded(v);
}
export function assertFiniteNumbers(value:unknown,path='state',seen=new WeakSet<object>()){
  if(typeof value==='number')ensure(Number.isFinite(value),'读数无效 '+path);
  if(!value||typeof value!=='object'||seen.has(value))return;
  seen.add(value);
  for(const [key,v] of Object.entries(value))assertFiniteNumbers(v,path+'.'+key,seen);
}
