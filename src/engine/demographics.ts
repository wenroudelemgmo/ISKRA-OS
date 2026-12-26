import balance from '../../data/balance/v4_balance.json';
import countries from '../../data/countries/countries.json';
import type { CountryTemplate, IndustryId, LineEffort, PopGroupId, V4State } from '../../data/schema/data_contract';
import type { NationalDemographics } from './nationalProfile';
import { cap, count, ensure, MONTH, naturalSteps, YEAR } from './simulationClock';
import { phase2GovernanceEffort } from './stanceSystem';

// 年粗率（千分点）、公开失业分流、参与率降幅（百分点）、非正规在业情景份额。
// 前三列取意见书第五章，后三列为游戏估计，不把雇员身份等同于正规性。
const rates={
  middle_income_semi_periphery:[12.75,7.5,-.99,.45,1,.38],
  emerging_bureaucratic:[7.33,7.54,-.27,.40,1,.32],
  financial_hegemon:[10.82,9.33,3.85,.70,.8,.12],
  welfare_industrial:[9.27,11.85,3.82,.55,.6,.09],
  rentier_theocracy:[16.41,2.46,6.29,.50,1.2,.28],
  dependent_comprador:[27.61,7.29,-.33,.25,1.4,.66],
  sanctioned_fortress:[13.69,4.90,2.89,.50,1.5,.39],
};
const sum=(x:readonly number[])=>x.reduce((n,v)=>n+v,0);
export function apportion(n:number,w:number[]){
  count(n);
  const total=sum(w);
  ensure(total>0&&w.every(x=>x>=0),'人口权重无效');
  const raw=w.map(x=>x*n/total),out=raw.map(Math.floor);
  const order=raw.map((v,i)=>({i,f:v-out[i]})).sort((a,b)=>b.f-a.f||a.i-b.i);
  const spare=n-sum(out);
  for(let i=0;i<spare;i++)out[order[i].i]++;
  return out;
}
export interface Census extends NationalDemographics { livelihoods:number[] }
// 摸底人数从各自主业池内分摊；不能把政治分组的成人权重直接乘全国人口。
const pools: PopGroupId[][] = [
  ['top_bureaucrats','senior_officers','white_collar_intelligentsia','hub_industrial_workers',
    'labor_aristocracy','gig_service_migrant_workers','rank_file_soldiers_aux','rural_poor_laborers'],
  ['finance_comprador_capital','domestic_industrial_capital','rural_big_farmers','small_employers','landlords_clergy_clans'],
  ['self_employed','middle_small_farmers'],
];
export const oldRulingGroups = new Set<PopGroupId>([
  'finance_comprador_capital','domestic_industrial_capital','top_bureaucrats','senior_officers',
  'rural_big_farmers','landlords_clergy_clans',
]);
export function groupCounts([w,o,a,f]:number[],groups:V4State['popGroups']){
  const result={} as Record<PopGroupId,number>;
  pools.forEach((ids,i)=>{
    const values=apportion([w,o,a+f][i],ids.map(id=>groups[id].popShare));
    ids.forEach((id,j)=>result[id]=values[j]);
  });
  return result;
}
// 控制形态与主业身份是正交口径。逐月核算估计与有凭证转记分别保留。
// 三行业 × 四主业身份 × 五控制形态；末格为未知。非在业人口不进入本账。
export const ownershipKinds = ['public','cooperative','private','mixed','unknown'] as const;
export type OwnershipKind = typeof ownershipKinds[number];
export interface OwnershipRegistry {
  cells: number[][][];
  receipts: string[];
  needsReview: boolean;
  verified?: number[][][];
}
const controlCount=ownershipKinds.length, unknownControl=controlCount-1;
const emptyControl=()=>Array.from({length:3},()=>Array.from({length:4},()=>Array(controlCount).fill(0) as number[]));
function rebalanceOwnership(sectors:number[],status:number[],previous?:OwnershipRegistry):OwnershipRegistry {
  const cells=previous?structuredClone(previous.cells):emptyControl();
  let needsReview=previous?.needsReview??false;
  // 留下能够与两张当前就业分表相容的已知量。旧统计超出新边际时，只撤回
  // 多余的分类估计并提示复核，不宣称发生了资产转移、解雇或人口迁出。
  for(const row of cells)for(const cell of row)cell[unknownControl]=0;
  const fit=(list:number[][],limit:number)=>{
    const weights=list.flatMap(cell=>cell.slice(0,unknownControl));
    if(sum(weights)<=limit)return;
    needsReview=true;
    const apportioned=limit?apportion(limit,weights):weights.map(()=>0);
    list.forEach((cell,i)=>apportioned.slice(i*unknownControl,(i+1)*unknownControl).forEach((n,j)=>cell[j]=n));
  };
  cells.forEach((row,i)=>fit(row,sectors[i]));
  status.forEach((n,j)=>fit(cells.map(row=>row[j]),n));
  const freeCols=status.map((n,j)=>n-sum(cells.map(row=>sum(row[j]))));
  cells.forEach((row,i)=>{
    const left=sectors[i]-sum(row.map(sum));
    const missing=left?apportion(left,freeCols):freeCols.map(()=>0);
    row.forEach((cell,j)=>{cell[unknownControl]=missing[j];freeCols[j]-=missing[j];});
  });
  ensure(freeCols.every(n=>n===0),'所有制未核定分配不闭合');
  return{cells,receipts:previous?[...previous.receipts]:[],needsReview};
}
export function assertOwnership(d:Pick<Census,'sectors'|'employmentStatus'>,r:OwnershipRegistry){
  ensure(Array.isArray(r.cells)&&r.cells.length===3&&r.cells.every(row=>
    Array.isArray(row)&&row.length===4&&row.every(cell=>Array.isArray(cell)&&cell.length===controlCount&&cell.every(n=>count(n)===n))),
    '所有制登记格无效');
  ensure(r.cells.every((row,i)=>sum(row.map(sum))===d.sectors[i]),'所有制行业总账不平');
  ensure(d.employmentStatus.every((n,j)=>sum(r.cells.map(row=>sum(row[j])))===n),'所有制就业身份账不平');
  ensure(Array.isArray(r.receipts)&&r.receipts.every(x=>typeof x==='string'&&x.length>0)&&new Set(r.receipts).size===r.receipts.length&&typeof r.needsReview==='boolean','所有制凭证重复或无效');
  if(r.verified)ensure(r.verified.length===3&&r.verified.every((row,i)=>row.length===4&&row.every((cell,j)=>
    cell.length===controlCount&&cell.every((n,k)=>count(n)<=r.cells[i][j][k]))),'所有制登记凭证超过控制形态余额');
}
export function initialOwnership(d:Pick<Census,'sectors'|'employmentStatus'>):OwnershipRegistry {
  return rebalanceOwnership(d.sectors,d.employmentStatus);
}
export interface OwnershipTransfer {
  receipt: string; sector:number; employmentStatus:number; from:OwnershipKind; to:OwnershipKind; people:number;
}
// 仅供正式结案的单位控制权登记凭证调用。不能把新政权、舆论分数或身份画像当成凭证。
// 同一行业、同一主业身份内对冲转记；不涉及个人政治身份、财产处置或国家人口。
// 未核定交叉格只是边际估计，登记时可重配其内部格，不能挤占已核定量。
export function registerOwnershipTransfer(s:V4State,entry:OwnershipTransfer){
  ensure(s.phase===2,'未进入公共经济登记阶段');
  const d=s.demographics;
  ensure(d!==undefined,'国情底册尚未建立');
  const r=d.ownership??initialOwnership(d);
  assertOwnership(d,r);
  const {sector:i,employmentStatus:j,people:n,receipt}=entry;
  const from=ownershipKinds.indexOf(entry.from),to=ownershipKinds.indexOf(entry.to);
  ensure(typeof receipt==='string'&&receipt!==''&&receipt===receipt.trim()&&receipt.length<=128&&!r.receipts.includes(receipt),'无效或重复登记凭证');
  ensure(Number.isInteger(i)&&i>=0&&i<3&&Number.isInteger(j)&&j>=0&&j<4&&from>=0&&to>=0&&from!==to&&count(n)>0,'登记格或人数无效');
  const next=structuredClone(r),cell=next.cells[i][j];
  const verified=next.verified??emptyControl();
  if(from===unknownControl){
    // 未核定者可能分布在不同交叉格；只要该行业和主业身份的未知边际同时有余额。
    ensure(n<=sum(next.cells[i].map(c=>c[unknownControl]))&&n<=sum(next.cells.map(row=>row[j][unknownControl])),'登记人数超出未核定边际');
  }else{
    ensure(n<=cell[from],'登记人数超出原控制形态余额');
    cell[from]-=n;
    verified[i][j][from]=Math.max(0,verified[i][j][from]-n);
  }
  if(to!==unknownControl){cell[to]+=n;verified[i][j][to]+=n;}
  next.receipts.push(receipt);
  const result=rebalanceOwnership(d.sectors,d.employmentStatus,next);
  result.verified=verified;
  assertOwnership(d,result);
  d.ownership=result;
  return result;
}
export interface Demographics extends Census {
  version:1; at:number; origin:number; base:Census; history:{at:number;data:Census}[];
  ownership?:OwnershipRegistry;
  expropriationProgress:number;
  coopProgress:number;
  reform?:{
    hours:number; auditCoverage:number; emigrated:number; migrationRemainder:number;
    initialGroups:Record<PopGroupId,number>; initialIndustry:V4State['industryShares'];
  };
  baseWage:number; cpiIndex:number; realWageIndex:number; formal:number; informal:number;
  population:number; adultStock:number; participation:number; losses:number; migrationPressure:number;
  employmentSectorShares:{agriculture:number;industry:number;services:number};
  baseline:{util:number;cycle:number;crisis:number;flight:number;monopoly:number;urban:number;strategic:number;
    wageShare:number;industry:V4State['industryShares'];groups:Record<PopGroupId,number>};
  buffers:{stock:number;bufferMonths:number;note:string}[];
}
const sharesOf=([a,i,v]:number[])=>({agriculture:a/(a+i+v),industry:i/(a+i+v),services:v/(a+i+v)});
const livelihoods=(n:number,[e,o,b,f]:number[])=>apportion(n,[e*.96,(b+f)*.9,o,n-e*.96-(b+f)*.9-o]);
// 既有凭证优先占用行列余额，只有未登记岗位按行业和主业身份推算。
function accountOwnership(d:Demographics){
  const prior=d.ownership!, r=d.reform!;
  const result=rebalanceOwnership(d.sectors,d.employmentStatus,{...prior,cells:prior.verified??emptyControl()});
  if(prior.verified)result.verified=result.cells.map(row=>row.map(cell=>cell.map((n,k)=>k===unknownControl?0:n)));
  const publicScale=cap(d.expropriationProgress/.9), coop=d.coopProgress;
  result.cells.forEach((row,i)=>row.forEach((cell,j)=>{
    const pub=j===0?[.14,.83,.71][i]*publicScale:0;
    const collective=coop*(j===0?[.47,.07,.16][i]:j===1?.06:[.72,.3,.42][i]);
    const mixed=(1-pub-collective)*(j===0?.44:j===1?.18:.06);
    const known=r.auditCoverage;
    const estimate=apportion(cell[unknownControl],[pub*known,collective*known,
      (1-pub-collective-mixed)*known,mixed*known,1-known]);
    cell[unknownControl]=0;
    estimate.forEach((n,k)=>cell[k]+=n);
  }));
  d.ownership=result;
}

