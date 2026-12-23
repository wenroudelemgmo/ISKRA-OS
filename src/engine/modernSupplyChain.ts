import type { LifelineNodeState, ModernLifelineId, PopGroupId, QualitativeLifelineView, SimulationState, TurnOrders, WorklineId } from '../../data/schema/data_contract';
import { clamp, unit, type Effort } from './politicalEconomy';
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
    return {regionId,serviceId,serviceLabel:LIFELINE_META[serviceId].name,briefNote:note+(active?'专项组仍在当地。':'')};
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
export const lifelineIds = Object.keys(LIFELINE_META) as Line[];
const strategic: Line[] = ['power_cloud','payment_clearing','port_coldchain'];
const essentials: Line[] = [...strategic,'medical_food'];
const dependencies: Record<Line,Line[]> = {
  power_cloud:['port_coldchain'], payment_clearing:['power_cloud'], port_coldchain:['power_cloud','payment_clearing'],
  gig_delivery:['payment_clearing','power_cloud'], housing_rent:['payment_clearing'], medical_food:['port_coldchain','gig_delivery','power_cloud'],
};
export function createLifelines(s: SimulationState): SupplyMap {
  const g = s.params, p = s.p1, map = {} as SupplyMap;
  for (const id of lifelineIds) {
    const m = LIFELINE_META[id];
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
export function projectLifelines(s:import('../../data/schema/data_contract').V4State){
  for(const k of lifelineIds){
    const row=s.lifelines?.[k]; if(!row)continue;
    const nodes=s.strategicNetwork.nodes.filter(n=>n.serviceId===k);
    row.stability=100*s.strategicNetwork.serviceLevels[k];
    row.workerLeverage=nodes.reduce((v,n)=>v+n.institutionalTrust,0)/nodes.length;
    row.oligarchStrikeRisk=clamp(.4*(s.p1.capitalFlight??0)+.35*(s.international?.hegemonPressure??0)+.25*s.p2.oldRemnantCounterattack-.2*row.workerLeverage);
  }
}
export function lifelineViews(s: SimulationState): QualitativeLifelineView[] {
  const lines = s.lifelines ?? createLifelines(s);
  return lifelineIds.map(id => {
    const x = lines[id], meta = LIFELINE_META[id];
    return { id,name:meta.name,isPriority:id === s.priorityLifelineId,
      stabilityTier:x.stability < 30 ? '大面积中断' : x.stability < 45 ? '多处告急' : x.stability < 68 ? '勉强周转' : '运转如常',
      stabilityTone:x.stability < 45 ? 'danger' : x.stability < 68 ? 'amber' : 'calm',
      leverageTier:x.workerLeverage < 30 ? '零散联系' : x.workerLeverage < 65 ? '班组联络' : '跨岗协同',
      sabotageTier:x.oligarchStrikeRisk < 35 ? '履约正常' : x.oligarchStrikeRisk < 60 ? '合约生变' : '撤资迫近',
      briefNote:s.phase === 2 && x.oligarchStrikeRisk > 60 && x.stability < 50 ? meta.disruption : meta.shortDesc };
  });
}
