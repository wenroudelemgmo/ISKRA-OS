import balance from '../../data/balance/v4_balance.json';
import type { LineEffort, ModernLifelineId, RegionRoleTag, SimulationState, StrategicNetworkState,
  StrategicNodeState, V4State, V4TurnOrders, WorklineId } from '../../data/schema/data_contract';
import { cap, count, DAY, naturalSteps, QUARTER, relax, score } from './simulationClock';
import {currentCampaigns,campaignCap,computeCityMaintenanceImpact} from './modernSupplyChain';
import { regionShare } from './regionalNodes';
import { blockadePressure } from './internationalSystem';
export {computeCityMaintenanceImpact,networkSummary} from './modernSupplyChain';
export {advanceDigitalCapacity} from './cyberSurveillance';
const cfg = balance.network;
export const regions: RegionRoleTag[] = ['capital_admin','port_logistics','heavy_energy','rural_granary','suburban_gig','garrison_rail'];
export const services: ModernLifelineId[] = ['power_cloud','payment_clearing','port_coldchain','gig_delivery','housing_rent','medical_food'];
const lines: Record<ModernLifelineId,WorklineId> = { power_cloud:'hub_factory_cells', payment_clearing:'intel_audit_discipline', port_coldchain:'hub_factory_cells', gig_delivery:'peripheral_mutual_aid', housing_rent:'legal_platform', medical_food:'rural_outreach' };

