import type { LifelineNodeState, ModernLifelineId, QualitativeLifelineView, SimulationState, WorklineId } from '../../data/schema/data_contract';
import { clamp, unit } from './politicalEconomy';
import { blockadePressure } from './internationalSystem';

import type {StrategicCampaign,V4State,V4TurnOrders} from '../../data/schema/data_contract';
import {count,hours} from './simulationClock';
export function currentCampaigns(s:V4State,o:V4TurnOrders):StrategicCampaign[]{
  const net=s.strategicNetwork, rows=structuredClone(net.campaigns),seen=new Set<string>();
  for(const c of o.campaignOrders??[]){
    if(!c.id||seen.has(c.id)||!net.nodes.some(n=>n.regionId===c.regionId&&(!c.serviceId||n.serviceId===c.serviceId)))throw new Error('专项档号或辖区有误');
    seen.add(c.id);hours(c.plannedDurationHours);hours(c.requiredWorkHours);
    count(c.members);count(c.helpers);count(c.professionalStaff);
    const old=rows.find(x=>x.id===c.id);
    if(!old){rows.push({...c,startedAtHour:s.clock.elapsedHours,completedWorkHours:0,status:'active'});continue;}
    if(old.status==='completed'||old.regionId!==c.regionId||old.serviceId!==c.serviceId)throw new Error('专项已结案或范围不符');
    if(old.status==='suspended'&&c.status!=='suspended'){
      old.startedAtHour=s.clock.elapsedHours;old.plannedDurationHours=c.plannedDurationHours;
    }
    old.members=c.members;old.helpers=c.helpers;old.professionalStaff=c.professionalStaff;
    old.status=c.status==='suspended'?'suspended':'active';
  }
  return rows.sort((a,b)=>a.id<b.id?-1:1);
}
export function campaignCap(c: StrategicCampaign, dt: number, now = c.startedAtHour) {
  const overlap = Math.min(dt, Math.max(0, c.startedAtHour + c.plannedDurationHours - now));
  return Math.min(c.requiredWorkHours - c.completedWorkHours, c.requiredWorkHours * overlap / c.plannedDurationHours);
}
import balance from '../../data/balance/v4_balance.json';
import countries from '../../data/countries/countries.json';
import {score,relax,DAY} from './simulationClock';
import type {StrategicNetworkState} from '../../data/schema/data_contract';
export function computeCityMaintenanceImpact(network:StrategicNetworkState,current:number,dt:number){
  const c=balance.network,l=network.serviceLevels;
  const avg=lifelineIds.reduce((n,k,i)=>n+l[k]*c.serviceWeights[i],0);
  const target=score(100*((1-c.weakestWeight)*avg+c.weakestWeight*Math.min(...essentials.map(k=>l[k]))));
  const next=score(relax(current,target,dt,DAY*(target<current?c.declineDays:c.recoveryDays)));
  return {target,next,delta:next-current};
}
export function networkSummary(s:V4State){
  const net=s.strategicNetwork;
  return [...new Set(net.nodes.map(n=>n.regionId))].map(regionId=>{
    const nodes=net.nodes.filter(n=>n.regionId===regionId);
    const {serviceId,disruption:d}=nodes.reduce((a,b)=>a.disruption>=b.disruption?a:b);
    const active=net.campaigns.some(c=>c.regionId===regionId&&c.status==='active');
    const note=d>55?'多处停供，值班员请求增援。':d>28?'部分订单尚未交付。':'各班次正常交接。';
    return {regionId,serviceId,serviceLabel:lifelineMeta(s,serviceId).name,briefNote:note+(active?'专项组仍在当地。':'')};
  });
}
type Line = ModernLifelineId;
type SupplyMap = Record<Line,LifelineNodeState>;
type LineMeta = { id: Line; name: string; shortDesc: string; workline: WorklineId; disruption: string };
export const LIFELINE_META: Record<Line,LineMeta> = {
  power_cloud: { id:'power_cloud',name:'电网与云计算中心',workline:'hub_factory_cells',shortDesc:'变电站和机房同时支撑调度、结算和配送。',disruption:'云服务商暂停续签，调度中心切换到本地值守。' },
  payment_clearing: { id:'payment_clearing',name:'银行清算与移动支付',workline:'intel_audit_discipline',shortDesc:'工资代发、商户回款与跨境结算共用清算通道。',disruption:'境外代理行暂停清算，药品采购款滞留在中间行。' },
  port_coldchain: { id:'port_coldchain',name:'深水港与干线冷链',workline:'hub_factory_cells',shortDesc:'冷藏箱、干线车辆与货运场站衔接城乡配送。',disruption:'租赁商远程锁停一批冷藏车，港区出现滞箱。' },
  gig_delivery: { id:'gig_delivery',name:'即时配送与网约车',workline:'peripheral_mutual_aid',shortDesc:'餐饮、夜班通勤与社区送药都依赖平台接单。',disruption:'平台撤销保底运价，几个城区的夜班无人接单。' },
  housing_rent: { id:'housing_rent',name:'按揭与长租住房',workline:'political_exposure',shortDesc:'长租托管和房贷扣款牵动家庭可支配收入。',disruption:'托管公司停止向房东转账，已预付租金的住户收到清退通知。' },
  medical_food: { id:'medical_food',name:'医疗、供暖与基本食品',workline:'rural_outreach',shortDesc:'医院耗材、社区食物和供暖燃料共用采购线路。',disruption:'专利药经销商拒绝续单，社区医院开始调剂库存。' },
};
const publicServiceMeta:Record<Line,Pick<LineMeta,'name'|'shortDesc'|'disruption'>>={
  power_cloud:{name:'国家电网与公有算力底座',shortDesc:'关注服务可用时数、普惠接入与维护积压。',disruption:'近期服务供给未达到需求，具体成因待核。'},
  payment_clearing:{name:'国有央行清算与反封锁结算网',shortDesc:'关注按时到账、对账积压和外部结算延迟。',disruption:'近期部分结付未兑现，具体成因待核。'},
  port_coldchain:{name:'公有深水港与干线冷链',shortDesc:'关注完好到货、运输连续性及物流成本。',disruption:'近期部分货运服务未兑现，具体成因待核。'},
  gig_delivery:{name:'城市末端配给与运力合作社',shortDesc:'关注送达、通勤连续性与劳动保障。',disruption:'近期部分配送服务未兑现，具体成因待核。'},
  housing_rent:{name:'公有住房保障与物业接管',shortDesc:'关注居住可及性、租约和维修服务，不预断权属。',disruption:'近期住房服务出现缺口，具体成因待核。'},
  medical_food:{name:'公立医疗与基本民生保供',shortDesc:'关注服务可及性、必要物资储备与家庭负担。',disruption:'近期医疗生活服务存在缺口，具体成因待核。'},
};
export function lifelineMeta(s:Pick<SimulationState,'phase'>,id:Line):LineMeta {
  return s.phase===2?{...LIFELINE_META[id],...publicServiceMeta[id]}:LIFELINE_META[id];
}
export const lifelineIds = Object.keys(LIFELINE_META) as Line[];
const strategic: Line[] = ['power_cloud','payment_clearing','port_coldchain'];
const essentials: Line[] = [...strategic,'medical_food'];
export function createLifelines(s: SimulationState): SupplyMap {
  const g = s.params, p = s.p1, map = {} as SupplyMap;
  for (const id of lifelineIds) {
    const m = lifelineMeta(s,id);
    const weakness = id === 'housing_rent' ? p.debtStress : id === 'medical_food' ? 100 - g.foodSelfSufficiency :
      id === 'gig_delivery' ? 100 * (1 - p.employmentRate) : g.foreignPenetration;
    map[id] = { id,name:m.name,stability:clamp(83 + .1 * g.educationDiscipline - .22 * weakness - .24 * p.economicCrisis),
      workerLeverage:clamp(6 + .5 * p.preparedness[m.workline]), oligarchStrikeRisk:clamp(.25 * g.foreignPenetration + .15 * g.monopolyConcentration + .2 * p.capitalFlight!) };
  }
  return map;
}
export function networkLeverage(s: SimulationState) {
  if (!s.lifelines || s.phase !== 1) return 0;
  const lines = s.lifelines;
  const mean = strategic.reduce((v,id) => v + lines[id].workerLeverage,0) / strategic.length;
  return unit((mean - 38) / 48);
}
const resourceKinds:Record<Line,string[]>={
  power_cloud:['energy','industry'], payment_clearing:[], port_coldchain:['energy','industry'],
  gig_delivery:['energy'], housing_rent:[], medical_food:['food','energy','industry'],
};
// 公共服务投影：实际欠供、供给能力和储备缺口分开。只读两个底册，绝不
// 重复扣库，也不从供给不足臆断破坏者。无采购到货明细时只是余量估计。
export function publicServiceProjection(s:SimulationState,id:Line){
  const net=s.strategicNetwork, nodes=net?.nodes.filter(n=>n.serviceId===id)??[];
  const demand=nodes.reduce((n,x)=>n+x.serviceDemand,0);
  if(!net||demand<=0)return undefined;
  const mean=(f:(n:typeof nodes[number])=>number)=>nodes.reduce((n,x)=>n+x.serviceDemand*f(x),0)/demand;
  const stability=clamp(100*net.serviceLevels[id]);
  const observedGap=unit(1-stability/100);
  const capacityGap=unit(1-mean(n=>n.serviceCapacity/100));
  const targetStock=balance.network.bufferDays[lifelineIds.indexOf(id)];
  // 地区库存为实际供应链库存；国家底册仅用于上游到货余量估计，单位不同不相加。
  const localGap=targetStock>0?unit(1-mean(n=>n.inventoryDays)/targetStock):0;
  const resources=countries.find(c=>c.id===s.countryId)?.industryResources??[];
  const stocks=resources.flatMap((r,i)=>{
    const b=s.demographics?.buffers[i];
    return b&&resourceKinds[id].includes(r.kind)?[unit(1-b.bufferMonths)]:[];
  });
  const nationalGap=Math.max(0,...stocks);
  const marginGap=Math.max(observedGap,capacityGap);
  // 同一现有欠供与产能缺口只取较大值；仓储余量仅影响展望。
  // 外部封锁、反扑、技术怠工、库存不足。观察性投影不回写仓储和实际履约。
  const weights:Record<Line,[number,number,number,number]>={
    power_cloud:[.13,.23,.44,.2],payment_clearing:[.50,.31,.19,0],
    port_coldchain:[.43,.18,.14,.25],gig_delivery:[.16,.32,.12,.4],
    housing_rent:[.15,.48,.37,0],medical_food:[.16,.14,.12,.58],
  };
  const [blockade,remnant,sabotage,buffer]=weights[id];
  const threat=(blockade*blockadePressure(s)+remnant*s.p2.oldRemnantCounterattack+sabotage*s.p2.specialistSabotageRisk)/100;
  const pressure=unit(marginGap+(1-marginGap)*(threat+buffer*Math.max(localGap,nationalGap)));
  const takeover=unit(.45*(s.demographics?.expropriationProgress??0)+.25*mean(n=>n.institutionalTrust)/100+
    .15*s.p1.preparedness.intel_audit_discipline/100+.15*(1-s.p2.cadreCorruption/100));
  const localSpread=nodes.reduce((n,x)=>n+x.serviceDemand*Number(x.disruption>12),0)/demand;
  return {stability,pressure,localSpread,observedGap,takeover};
}
export function projectLifelines(s:import('../../data/schema/data_contract').V4State){
  for(const k of lifelineIds){
    const row=s.lifelines?.[k]; if(!row)continue;
    const nodes=s.strategicNetwork.nodes.filter(n=>n.serviceId===k);
    const service=s.phase===2?publicServiceProjection(s,k):undefined;
    row.name=lifelineMeta(s,k).name;
    row.stability=service?.stability??100*s.strategicNetwork.serviceLevels[k];
    row.workerLeverage=nodes.length?nodes.reduce((v,n)=>v+n.institutionalTrust,0)/nodes.length:0;
    // 兼容旧存档键，P2表中此字段代表余量展望，不再表示资本反制或人员忠诚。
    row.oligarchStrikeRisk=service?100*service.pressure:
      s.phase===2?0:clamp(.4*(s.p1.capitalFlight??0)+.35*(s.international?.hegemonPressure??0)+.25*s.p2.oldRemnantCounterattack-.2*row.workerLeverage);
  }
}
export function lifelineViews(s: SimulationState): QualitativeLifelineView[] {
  const lines = s.lifelines ?? createLifelines(s);
  return lifelineIds.map(id => {
    const x = lines[id], meta = lifelineMeta(s,id);
    if(s.phase===2){
      const service=publicServiceProjection(s,id);
      const stability=service?.stability??x?.stability??0;
      const pressure=service?.pressure;
      return{id,name:meta.name,
        stabilityTier:!service?'服务底册待核':stability<30?'大面积中断':stability<68?'服务不足':stability<99.5?'部分需求未满足':'当期供给平稳',
        stabilityTone:!service?'amber':stability<45?'danger':stability<99.5?'amber':'calm',
        leverageTier:!service?'尚未分报':service.takeover<.45?'初建接管':service.takeover<.72?'账目公开':'稳定自转',
        sabotageTier:pressure===undefined?'余量待核':pressure>=.55?'断供压力严峻':pressure>=.28?'封锁与破坏承压':'供应风险可控',
        briefNote:meta.shortDesc+' 风险综合当期缺口、储备、封锁与反扑，实际履约另列。'};
    }
    return { id,name:meta.name,
      stabilityTier:x.stability < 30 ? '大面积中断' : x.stability < 45 ? '多处告急' : x.stability < 68 ? '勉强周转' : '运转如常',
      stabilityTone:x.stability < 45 ? 'danger' : x.stability < 68 ? 'amber' : 'calm',
      leverageTier:x.workerLeverage < 30 ? '零散联系' : x.workerLeverage < 65 ? '班组联络' : '跨岗协同',
      sabotageTier:x.oligarchStrikeRisk < 35 ? '履约正常' : x.oligarchStrikeRisk < 60 ? '合约生变' : '撤资迫近',
      briefNote:meta.shortDesc };
  });
}
