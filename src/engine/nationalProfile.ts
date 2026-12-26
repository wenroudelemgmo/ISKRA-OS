import {groupCounts,initialOwnership,oldRulingGroups,ownershipKinds,type Census} from './demographics';
import {YEAR,formatDate} from './simulationClock';
import countries from '../../data/countries/countries.json';
import type { CountryTemplate, PopGroupId, SimulationState } from '../../data/schema/data_contract';
import { POP_GROUP_META } from './metadata';

// 单位为万人。三张就业表独立按最大余数配平到就业总数，不能跨表相加。
export interface NationalDemographics {
  total: number;
  adults: number;
  laborForce: number;
  employed: number;
  unemployed: number;
  outsideLaborForce: number;
  sectors: number[]; // 农、工、服
  employmentStatus: number[]; // 雇员、雇主、其他自营、家庭帮工
  occupations: number[]; // ISCO-08: 1–3、4–5、7–8、6+9
}

export interface IndustryResource {
  kind: string;
  product: string;
  role: string;
  importDependence: number;
  bufferMonths: number;
  impact: string;
  change?:string;
}

export interface NationalProfile {
  countryName: string;
  demographics: NationalDemographics;
  resources: IndustryResource[];
  wage: number;
  realWage:number;
  asOf:string;
  base:Census;
  yearly?:Census;
  livelihoods: number[];
  groups: { id: PopGroupId; name: string; byClass: string; byOccupation: string; people: number;
    oldRulingClass:boolean; preReformPeople:number }[];
  industryBeforeReform?: SimulationState['industryShares'];
  industryCurrent: SimulationState['industryShares'];
  // 万人；在业单位的控制形态不是全部居民的财产身份。有登记空缺则显示未核定。
  ownership?: { totals:number[]; rows:{label:string;total:number;people:number[]}[]; note:string;
    expropriationProgress:number; coopProgress:number; emigrated:number };

}

export function buildNationalProfile(s: SimulationState): NationalProfile {
  const c = (countries as CountryTemplate[]).find(row => row.id === s.countryId)!;
  const live=s.demographics;
  const convert=(x:Census):Census=>({
    total:x.total/1e4,adults:x.adults/1e4,laborForce:x.laborForce/1e4,employed:x.employed/1e4,
    unemployed:x.unemployed/1e4,outsideLaborForce:x.outsideLaborForce/1e4,
    sectors:x.sectors.map(n=>n/1e4),occupations:x.occupations.map(n=>n/1e4),
    employmentStatus:x.employmentStatus.map(n=>n/1e4),livelihoods:x.livelihoods.map(n=>n/1e4),
  });
  const d = live?convert(live):c.nationalDemographics;
  const [waged, owners, independent, family] = d.employmentStatus;
  const counts=groupCounts(live?.employmentStatus??d.employmentStatus.map(n=>Math.round(n*10000)),s.popGroups);
  const groups=(Object.keys(counts) as PopGroupId[]).map(id=>{
    const meta=POP_GROUP_META[id];
    return {id,name:meta.name,byClass:meta.classCategory,byOccupation:meta.occupationCategory,
      people:counts[id],preReformPeople:live?.reform?.initialGroups[id]??counts[id],oldRulingClass:oldRulingGroups.has(id)};
  });
  // 生计关系为本作的个人主业估算：有经营控制的雇员、兼营者单列到混合组。
  const labor = Math.round(waged * 0.96);
  const self = Math.round((independent + family) * 0.9);
  const current=live?convert(live).livelihoods:[labor,self,owners,d.total-labor-self-owners];
  const year=live&&live.at-live.origin>=YEAR?
    live.history.filter(x=>x.at<=live.at-YEAR).at(-1)?.data??live.base:undefined;
  const real=(live?.baseWage??c.nationalScale.medianMonthlyIncome)*(live?.realWageIndex??1);
  const registry=s.phase===2?(live?.ownership??initialOwnership(live??{
    sectors:d.sectors.map(n=>Math.round(n*10000)),employmentStatus:d.employmentStatus.map(n=>Math.round(n*10000)),
  })):undefined;
  const ownership=registry?{
    expropriationProgress:live?.expropriationProgress??0,coopProgress:live?.coopProgress??0,
    emigrated:live?.reform?.emigrated??0,
    totals:ownershipKinds.map((_,k)=>registry.cells.flat().reduce((n,cell)=>n+cell[k],0)/10000),
    rows:registry.cells.flatMap((row,i)=>row.map((cell,j)=>({
      label:['农业','工业','服务业'][i]+' · '+['工资雇员','雇主','其余自营','家庭帮工'][j],
      total:cell.reduce((n,x)=>n+x,0)/10000,people:cell.map(n=>n/10000),
    }))),
    note:(registry.needsReview?'旧登记与现就业口径出现差异，超出边际部分暂撤回分类，尚待核对。':
      '按在业主业岗位统计，已登记凭证优先，其余按接管、合作与核算进展估计。')+
      '未核定岗位仍计入就业总数。',
  }:undefined;
  return {
    industryCurrent:{...s.industryShares},
    ...(ownership?{ownership,industryBeforeReform:{...(live?.reform?.initialIndustry??s.industryShares)}}:{}),
    countryName: c.codeName, demographics: structuredClone(d), resources:c.industryResources.map((r,i)=>{
      const stock=live?.buffers[i];
      if(!stock)return {...r};
      const rawDelta=stock.bufferMonths-r.bufferMonths;
      const delta=Math.abs(rawDelta)<0.005?0:rawDelta;
      return {...r,bufferMonths:stock.bufferMonths,change:'较建档 '+(delta>0?'+':'')+delta.toFixed(2)+' 个月 · '+stock.note};
    }),
    asOf:s.clock?formatDate(s.clock).split('月')[0]+'月':'建档时',
    wage:Math.round(real*(live?.cpiIndex??1)),realWage:Math.round(real),groups,
    base:live?convert(live.base):{...d,livelihoods:current},yearly:year?convert(year):undefined,
    livelihoods:current,
  };
}
