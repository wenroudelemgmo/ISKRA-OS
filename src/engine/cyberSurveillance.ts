import type { CyberOpId, CyberWarfareState, GamePhase, QualitativeStatusLamp, SimulationState } from '../../data/schema/data_contract';
import { clamp, unit, type Effort } from './politicalEconomy';

type CyberOrder = { id: CyberOpId; name: string; phase: GamePhase; shortDesc: string; riskHint: string };
export const CYBER_OP_META: Record<CyberOpId,CyberOrder> = {
  passive_opsec: { id:'passive_opsec', phase:1, name:'静默轮换与隐私复核', shortDesc:'复核联络授权，撤下过期名册，减少骨干公开露面。', riskHint:'本季暂缓扩大公开传播。' },
  osint_doxx_oligarchs: { id:'osint_doxx_oligarchs', phase:1, name:'工商股权与离岸资产调查', shortDesc:'对照公开年报和关联交易公告，把隐名股东写进专题。', riskHint:'报道越受关注，记者和供稿人越容易被盯上。' },
  mesh_offline_deploy: { id:'mesh_offline_deploy', phase:1, name:'园区蓝牙与离线镜像', shortDesc:'让班组在移动网络中断时仍能收到快报和联络回执。', riskHint:'本地覆盖要靠各厂轮值维护。' },
  counter_astroturf: { id:'counter_astroturf', phase:1, name:'平台买榜与水军核查', shortDesc:'刊出公关采购单与异常热搜的对照记录，恢复被压下的消息。', riskHint:'公关公司还会另买版面。' },
  financial_anonymize: { id:'financial_anonymize', phase:1, name:'小额捐助与账户合规复核', shortDesc:'核对筹款凭据与争议款项，减少账户停付造成的损失。', riskHint:'复核无法挽回所有已冻结款项。' },
  scada_audit: { id:'scada_audit', phase:2, name:'公共业务连续性与账务复核', shortDesc:'核对公共服务可用性、恢复记录及账务一致性。', riskHint:'各部门仍须独立报告缺口并完成归账。' },
};
export function createCyber(s: SimulationState): CyberWarfareState {
  const g = s.params, p = s.p1;
  return {
    surveillanceHeat: clamp(.28 * g.stateSurveillance + .32 * p.policeStingMeter + .12 * p.legalPresence),
    censorshipWall: clamp(.46 * g.stateSurveillance + .12 * g.monopolyConcentration),
    meshResilience: clamp(6 + .48 * p.undergroundResilience),
    opsecHygiene: clamp(20 + .36 * p.intelAccuracy + .19 * p.partyPurity),
    botNoise: clamp(.36 * g.monopolyConcentration + .25 * p.systemIllusion),
  };
}
export function profilingRisk(s: SimulationState) {
  if(s.phase===2)return 0;
  const c = s.cyber;
  return c ? unit((c.surveillanceHeat - 46) / 48) * unit((78 - c.opsecHygiene) / 58) : 0;
}
export function publicReach(s: SimulationState) {
  if(s.phase===2)return 1;
  const c = s.cyber;
  if (!c) return 1;
  const suppression = .32 * unit((c.censorshipWall - 48) / 52) + .28 * unit((c.botNoise - 46) / 54);
  return 1 - suppression * (1 - .008 * c.meshResilience);
}
export function meshCoverage(s: SimulationState) {
  if(s.phase===2)return 0;
  return unit(((s.cyber?.meshResilience ?? 0) - 20) / 75);
}
// 每季先结算网络环境，后分发稿件和处理急件。此处不抽取随机数。
import {cap,score,relax,indicatorTrend} from './simulationClock';
import type {V4State,LineEffort} from '../../data/schema/data_contract';
import {modifiers} from './policyModifiers';
import {MONTH} from './simulationClock';
import {blockadePressure} from './internationalSystem';
export function equilibrium(value:number,a:number,b:number,months:number){
  if(a+b===0)return value;
  const goal=100*a/(a+b);
  return score(goal+(value-goal)*Math.exp(-(a+b)*months));
}
export function initializeSovereignty(s:V4State){
  const c=s.cyber??=createCyber(s);
  c.scadaSovereignty??=.45*s.p2.specialistUsability;
  c.clearingAutonomy??=45*s.strategicNetwork.serviceLevels.payment_clearing;
  c.counterDisinfoResilience??=.5*s.p1.intelAccuracy;
  c.digitalAuditCoverage??=.45*s.p1.preparedness.intel_audit_discipline;
  c.auditQueue??=0;c.testedPipeline??=0;
  return c as Required<CyberWarfareState>;
}
export function advanceDigitalCapacity(s:V4State,w:LineEffort,dt:number,incident:Partial<CyberWarfareState>={}){
  const p=s.p1,g=s.params;
  const c=s.cyber??={surveillanceHeat:g.stateSurveillance*.3,censorshipWall:g.stateSurveillance*.5,
    meshResilience:p.undergroundResilience*.5,opsecHygiene:p.intelAccuracy*.6,botNoise:p.systemIllusion*.5};
  if(s.phase===2){
    const x=initializeSovereignty(s),m=dt/MONTH,seal=blockadePressure(s)/100,policy=modifiers(s);
    const audit=cap(w.intel_audit_discipline),guard=cap(w.underground_network);
    x.scadaSovereignty=equilibrium(x.scadaSovereignty,.18*x.testedPipeline*policy.grid,.024+.05*seal,m);
    x.testedPipeline=relax(x.testedPipeline,Math.sqrt(guard*cap(w.specialist_oversight)),dt,2*MONTH);
    x.clearingAutonomy=equilibrium(x.clearingAutonomy,.16*Math.sqrt(audit*cap(w.interparty_diplomacy)),.035+.04*seal-.012*policy.autonomy,m);
    x.counterDisinfoResilience=equilibrium(x.counterDisinfoResilience,.11*(cap(w.political_exposure)+guard),.04+.05*seal,m);
    x.auditQueue=Math.max(0,x.auditQueue+m*(1+policy.inventoryReview+(s.organization.serviceRegister?.verificationBacklog??0)/200000-2.2*audit/policy.errors));
    x.digitalAuditCoverage=equilibrium(x.digitalAuditCoverage,.2*audit/(1+x.auditQueue*.22),.04,m);
    return x;
  }
  const targets:CyberWarfareState={
    surveillanceHeat:g.stateSurveillance*.45+20*w.legal_platform+12*w.political_exposure-.24*c.opsecHygiene,
    censorshipWall:g.stateSurveillance*.6+(p.regimeTactic==='repression'?24:0)+.12*p.legalPresence,
    meshResilience:52*cap(w.underground_network)+.3*p.undergroundResilience+12*w.intel_audit_discipline,
    opsecHygiene:25*w.underground_network+38*w.intel_audit_discipline+.35*p.partyPurity,
    botNoise:.52*g.monopolyConcentration+.3*p.systemIllusion-18*Math.min(w.political_exposure,w.intel_audit_discipline),
  };
  for(const k of Object.keys(targets) as (keyof CyberWarfareState)[])c[k]=score(relax(c[k]!,score(targets[k]!),dt,QUARTER)+(incident[k]??0));
  return c;
}
import {QUARTER} from './simulationClock';
export function advanceCyber(s:import('../../data/schema/data_contract').V4State,w:Effort,dt:number){
  advanceDigitalCapacity(s,w,dt);
  if(s.phase===1)s.p1.policeStingMeter=clamp(s.p1.policeStingMeter+profilingRisk(s)*9*dt/QUARTER);
}
export function cyberLamps(s: SimulationState): QualitativeStatusLamp[] {
  if(s.phase===2){
    const c=s.cyber;
    const values=[['scadaSovereignty','工控与电网防渗透',c?.scadaSovereignty??0,'替代设备须经技师和保卫班共同验收。'],
      ['clearingAutonomy','主权清算与支付安全',c?.clearingAutonomy??0,'核对清算履约、异常复核与反扑压力。'],
      ['counterDisinfoResilience','反境外认知谣言战',c?.counterDisinfoResilience??0,'公报组与值守人员共同复核境外失实消息。'],
      ['digitalAuditCoverage','政务数字公开与审计',c?.digitalAuditCoverage??0,'核验积案会拖慢公开对账。']] as const;
    return values.map(([key,label,v,briefNote])=>({
      key,label,trend:indicatorTrend(s,key,v),tierText:v<35?'缺口告急':v<68?'部分承压':'总体稳定',
      tone:v<35?'danger':v<68?'amber':'bright',briefNote,
    }));
  }
  const c = s.cyber ?? createCyber(s);
  function lamp(key: keyof CyberWarfareState, label: string, good: boolean, tiers: [string,string,string], briefNote: string): QualitativeStatusLamp {
    const i = c[key]! < 35 ? 0 : c[key]! < 68 ? 1 : 2;
    return { key,label,trend:indicatorTrend(s,key,c[key]!),tierText:tiers[i],tone:i === 1 ? 'amber' : good ? (i === 2 ? 'bright' : 'danger') : (i === 2 ? 'danger' : 'calm'),briefNote };
  }
  return [
    lamp('surveillanceHeat','实名画像',false,['例行核验','多处盘查','关联告警密集'],'值班台汇总了闸机、账户和平台的异常通知。'),
    lamp('censorshipWall','平台限流',false,['转发通畅','搜索降权','整批下架'],'以不同街区读者的检索回执交叉核对。'),
    lamp('meshResilience','离线联络',true,['厂区各自失联','局部可达','跨园区接续'],'只计断网期间实际收到的回执。'),
    lamp('opsecHygiene','数字纪律',true,['授权混乱','交接有缺','名册清楚'],'核对离岗人员的授权和过期档案。'),
    lamp('botNoise','买榜噪声',false,['自然讨论','营销号刷屏','热榜被包场'],'同一批账号在不同城市重复投放相同文案。'),
  ];
}