// 改制以接管时点为锚。首月处理大企业，随后是核算与分批改制；
// 小业主与其他自营者的转业速度由合作进展单独决定。
import {classForces} from './classMatrix';
const displaced=(progress:number)=>.88*cap(progress/.9);
function advanceReform(s:V4State,d:Demographics,length:number,work?:LineEffort,backfill=false){
  const r=d.reform!, months=length/MONTH, previous=d.expropriationProgress;
  const effort=work?phase2GovernanceEffort(work):undefined;
  const plan=effort?.legal_public_agitation??.4, nep=effort?.general_political_strike??.4;
  const supply=cap(work?.city_supply_defense??.4),audit=cap(work?.intel_audit_discipline??.4);
  const rural=cap(work?.rural_outreach??.4), resistance=cap(s.p2.oldRemnantCounterattack/100);
  const start=Math.min(months,Math.max(0,1-r.hours/MONTH));
  const ceiling=.88+.04*plan+.01*supply-.015*nep-.01*resistance;
  const rate=.17+.08*plan+.035*supply-.028*nep-.04*resistance;
  const approach=(v:number,target:number,k:number)=>v+Math.max(0,target-v)*-Math.expm1(-k);
  // 首季完成接管清册，此后可依据已核实的账目并行改制。
  const mature=Math.min(months,Math.max(0,(r.hours+length)/MONTH-3));
  d.expropriationProgress=approach(previous+.35*start,ceiling,rate*(months-start)+.12*mature);
  const consent=backfill?1:.72+.6*classForces(s).farm;
  d.coopProgress=approach(d.coopProgress,.82,months*(.035+.055*rural+.025*nep)*consent);
  r.auditCoverage=approach(r.auditCoverage,.99,start*Math.log(4)+(months-start)*(.11+.12*audit+.06*plan));
  r.hours+=length;
  // 只对新增改制记一次成年在业者流出。旧档封账期的迁出已反映在原有全国总数中。
  if(backfill)return;
  const largeOwners=sum(pools[1].filter(id=>oldRulingGroups.has(id)).map(id=>r.initialGroups[id]));
  const flow=r.migrationRemainder+largeOwners*(displaced(d.expropriationProgress)-displaced(previous))*
    (.12+.06*cap((s.p1.capitalFlight??0)/100));
  const registered=s.nationalScale.adultPopulation-s.parliament.nonaligned;
  const leaving=Math.min(Math.floor(flow),Math.max(0,Math.floor(d.adultStock-registered)));
  r.migrationRemainder=flow-Math.floor(flow);
  r.emigrated+=leaving;
  d.population-=leaving;
  d.adultStock-=leaving;
}
function ensureReform(s:V4State,d:Demographics){
  d.expropriationProgress??=0;d.coopProgress??=0;
  if(s.phase!==2)return d;
  d.ownership??=initialOwnership(d);
  if(d.reform)return d;
  if(d.ownership.receipts.length&&!d.ownership.verified){
    d.ownership.verified=d.ownership.cells.map(row=>row.map(cell=>cell.map((n,k)=>k===unknownControl?0:n)));
  }
  d.reform={hours:0,auditCoverage:0,emigrated:0,migrationRemainder:0,
    initialGroups:groupCounts(d.employmentStatus,s.popGroups),initialIndustry:{...s.industryShares}};
  const elapsed=count(s.p2.consolidationHours??s.p2.consolidationTurnsSurvived*MONTH);
  if(elapsed>0){
    advanceReform(s,d,elapsed,undefined,true);
    publish(s,d,false);
  }
  return d;
}
export function ensureDemographics(s:V4State){
  s.dispatchFairness??={};
  if(s.demographics)return ensureReform(s,s.demographics);
  const c=(countries as CountryTemplate[]).find(c=>c.id===s.countryId)!;
  const t=c.nationalDemographics, n=s.nationalScale,p=s.p1,at=s.clock.elapsedHours;
  const adults=n.adultPopulation,laborForce=n.laborForce,total=Math.max(adults,t.total*10000);
  const [employed,unemployed]=apportion(laborForce,[t.employed,t.unemployed]);
  const employmentStatus=apportion(employed,t.employmentStatus);
  // 保留旧底册首次显示时按万人取整的生计估计。
  const wage=Math.round(employmentStatus[0]*.96/10000)*10000;
  const self=Math.round((employmentStatus[2]+employmentStatus[3])*.9/10000)*10000;
  const base={total,adults,laborForce,employed,unemployed,outsideLaborForce:total-laborForce,
    sectors:apportion(employed,t.sectors),occupations:apportion(employed,t.occupations),employmentStatus,
    livelihoods:[wage,self,employmentStatus[1],total-wage-self-employmentStatus[1]]};
  const informal=Math.round(employed*rates[s.countryId][5]);
  const d:Demographics={...structuredClone(base),version:1,base,at,origin:at,history:[],expropriationProgress:0,coopProgress:0,
    population:total,adultStock:adults,participation:laborForce/adults,migrationPressure:0,losses:0,
    baseWage:n.medianMonthlyIncome,cpiIndex:1,realWageIndex:1,informal,formal:employed-informal,
    employmentSectorShares:sharesOf(base.sectors),
    baseline:{util:p.capacityUtilization??1,cycle:p.employmentRate,crisis:p.economicCrisis,flight:p.capitalFlight??0,
      monopoly:s.params.monopolyConcentration,urban:n.urbanLaborForce/laborForce,strategic:n.strategicWorkforce/laborForce,
      wageShare:p.wageShare,industry:{...s.industryShares},
      groups:Object.fromEntries(Object.values(s.popGroups).map(g=>[g.id,g.popShare])) as Record<PopGroupId,number>},
    buffers:c.industryResources.map(r=>({stock:r.bufferMonths*100,bufferMonths:r.bufferMonths,note:'建档库存'}))};
  s.demographics=d;
  return ensureReform(s,d);
}
function publish(s:V4State,d:Demographics,recordHistory=true){
  const b=d.base,q=d.baseline,[,,,rho,,informality]=rates[s.countryId];
  // 迁出至多冲销未结盟名册，不能凭人口估计注销已登记的政治成员。
  const registered=s.nationalScale.adultPopulation-s.parliament.nonaligned;
  d.adultStock=Math.max(registered,d.adultStock);
  const total=Math.round(d.population),adults=Math.round(d.adultStock);
  ensure(adults<=total,'成年名册超过总人口');
  const exited=d.reform?.emigrated??0;
  // 离境者全是原在业者，先还原未迁出时的劳动参与分母，再从相关各表等额冲销。
  const beforeExit=adults+exited;
  const [available,outsideLaborForce]=apportion(total+exited,[beforeExit*d.participation,total+exited-beforeExit*d.participation]);
  const laborForce=available-exited;
  const u=b.unemployed/b.laborForce+rho*d.losses;
  const [atWork,unemployed]=apportion(available,[1-u,u]);
  const employed=atWork-exited;
  const informalShare=b.employed/b.laborForce*informality+(1-rho)*d.losses;
  const [formal,informal]=apportion(employed,[1-u-informalShare,informalShare]);
  const x=d.employmentSectorShares;
  const sectors=apportion(employed,[x.agriculture,x.industry,x.services]);
  const ratio=sectors.map((v,i)=>v*b.employed/(b.sectors[i]*employed));
  const [w,o,a,f]=b.employmentStatus;
  const failures=cap(2*d.losses+.003*(s.params.monopolyConcentration-q.monopoly),.4);
  const shift=Math.min(.4*w,Math.max(-a*.5,b.laborForce*(1-rho)*d.losses));
  const employmentStatus=apportion(atWork,[w-shift,o*(1-failures),a+shift+o*failures,f*ratio[0]]);
  const removed=displaced(d.expropriationProgress), voluntary=.28*d.coopProgress;
  if(d.reform){
    const initial=d.reform.initialGroups;
    const largeShare=1-initial.small_employers/Math.max(1,sum(pools[1].map(id=>initial[id])));
    const converted=Math.round(employmentStatus[1]*(largeShare*removed+(1-largeShare)*voluntary));
    const recruits=Math.round(employmentStatus[2]*.075*d.coopProgress);
    employmentStatus[1]-=converted;
    employmentStatus[2]-=recruits;
    employmentStatus[0]+=converted-exited+recruits;
  }
  const occupations=apportion(employed,b.occupations.map((n,i)=>n*[1-d.losses,ratio[2],ratio[1],ratio[0]**.5][i]));
  const data:Census={total,adults,laborForce,outsideLaborForce,employed,unemployed,sectors,employmentStatus,occupations,
    livelihoods:livelihoods(total,employmentStatus)};
  const n=s.nationalScale,delta=adults-n.adultPopulation;
  ensure(s.parliament.nonaligned+delta>=0,'人口净迁出超过可结转名册');
  s.parliament.nonaligned+=delta;
  Object.assign(n,{adultPopulation:adults,laborForce,urbanLaborForce:Math.round(laborForce*q.urban),
    strategicWorkforce:Math.round(laborForce*q.strategic)});
  Object.assign(d,data,{formal,informal});
  if(d.reform)accountOwnership(d);
  const workers=apportion(n.strategicWorkforce,balance.network.regionalWeights.flat());
  s.strategicNetwork.nodes.forEach((node,i)=>{
    node.workforce=workers[i];
    node.organizedParticipants=Math.min(node.workforce,node.organizedParticipants);
  });
  const ids=Object.keys(q.groups) as PopGroupId[];
  const weights=ids.map(id=>{
    const pool=/employer|capital|landlords|big_farmers/.test(id)?1:/self_employed|middle_small_farmers/.test(id)?2:0;
    const sector=/rural|farmers/.test(id)?ratio[0]:id==='hub_industrial_workers'?ratio[1]:id==='gig_service_migrant_workers'?ratio[2]*(1+4*d.losses):1;
    const remaining=oldRulingGroups.has(id)?1-removed:id==='small_employers'?1-voluntary:1;
    return remaining*q.groups[id]*Math.sqrt(sector*(employmentStatus[pool]+1)/(b.employmentStatus[pool]+1));
  });
  // 二进制定点，任意求和次序都严格等于 1。
  const ticks=2**36, shares=apportion(ticks,weights);
  ids.forEach((id,i)=>s.popGroups[id].popShare=shares[i]/ticks);
  // 六桶是产出权重。农矿与枢纽为混合桶，分别保留矿业、运输的独立弹性。
  const [ag,ind,svc]=ratio;
  const factors={primary_agri_mining:.65*ag+.35*ind,core_heavy_energy:ind,general_mfg_construction:ind,
    vital_hubs_grid_port_net:(ind+svc)/2,virtual_finance_realestate:svc,services_public_security:svc};
  const keys=Object.keys(q.industry) as IndustryId[];
  const values=keys.map(k=>q.industry[k]*Math.sqrt(factors[k]));
  const finance=keys.indexOf('virtual_finance_realestate');
  const released=values[finance]*.59*cap(d.expropriationProgress/.9);
  const split:Record<IndustryId,number>={primary_agri_mining:0,virtual_finance_realestate:-1,
    core_heavy_energy:.28,general_mfg_construction:.26,vital_hubs_grid_port_net:.25,services_public_security:.21};
  const output=apportion(100*ticks,values.map((v,i)=>v+released*split[keys[i]]));
  keys.forEach((k,i)=>s.industryShares[k]=output[i]/ticks);
  if(recordHistory&&(d.at-d.origin)%MONTH===0){
    d.history.push({at:d.at,data});
    if(d.history.length>14)d.history.shift();
  }
}
export function assertCensus(d:Demographics){
  ensure(d.version===1&&count(d.at)>=count(d.origin)&&count(d.adults)<=d.total&&d.adults>=d.laborForce,'人口底册越界');
  ensure([d.cpiIndex,d.baseWage,d.realWageIndex,d.population,d.adultStock].every(v=>Number.isFinite(v)&&v>0)
    &&d.buffers.every(r=>Number.isFinite(r.stock)&&r.stock>=0&&r.bufferMonths===r.stock/100),'国情价格或库存异常');
  for(const [n,rows] of [[d.total,[d.laborForce,d.outsideLaborForce]],[d.laborForce,[d.employed,d.unemployed]],
    [d.employed,d.sectors],[d.employed,d.employmentStatus],[d.employed,d.occupations],[d.total,d.livelihoods],
    [d.employed,[d.formal,d.informal]]] as const){
    ensure(rows.every(x=>count(x)===x)&&sum(rows)===count(n),'国情分表不平');
  }
  if(d.ownership)assertOwnership(d,d.ownership);
  ensure([d.expropriationProgress,d.coopProgress].every(x=>cap(x)===x),'改制进度越界');
  if(d.reform){
    const r=d.reform;
    ensure(count(r.hours)===r.hours&&count(r.emigrated)===r.emigrated&&cap(r.auditCoverage)===r.auditCoverage&&
      r.migrationRemainder>=0&&r.migrationRemainder<1&&d.ownership!==undefined,'改制核算账异常');
  }
}
export function advanceDemographics(s:V4State,hours:number,work?:LineEffort){
  const d=ensureDemographics(s),q=d.baseline,b=d.base,p=s.p1;
  const [birth,death,migration,rho,eta]=rates[s.countryId];
  const resources=countries.find(c=>c.id===s.countryId)!.industryResources;
  const pressure=cap((p.economicCrisis-q.crisis)/40),flight=cap(((p.capitalFlight??0)-q.flight)/50);
  const blockade=cap(((s.international?.hegemonPressure??0)-55)/45);
  const strike=(s.regions??[]).filter(r=>r.hubStatus==='strike_paralyzed').length/6;
  const restored=s.phase===2?cap(s.p2.cityMaintenance/100)*cap(s.p2.specialistUsability/100):0;
  const prices=cap((p.inflationRate??0)/100);
  const supplyShock=s.international?.shock==='supply'?s.international.shockStrength??0:0;
  const imports=cap(blockade+flight*.35+supplyShock);
  const exports=cap(-(s.international?.globalCapitalCycle??0)/50+pressure*.5);
  const realGrowth=.012+.08*(p.wageShare-q.wageShare)-.075*pressure-.055*prices+.03*restored;
  const z=Math.max(-1,Math.min(1,.35*(q.util-(p.capacityUtilization??1))/.15+.30*(q.cycle-p.employmentRate)/.10+
    .15*(p.economicCrisis-q.crisis)/40+.10*cap(-realGrowth*10)+.05*strike-.05*restored));
  const gap=Math.max(-b.unemployed/b.laborForce/rho,.04*z);
  const ratesAIS=[-.012+.02*pressure-.04*imports*(1-s.params.foodSelfSufficiency/100),
    Math.max(-.08,.04*(restored-imports-exports)),.012+.04*(restored-pressure*.55)];
  // 本期实付工作量固定；按月拆分与跨月直推共享相同积分。
  // 按建档日切分，旧档可在当天任意六小时班次首次建档。
  for(const {length} of naturalSteps(d.at-d.origin,hours)){
    const h=length/YEAR,months=length/MONTH;
    const smooth=(v:number,target:number,tau:number)=>target+(v-target)*Math.exp(-months/tau);
    const target=cap(.5*pressure+.3*flight+.2*blockade);
    const meanPressure=target+(d.migrationPressure-target)*(-Math.expm1(-months/3))*3/months;
    d.migrationPressure=smooth(d.migrationPressure,target,3);
    const netMigration=migration-6*meanPressure;
    const previous=d.population;
    d.population*=Math.exp((birth-death+netMigration)*h/1000);
    // 无分龄调查时采用基期成年比拟合到龄流，迁移按八成成年人估计。
    d.adultStock+=(d.population-previous)*b.adults/b.total+(.8-b.adults/b.total)*b.total*netMigration*h/1000;
    if(s.phase===2)advanceReform(s,d,length,work);
    d.participation=smooth(d.participation,b.laborForce/b.adults-eta*Math.max(0,z)/100,6);
    d.losses=smooth(d.losses,gap,3);
    d.cpiIndex*=Math.exp((.012+.14*prices+.05*imports)*h);
    d.realWageIndex*=Math.exp(realGrowth*h);
    const x=d.employmentSectorShares;
    d.employmentSectorShares=sharesOf([x.agriculture,x.industry,x.services].map((v,i)=>v*Math.exp(ratesAIS[i]*h)));
    if(s.phase===1)d.buffers.forEach((r,i)=>{
      const item=resources[i],dep=item.importDependence/100;
      const shock=supplyShock*(item.kind==='energy'?1:.65);
      const shortfall=.2*dep*blockade+.12*strike+.16*shock+.09*pressure*(1-dep);
      const target=item.bufferMonths+(.16*restored-shortfall)*6;
      const prev=r.stock;
      r.stock=Math.max(0,smooth(prev,100*target,6));
      r.bufferMonths=r.stock/100;
      if(Math.abs(r.stock-prev)>1e-8)r.note=r.stock>prev?'到货增加，库存回补':strike?'停工影响周转':blockade?'进口受阻，库存下降':'到货不足，动用库存';
    });
    d.at+=length;
    if((d.at-d.origin)%MONTH===0)publish(s,d);
  }
  if((d.at-d.origin)%MONTH!==0)publish(s,d);
  assertCensus(d);
}