function serviceLine(s:V4State,service:ModernLifelineId):WorklineId{
  return s.phase===2&&service==='housing_rent'?'political_exposure':lines[service];
}
function coversService(s:V4State,line: WorklineId, service: ModernLifelineId) {
  return line === serviceLine(s,service) || line === 'city_supply_defense' ||
    (line === 'underground_network' && service === 'payment_clearing') ||
    (s.phase===1&&line === 'military_infiltration' && service === 'port_coldchain');
}
function deployRegions(s: V4State, work: LineEffort) {
  const plan = s.workforcePlan!, paid = s.lastBudget!.paidRatio;
  const effort = new Map<StrategicNodeState, number>();
  const field = new Set<WorklineId>([...services.map(k=>serviceLine(s,k)), 'underground_network', 'city_supply_defense', ...(s.phase===1?['military_infiltration' as const]:[])]);
  for (const line of field) {
    const r = plan.reservations.find(x => x.id === line)!;
    const people = Math.floor((r.members + (balance.work.profiles[line].helperRequired?r.helpers:0)) * Math.min(paid[line], paid.infrastructure) * r.hours / plan.hours);
    const target = plan.standing.worklineFocusRegions?.[line];
    // 累计配额后再取整，避免小队在多个节点上重复计人。
    let quota = 0;
    for (const region of regions) {
      const share = regionShare(target, region);
      const group = s.strategicNetwork.nodes.filter(n => n.regionId === region && coversService(s,line, n.serviceId));
      const total = group.reduce((a,n) => a + n.workforce, 0);
      for (const n of group) {
        const prior = Math.round(quota);
        quota += people * share * n.workforce / Math.max(1, total);
        n.organizedParticipants = Math.min(n.workforce, n.organizedParticipants + Math.round(quota) - prior);
        const gain = cap(work[line]) * share * regions.length * (line === serviceLine(s,n.serviceId) ? 1 : .4);
        effort.set(n, (effort.get(n) ?? 0) + gain);
      }
    }
  }
  return effort;
}
function computeLevels(nodes:StrategicNodeState[]){
  const l={} as StrategicNetworkState['serviceLevels'];
  for(const k of services){
    let d=0,a=0;
    for(const n of nodes)if(n.serviceId===k){d+=n.serviceDemand;a+=n.serviceDemand*(1-n.disruption/100);}
    l[k]=d?cap(a/d):0;
  }
  return l;
}
export function createStrategicNetwork(s: SimulationState, scale = s.nationalScale, now = s.clock?.elapsedHours ?? 0): StrategicNetworkState {
  if (!scale) throw new Error('缺少各地就业名册');
  const nodes: StrategicNodeState[] = [], weights = cfg.regionalWeights.flat();
  const total = weights.reduce((a,b) => a + b,0); let assigned = 0, cumulative = 0;
  for (const [i,regionId] of regions.entries()) for (const [j,serviceId] of services.entries()) {
    const region = s.regions?.find(r => r.role === regionId), line = s.lifelines?.[serviceId];
    cumulative += cfg.regionalWeights[i][j];
    const workforce = Math.floor(scale.strategicWorkforce * cumulative / total) - assigned; assigned += workforce;
    const capacity = score(line?.stability ?? (85 - .25 * s.p1.economicCrisis));
    const trust = score(region?.workerOrg ?? s.p1.peripheralCoverage);
    nodes.push({ regionId,serviceId,workforce,organizedParticipants:0,serviceCapacity:capacity,serviceDemand:workforce,
      inventoryDays:cfg.bufferDays[j],institutionalTrust:trust,disruption:100 - capacity,recoveryProgress:0 });
  }
  return { nodes, campaigns:[], serviceLevels:computeLevels(nodes), lastUpdatedHour:count(now) };
}
import {modifiers} from './policyModifiers';
import {equilibrium} from './cyberSurveillance';
import {phase2GovernanceEffort} from './stanceSystem';
import {classForces} from './classMatrix';
// 每品全国基准月耗一百单位。节点按固定服务区换算，避免人口变化产生库存重估。
const goods:Partial<Record<ModernLifelineId,number>>={medical_food:0,power_cloud:1,port_coldchain:2,gig_delivery:2};
const dayUnits=(k:number)=>100/(30*6*(k===2?2:1));
export function nationalStock(s:V4State,k:number){
  const net=s.strategicNetwork;
  return s.demographics!.buffers[k].stock+net.nodes.reduce((v,n,i)=>v+(goods[n.serviceId]===k?
    n.inventoryDays*dayUnits(k)+(net.transit?.[i]??0):0),0);
}
function dispatchMaterials(s:V4State,dt:number){
  const net=s.strategicNetwork,d=s.demographics!,q=s.p2,policy=modifiers(s),f=classForces(s),v=s.production;
  const transit=net.transit??=net.nodes.map(()=>0);
  const port=net.serviceLevels.port_coldchain,seal=blockadePressure(s)/100;
  const industry=s.industryShares, farm=s.params.foodSelfSufficiency/100;
  const mining=industry.primary_agri_mining*(1-farm);
  const trade=port*(1-seal)*policy.trade;
  const supply=[
    farm*(.7+.48*f.farm+.18*(v?.cooperative??0))*policy.grain+(1-farm)*trade,
    (.62+industry.core_heavy_energy/100+mining/180)*(.65+.35*q.specialistUsability/100)+.24*trade,
    (.49+industry.general_mfg_construction/90+.4*(v?.public??0))*(.7+.3*q.newLaborDiscipline/100)+.26*trade
  ];
  net.materials=d.buffers.map((r,k)=>{
    const opening=nationalStock(s,k),before=r.stock;
    const arrivals=100*dt/720*supply[k];
    r.stock+=arrivals;
    const list=net.nodes.flatMap((n,i)=>goods[n.serviceId]===k?[i]:[]);
    const needs=list.map(i=>{
      const n=net.nodes[i],unit=dayUnits(k);
      const target=Math.max(2,cfg.bufferDays[services.indexOf(n.serviceId)]);
      return Math.max(0,(dt/DAY+target-n.inventoryDays)*unit-transit[i]);
    });
    const request=needs.reduce((a,b)=>a+b,0),sent=Math.min(request,r.stock);
    list.forEach((i,j)=>{
      transit[i]+=request?sent*needs[j]/request:0;
      const n=net.nodes[i];
      const received=transit[i]*-Math.expm1(-dt*(.25+port+industry.vital_hubs_grid_port_net/40)/(3*DAY));
      n.inventoryDays+=received/dayUnits(k);transit[i]-=received;
    });
    r.stock-=sent;r.bufferMonths=r.stock/100;
    r.note=r.stock<before?'动用上游储备补给地区':'生产与进口到货回补';
    return {opening,arrivals,used:0,closing:0,inTransit:list.reduce((a,i)=>a+transit[i],0),fill:0};
  });
}
export function advanceStrategicNetwork(s: V4State, o: V4TurnOrders, w: LineEffort, dt: number) {
  const net = s.strategicNetwork, plan = s.workforcePlan, bill = s.lastBudget, now = s.clock.elapsedHours;
  if (!bill || !plan || plan.startsAtHour !== now || bill.startsAtHour !== now || bill.endsAtHour !== now + dt || net.lastUpdatedHour !== now) throw new Error('专项排班与账期不符');
  net.campaigns = currentCampaigns(s,o);
  const roster = new Map(plan.reservations.map(r => [r.id,r]));
  const leverage = new Map<StrategicNodeState,number>();
  for (const n of net.nodes) { n.organizedParticipants = 0; leverage.set(n,0); }
  const efforts = deployRegions(s, w);
  for (const c of net.campaigns) {
    if (c.status !== 'active') continue;
    const key = 'campaign:' + c.id, r = roster.get(key); if (!r) continue;
    const group = net.nodes.filter(n => n.regionId === c.regionId && (!c.serviceId || c.serviceId === n.serviceId));
    const paid = cap(bill.paidRatio[key] ?? 0), labor = r.members + .48 * r.helpers + r.professionalStaff;
    const hoursWorked=Math.min(campaignCap(c, dt, s.clock.elapsedHours),labor*paid*r.hours*balance.work.maxShiftHours/DAY);
    c.completedWorkHours=Math.min(c.requiredWorkHours,c.completedWorkHours+hoursWorked);
    if(now+dt-c.startedAtHour>=c.plannedDurationHours)c.status=c.completedWorkHours>=c.requiredWorkHours-1e-6?'completed':'suspended';
    for (const n of group) {
      n.organizedParticipants = Math.min(n.workforce,n.organizedParticipants + Math.floor((r.members + r.helpers) * paid / group.length));
      const load = Math.max(c.requiredWorkHours,Math.sqrt(n.workforce) * DAY);
      leverage.set(n,leverage.get(n)! + cfg.projectGain * hoursWorked / (load * group.length));
    }
  }
  const p = s.p1, g = s.params, world = s.international;
  const embargo = world ? blockadePressure(s) : 0;
  const physical=s.phase===2&&!!s.demographics;
  if(physical)dispatchMaterials(s,dt);
  for (const step of naturalSteps(now,dt)) {
    const prior = { ...net.serviceLevels }, days = step.length / DAY;
    const staffingLoss = s.phase === 2
      ? balance.consolidation.specialistCapacityLoss * (1 - s.p2.specialistUsability / 100)
        + balance.consolidation.disciplineCapacityLoss * (1 - s.p2.newLaborDiscipline / 100)
      : 0;
    for (const n of net.nodes) {
      const j = services.indexOf(n.serviceId), effort=efforts.get(n)??0;
      const shortage = services.reduce((v,k,i) => v + cfg.dependencies[j][i] * (1 - prior[k]),0);
      const project = leverage.get(n)! * step.length / dt;
      n.recoveryProgress = score(relax(n.recoveryProgress,0,step.length,QUARTER) + project);
      const participation = cap(n.organizedParticipants / Math.max(1,Math.sqrt(n.workforce)));
      n.institutionalTrust = score(relax(n.institutionalTrust,25 * participation + 36 * effort + .28 * p.partyUnity + .11 * p.peripheralCoverage + .12 * n.recoveryProgress,step.length,QUARTER));
      const imported = n.serviceId === 'medical_food' ? 100 - g.foodSelfSufficiency : g.foreignPenetration;
      const structural = n.serviceId === 'housing_rent' ? p.debtStress : n.serviceId === 'gig_delivery' ? 100 * (1 - p.employmentRate) : imported * .5;
      const shock = s.phase === 2 ? .22 * s.p2.oldRemnantCounterattack + .003 * imported * embargo + .18 * s.p2.specialistSabotageRisk : .22 * p.economicCrisis;
      const dest=plan.standing.worklineFocusRegions?.city_supply_defense;
      const repair=8*effort+10*cap(w.city_supply_defense)*regionShare(dest, n.regionId) * regions.length + 5 * cap(w.specialist_oversight) + n.recoveryProgress;
      const target = score(100 - .23 * structural - shock - staffingLoss - .12 * (p.inflationRate ?? 0) + repair);
      const digital=n.serviceId==='payment_clearing'?s.cyber?.clearingAutonomy:
        n.serviceId==='power_cloud'||n.serviceId==='port_coldchain'?s.cyber?.scadaSovereignty:undefined;
      const resilience=physical&&digital!==undefined?digital/100:0;
      n.serviceCapacity = score(relax(n.serviceCapacity,target+(100-target)*.3*resilience,step.length,Math.round(cfg.repairDays*DAY/(1+resilience))));
      const k=goods[n.serviceId];
      if(physical&&k!==undefined){
        const delivered=Math.min(days,n.inventoryDays);
        n.inventoryDays-=delivered;net.materials![k].used+=delivered*dayUnits(k);
        const ration=delivered/days;
        n.serviceCapacity*=Math.exp(-.08*(1-ration)*days);
        n.disruption=score(100-n.serviceCapacity*(1-shortage)*ration);
        continue;
      }
      // 只将真实剩余产出入库，调拨储备和补库不能出现在同一笔短缺中。
      const gross = n.serviceCapacity / 100 * (1 - shortage) * (1 + (cfg.bufferDays[j] ? .12 * effort : 0));
      const draw = Math.min(n.inventoryDays,Math.max(0,1 - gross) * days);
      const replenish = Math.max(0,gross - 1) * days;
      n.inventoryDays = cap(n.inventoryDays - draw + replenish,cfg.bufferDays[j]);
      n.disruption = score(100 * (1 - gross - draw / days));
    }
    net.serviceLevels = computeLevels(net.nodes);
    if (s.phase === 1) {
      for (const [serviceId,groupId] of [['housing_rent','white_collar_intelligentsia'],['gig_delivery','gig_service_migrant_workers'],['medical_food','rural_poor_laborers']] as const) {
        const gap = cap((.50 - net.serviceLevels[serviceId]) / .50) * step.length / QUARTER;
        const opinion = s.popGroups[groupId].ideology, doubt = Math.min(opinion.bourgeois,2 * gap);
        opinion.bourgeois -= doubt; opinion.petty_bourgeois += doubt;
        p.spontaneity = score(p.spontaneity + 2 * gap); p.systemIllusion = score(p.systemIllusion - gap);
      }
    }
    net.lastUpdatedHour = step.end;
  }
  const mean = (role:RegionRoleTag) => net.nodes.filter(n => n.regionId === role).reduce((v,n) => v + n.institutionalTrust,0) / services.length;
  if(s.phase===2){
    const b=s.finance.stateBudget, funding=1-.36*(b?b.bonds/Math.max(1,b.expenses):0);
    const service=computeCityMaintenanceImpact(net,s.p2.cityMaintenance,dt).target/100;
    const {clandestine_buildup:guard,general_political_strike:nep}=phase2GovernanceEffort(w);
    const supply=cap(w.city_supply_defense/.82)+.45*Math.max(0,w.city_supply_defense-.82);
    const wear=.021+.035*s.p2.oldRemnantCounterattack/100+.11*(1-service)+.025*(s.production?.accumulation??0);
    s.p2.cityMaintenance=equilibrium(s.p2.cityMaintenance,funding*service*(.24*supply+.06*guard+.04*nep),wear,dt/720);
  }
  if(physical)net.materials!.forEach((r,k)=>{
    r.closing=nationalStock(s,k);r.fill=cap(r.used/(100*dt/720));
    if(Math.abs(r.opening+r.arrivals-r.used-r.closing)>1e-7)throw Error('区域与上游实物流量不闭合');
  });
  s.organization.regionalCoverage = cap(regions.reduce((v,k) => v + mean(k),0) / (100 * regions.length));
  for (const k of services) if (s.lifelines) s.lifelines[k].stability = 100 * net.serviceLevels[k];
  return net;
}

