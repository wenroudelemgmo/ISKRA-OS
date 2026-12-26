import type { CountryArchetypeId, RegionNodeState, RegionRoleTag, SimulationState } from '../../data/schema/data_contract';
import { clamp, unit } from './politicalEconomy';

export const REGION_ROLE_LABELS: Record<RegionRoleTag, string> = {
  capital_admin: '首都与清算所', port_logistics: '港口与货运', heavy_energy: '重工与电网',
  rural_granary: '粮仓与产区', suburban_gig: '城郊零工区', garrison_rail: '卫戍与铁路通信',
};
const roles = Object.keys(REGION_ROLE_LABELS) as RegionRoleTag[];
type District = [string, string];
const atlas: Record<CountryArchetypeId, [District, District, District, District, District, District]> = {
  middle_income_semi_periphery: [
    ['圣维拉银行街','外债谈判代表住在财政部对面的旅馆，清算行替他们扣下了关税。'], ['南湾集装箱港','装配厂靠夜班驳船交货，码头工和货车司机共用一间食堂。'],
    ['赤河钢电走廊','钢厂和首都东区共用老水电站，检修班一直缺人。'], ['金穗河谷','小农的谷物进城前，得先过粮商抵押的筒仓。'],
    ['环线棚城','进城务工者白天跑单，夜里回到高架桥下的合租屋。'], ['西岭联运站','军需列车和城际客车挤在同一座编组场。']],
  emerging_bureaucratic: [
    ['东溟政务新城','各省预算和园区信贷都在新城会签。'], ['海岬自动港','无人吊机通宵作业，外包检修员按件结账。'],
    ['龙川机电带','换流站给机床厂和算力园同时供电。'], ['北泽垦区','跨省粮运依赖国营收储库的烘干线。'],
    ['南郊城中村','电子厂换班铃响过一遍，配送站门口就多一排车。'], ['平原动车所','沿线驻军与铁路局共用干线通信塔。']],
  financial_hegemon: [
    ['联邦储备区','全球清算行在此隔夜拆借，街对面是游说公司的办公室。'], ['双洋货栈','消费品从这里分拨，仓库雇员来自不同移民社区。'],
    ['五湖老厂带','熔炉关了大半，输电工仍得照看整片湖区。'], ['大平原谷物带','粮价在期货大厅敲定，农场偿债靠秋收。'],
    ['机场外环汽车营地','无证仓工和背着学贷的司机轮流睡在车里。'], ['鹰堡军运枢纽','海外基地的补给单与铁路运单在此汇总。']],
  welfare_industrial: [
    ['同盟议事城','劳资协商厅的常客也是养老基金的董事。'], ['北海液气码头','船期一改，内陆工厂就得重订燃料合同。'],
    ['灰河精密工业区','联合电厂给机床厂供热，老师傅握着维修手册。'], ['南麓奶粮合作带','合作社冷库按长约向城市供货。'],
    ['旧运河租屋带','移民清洁工与短约技工都不在集体协议内。'], ['边区联邦铁路局','军运优先令常把民用货车留在侧线。']],
  rentier_theocracy: [
    ['白塔王庭','王室基金按户籍发放补贴，外劳领不到配给券。'], ['珍珠湾油港','出口油轮离泊，返航商船载着口粮。'],
    ['盐岸炼化城','海水淡化厂与油田共用燃气轮机。'], ['月井绿洲粮库','本地椰枣换不来足够的面粉，仓门钥匙归王商保管。'],
    ['沙丘劳工营','包工商保管着外籍工人的护照和返乡票。'], ['圣道卫队总站','王家卫队押运的列车沿输油管穿过荒漠。']],
  dependent_comprador: [
    ['卡拉帕租界广场','海关收入先汇给驻城债权人，再拨给各省。'], ['黑礁矿港','外资装船机日夜不停，邻村还没有路灯。'],
    ['铜山选矿区','矿山独占峡谷电站的大半出力。'], ['红土佃农带','庄园主把持渡口和种子赊销，收租时一并扣账。'],
    ['保税区铁皮街','缝纫工按出口订单聚散，工棚随时会被拆走。'], ['山口矿运兵站','地方卫队和铁路承包商轮流查验货票。']],
  sanctioned_fortress: [
    ['北境配给总署','进口批条在几家军需商手中流转。'], ['霜湾不冻港','中立船只抵港时，仓单上的货主总要改名。'],
    ['极光军工城','供暖锅炉与军工炉争用同一批焦煤。'], ['黑麦南线','谷车返程搭载伤员，农场一直缺柴油。'],
    ['雪松临建区','疏散户靠修理旧货和倒班搬运补贴口粮。'], ['冻原前线编组站','军邮和征用列车挤占了民用班次。']],
};
// 边代表通勤、货运或调度往来。传播只读上一季快照，不依赖数组顺序。
const links: Record<RegionRoleTag, RegionRoleTag[]> = {
  capital_admin: ['suburban_gig','garrison_rail','port_logistics'], port_logistics: ['capital_admin','heavy_energy','suburban_gig'],
  heavy_energy: ['port_logistics','garrison_rail'], rural_granary: ['garrison_rail','suburban_gig'],
  suburban_gig: ['rural_granary','port_logistics','capital_admin'], garrison_rail: ['heavy_energy','rural_granary','capital_admin'],
};
export function createRegions(s: SimulationState): RegionNodeState[] {
  const g = s.params, p = s.p1;
  return roles.map((role, i) => {
    const [name, description] = atlas[s.countryId][i];
    const local = [g.capitalDominance, g.foreignPenetration, g.monopolyConcentration, 100 - g.foodSelfSufficiency, g.ethnicRegionalCleavage, p.officerLoyalty][i];
    return { id: role, role, name, description, workerOrg: clamp(6 + p.consciousness * .32 + g.educationDiscipline * .08 - local * .05),
      unrest: clamp(.65 * p.spontaneity + .25 * p.economicCrisis + local * .1), regimeControl: clamp(38 + .35 * g.stateSurveillance + .24 * local),
      hubStatus: 'regime_held', supplyHealth: 0 };
  });
}
export const isCore = (r: RegionNodeState) => ['heavy_energy','port_logistics','garrison_rail','capital_admin'].includes(r.role);
export const secured = (r: RegionNodeState) => r.hubStatus === 'committee_controlled' || r.hubStatus === 'strike_paralyzed';
export const vital = (r: RegionNodeState) => r.role === 'heavy_energy' || r.role === 'rural_granary';
export function computeRegionalHubControl(regions: RegionNodeState[]) {
  const core = regions.filter(isCore);
  const leverage = { regime_held: .08, contested: .46, strike_paralyzed: .85, committee_controlled: 1 };
  return core.reduce((sum, r) => sum + .48 * r.workerOrg + 34 * leverage[r.hubStatus] + .18 * (100 - r.regimeControl), 0) / (core.length || 1);
}
import type { LineEffort, V4State, WorklineId } from '../../data/schema/data_contract';
import {relax, QUARTER} from './simulationClock';
export function regionShare(target: RegionRoleTag | null | undefined, role: RegionRoleTag) {
  if (!target) return 1 / roles.length;
  return target === role ? .58 : .42 / (roles.length - 1);
}
// 以共同节点为基础，现场联络按本期实际出勤和驻点分配加权。
export function advanceRegions(s:V4State,dt:number,work?:LineEffort){
  const rows=s.regions??=[], prev=rows.map(r=>Number(secured(r))), p=s.p1;
  for(const r of rows){
    const nodes=s.strategicNetwork.nodes.filter(n=>n.regionId===r.role);
    const avg=(key:'institutionalTrust'|'disruption')=>nodes.reduce((sum,x)=>sum+x[key],0)/nodes.length;
    const local=(id:WorklineId)=>{
      const dest=s.standingOrders?.worklineFocusRegions?.[id];
      return unit(work?.[id] ?? 0) * regionShare(dest, r.role) * roles.length;
    };
    const supply=local('city_supply_defense'), soldiers=local('military_infiltration'), rural=local('rural_outreach');
    const contact=local('hub_factory_cells')+local('peripheral_mutual_aid')+local('underground_network')+rural+soldiers+supply;
    const factory=local('hub_factory_cells'),aid=local('peripheral_mutual_aid');
    const [resistance,affinity]={
      capital_admin:[15,.7*local('intel_audit_discipline')+.3*soldiers],
      port_logistics:[6,.7*factory+.3*aid], heavy_energy:[9,factory],
      rural_granary:[4,rural], suburban_gig:[2,.6*aid+.4*local('economic_agitation')],
      garrison_rail:[19,.8*soldiers+.2*local('intel_audit_discipline')],
    }[r.role];
    const presence=unit(affinity/1.5);
    const target=avg('institutionalTrust')*(.65+.35*presence)+12*presence+contact-resistance;
    r.workerOrg=clamp(relax(r.workerOrg,clamp(target),dt,Math.round(QUARTER*(.42+resistance/24))));
    const nearby=links[r.role].reduce((n,id)=>n+prev[rows.findIndex(x=>x.role===id)],0)*2/links[r.role].length;
    r.unrest=clamp(relax(r.unrest,.4*p.economicCrisis+.35*p.spontaneity+.25*(p.inflationRate??0)+7*nearby,dt,QUARTER));
    r.regimeControl=clamp(relax(r.regimeControl,(s.phase===2?s.p2.oldRemnantCounterattack:65+.2*s.params.capitalDominance+.18*p.officerLoyalty-.22*(p.fiscalDeficit??0))-.48*r.workerOrg-.23*r.unrest-contact-2*soldiers,dt,QUARTER));
    r.hubStatus=r.workerOrg>=53+resistance/2&&r.regimeControl<40?'committee_controlled':r.workerOrg>=35&&r.unrest>=49&&r.regimeControl<68?'strike_paralyzed':r.workerOrg>=26?'contested':'regime_held';
    if(s.phase===2)r.supplyHealth=clamp(100-avg('disruption')*(1-relax(0,unit((contact+3*supply+rural)/20),dt,QUARTER)));
  }
}
export function openSupply(s: SimulationState) {
  for (const r of s.regions ?? []) {
    const base = r.role === 'rural_granary' ? s.params.foodSelfSufficiency : s.params.educationDiscipline;
    r.supplyHealth = clamp(37 + .33 * base + .3 * r.workerOrg - .13 * r.unrest - (r.hubStatus === 'regime_held' ? 18 : 0));
  }
}
export function supplyLoss(s: SimulationState) {
  return (s.regions ?? []).filter(vital).reduce((n, r) => n + 13 * unit((55 - r.supplyHealth) / 45) + (r.hubStatus === 'regime_held' ? 7 : 0), 0);
}
