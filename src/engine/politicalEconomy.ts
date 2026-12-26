import type { SimulationState, StruggleStance, WorklineId } from '../../data/schema/data_contract';
import { draw } from './prng';
import countries from '../../data/countries/countries.json';
const energyImports=new Map(countries.map(c=>[c.id,c.industryResources.find(r=>r.kind==='energy')!.importDependence/100]));
import { QUARTER, YEAR, probForHours, naturalSteps } from './simulationClock';

export type Effort = Record<WorklineId, number>;
export function clamp(x: number, lo = 0, hi = 100): number {
  if (!Number.isFinite(x)) throw new RangeError('非有限的模拟读数');
  return Math.min(hi, Math.max(lo, x));
}
export const unit = (x: number) => clamp(x, 0, 1);

export function initializeMacro(s: SimulationState) {
  const p = s.p1, g = s.params;
  p.inflationRate ??= clamp(.35 * p.debtStress + .2 * p.economicCrisis - .1 * g.creditorDebtorIndex);
  p.capitalFlight ??= clamp(.26 * g.foreignPenetration + .17 * p.bourgeoisChaos);
  p.fiscalDeficit ??= clamp(.42 * p.debtStress + .34 * p.economicCrisis + .1 * g.stateSurveillance);
}
// 单一初级品出口经济的地租缺口。自给型和多元化经济仍沿一般外贸路径传导。
export function rentShortfall(s: SimulationState) {
  const share = s.industryShares.primary_agri_mining;
  const cycle = s.international?.globalCapitalCycle ?? 0;
  return share >= 35 && cycle < 0 ? unit(-cycle / 40) * unit(share / 50) : 0;
}
// 区分可动用的当季地租与长期分配网络，避免逐季乘减后永久归零。
export function fundedPatronage(s: SimulationState) {
  return s.params.laborAristocracyPool * (1 - .8 * rentShortfall(s)) * fiscalCapacity(s);
}
export function fiscalCapacity(s: SimulationState) {
  const deficit = s.p1.fiscalDeficit ?? 0;
  const burden=.78*deficit+.22*s.p1.debtStress;
  return .19+.81/(1+Math.exp((burden-68)/11));
}
import type {V4State} from '../../data/schema/data_contract';
import {MONTH,relax} from './simulationClock';
import {classForces} from './classMatrix';
import {modifiers} from './policyModifiers';
import {blockadePressure} from './internationalSystem';

function interruption(s:SimulationState){
  const nodes=s.strategicNetwork?.nodes??[];
  return nodes.reduce((a,n)=>a+Math.max(n.disruption,100-n.serviceCapacity),0)/Math.max(1,nodes.length*100);
}
// 产权登记按就业口径估计各部门可调度劳动，混合单位分摊，未知项只作基期估算。
export function controlWeights(s:V4State){
  const d=s.demographics!,counts=[0,0,0,0,0];
  for(const row of d.ownership?.cells??[])for(const cell of row)cell.forEach((n,k)=>counts[k]+=n);
  const [pub,coop,,mixed]=counts;
  const scale=Math.max(d.employed,1),unknown=Math.max(0,scale-pub-coop-counts[2]-mixed);
  const a=(pub+.5*mixed+unknown*(.16+.44*d.expropriationProgress))/scale;
  const b=(coop+unknown*(.07+.18*d.coopProgress))/scale;
  return [a,b,Math.max(0,1-a-b)];
}
function reconstruction(s:V4State,w:Effort,dt:number){
  const p=s.p1,q=s.p2,d=s.demographics!,i=s.industryShares,net=s.strategicNetwork;
  const v=s.production??={public:0,cooperative:0,private:0,capital:1,skills:0,projects:[],nep:0,accumulation:0};
  const [a,b,c]=controlWeights(s),policy=modifiers(s),f=classForces(s),budget=s.finance.stateBudget;
  const months=dt/MONTH, now=s.clock.elapsedHours;
  v.capital*=Math.exp(-.005*months);
  v.projects=v.projects.filter(x=>{
    if(x.due>now)return true;
    v.capital+=x.capital;v.skills=unit(v.skills+x.skills*(1-v.skills));return false;
  });
  const school=unit(w.specialist_oversight)*(.25+.75*policy.school);
  v.nep=unit(Math.sqrt(w.rural_outreach*w.interparty_diplomacy));
  v.accumulation=unit(w.hub_factory_cells)*(.45+.55*d.expropriationProgress)*(budget?.investmentRatio??0);
  if(v.accumulation||school)v.projects.push({due:now+3*MONTH,
    capital:.025*v.accumulation*months*(i.general_mfg_construction+i.core_heavy_energy)/40,skills:.08*school*months});
  const loss=interruption(s),energy=net.materials?.[1].fill??1,parts=net.materials?.[2].fill??1;
  const skills=.52+.48*(v.skills+(1-v.skills)*q.specialistUsability/100);
  const labor=.6+.4*q.newLaborDiscipline/100;
  const clearing=net.serviceLevels.payment_clearing*i.virtual_finance_realestate/100;
  const services=i.services_public_security/100*unit((w.city_supply_defense+w.peripheral_mutual_aid)/2);
  const exchange=1-.16*v.accumulation+.06*v.nep;
  v.public=a*Math.min(1.2,v.capital*skills*labor*(1-.08*school),energy,parts)*(1-loss);
  v.cooperative=b*(.72+.25*f.farm+.13*d.coopProgress)*exchange*net.serviceLevels.medical_food;
  v.private=c*(.64+.24*f.commerce+.24*v.nep)*(.75+.25*net.serviceLevels.gig_delivery);
  const output=v.public+v.cooperative+v.private;
  const utilization=clamp(.88*output+.32*services+.25*clearing,.08,1);
  p.capacityUtilization=utilization;
  const deficit=budget?unit(budget.bonds/Math.max(1,budget.expenses)):0;
  const purchasing=unit(d.realWageIndex*(d.formal+.8*d.informal)/Math.max(1,d.laborForce));
  const gap=1-utilization+.1*v.accumulation-.055*(1-purchasing);
  const prices=5+56*gap+blockadePressure(s)*.18+24*deficit+9*policy.hoarding+7*(1-f.commerce)-8*v.nep;
  p.inflationRate=clamp(relax(p.inflationRate??0,prices,dt,2*MONTH));
  p.employmentRate=clamp(relax(p.employmentRate,.74+.23*utilization,dt,5*MONTH),.4,.98);
  p.wageShare=clamp(relax(p.wageShare,.46+.08*labor-.06*v.accumulation-.05*v.private,dt,4*MONTH),.2,.85);
  p.fiscalDeficit=relax(p.fiscalDeficit??0,100*deficit,dt,MONTH);
  p.capitalFlight=relax(p.capitalFlight??0,55*f.remnants+12*v.nep,dt,3*MONTH);
  p.economicCrisis=clamp(relax(p.economicCrisis,65*gap+.35*p.inflationRate,dt,2*MONTH));
}
export function advanceEconomy(s:SimulationState, work:Effort, stance:StruggleStance | number, elapsed=QUARTER) {
  if(s.phase===2){
    if(s.demographics)reconstruction(s as V4State,work,elapsed);
    return;
  }
  initializeMacro(s);
  const forces=classForces(s);
  for (const step of naturalSteps(s.clock?.elapsedHours ?? 0,elapsed)) economicStep(s,work,stance,step.length,forces);
}
function economicStep(s:SimulationState, work:Effort, stance:StruggleStance | number, length:number,forces:ReturnType<typeof classForces>) {
  const {p1:p,params:g}=s;
  const {wageShare:u,employmentRate:v,capitalOutputRatio:sigma,debtStress:d}=p;
  const dt=length/YEAR, h=length/QUARTER, alpha=.025,beta=.015;
  const exposure=g.foreignPenetration/100, debtor=(100-g.creditorDebtorIndex)/200;
  const shock=(draw(s,'economy')-.5)*10*Math.sqrt(h)+.40*h;
  const smooth=(x:number,y:number,k:number)=>clamp(x+(y-x)*(1-k**h));
  const a = s.international;
  const energy=energyImports.get(s.countryId)??.5;
  const pulse=a?.shockStrength??0;
  const demand=a?.shock==='demand'?pulse:0, supply=a?.shock==='supply'?pulse:0, credit=a?.shock==='credit'?pulse:0;
  const ordersLost=demand*(.28+.72*exposure);
  const broken = (s.regions ?? []).filter(x => x.hubStatus === 'strike_paralyzed').length;
  const outage=interruption(s), dmd=s.demographics;
  const consumption=dmd?unit(1-dmd.realWageIndex*(dmd.formal+.8*dmd.informal)/dmd.laborForce):0;
  const utilization=clamp(1-.21*ordersLost-.08*supply*energy-.035*outage-.004*broken-.018*consumption,.1,1);
  p.capacityUtilization=utilization;
  const r=(1-u)*utilization/sigma;
  const slump = unit(-(a?.globalCapitalCycle ?? 0) / 50);
  const pressure = (a?.hegemonPressure ?? 0) / 100;
  const exportsLost = slump * (.25 + .75 * exposure) * (.5 + .5 * debtor);
  const exchange = (p.capitalFlight! / 100 * .45 + slump * .25 + pressure * .3) * (.6 * debtor + .4 * exposure);
  // 长期封锁与禁运压力直接作用于外贸封闭但物资受制的堡垒经济，列强裂痕可对冲一部分封锁。
  const sanctionsStrain = pressure * (.34 + .40 * (1 - g.foodSelfSufficiency / 100)) * (1 - .30 * (a?.greatPowerRivalry ?? 0) / 100);
  const spill = p.internationalTurmoil / 100 * exposure * debtor + .13 * exportsLost + .12 * exchange + sanctionsStrain;
  // 明斯基真实利率与信贷冻结：正常对冲融资期 r > interest，随有机构成抬升、债务堆高与周期衰退自然跌入冻结。
  const interest = 0.032 + d * 0.00135 + 0.048 * debtor + spill * 0.095 + .055*credit*debtor;
  const freeze = 1 / (1 + Math.exp(70 * (r - interest)));
  const investment = (0.49 - 0.18 * spill) * (1 - 0.85 * freeze);
  const strike = typeof stance==='number' ? unit(stance) : unit(work.economic_agitation * 0.6 + (stance === 'sector_strikes' ? 0.55 :
    stance === 'general_political_strike' ? p.effectiveOrgPower / 65 : 0));
  const passThrough = g.monopolyConcentration / 100 * (0.5 + 0.5 * (1 - debtor));
  const military = (p.regimeTactic === 'repression' ? 14 : 3) + g.stateSurveillance * .08;
  const rentLoss = rentShortfall(s);
  const oldBudget = fiscalCapacity(s);
  const welfare = oldBudget * (p.regimeTactic === 'pseudo_reform' ? 10 : 2) + .11 * fundedPatronage(s);
  // 地租骤减先挖空国库，补贴收缩只能抵消一小部分。财政存量按原速度消化。
  const deficitTarget = .44 * p.economicCrisis + .34 * d + 16 * exchange + oldBudget * military + welfare +
    .09 * p.capitalFlight! + 64 * rentLoss + credit*debtor*16
    - supply*(s.countryId==='rentier_theocracy'?42:0);
  const panic = .3 * p.bourgeoisChaos + .18 * p.enemyPanicUnity+1.2*forces.remnants;
  const flightTarget = 170 * Math.max(0,.21 - r) + .35 * p.effectiveOrgPower + panic + (32 * pressure + 20 * slump) * (.35 + .35 * debtor + .3 * exposure);
  const importStress = .45 * (1 - g.foodSelfSufficiency/100) + .55 * exposure;
  // Demand recessions need not inflate prices: only the supply/import-sensitive part feeds through.
  const costPush = Math.max(0,p.economicCrisis-30) * (.14+.31*importStress) + Math.max(0,p.capitalFlight!-35)*.10;
  const imports=.55*energy+.45*(1-g.foodSelfSufficiency/100);
  const prices = costPush + 38 * exchange + .14 * d * debtor + .24 * p.internationalTurmoil + .31 * p.fiscalDeficit! + 14 * strike + 2 * broken
    + supply*(9+60*imports)*(.8+.55*passThrough)+credit*debtor*14-26*ordersLost;
  p.inflationRate = smooth(p.inflationRate!,prices+4*outage-3*consumption,.73);
  p.capitalFlight = smooth(p.capitalFlight!,flightTarget+credit*debtor*24,.78);
  p.fiscalDeficit = smooth(p.fiscalDeficit!,deficitTarget,.82);
  const squeezeReal = unit((p.inflationRate - 38) / 50);
  const inflation = (.012 + .032 * strike*(.9+.2*forces.labor)) * passThrough + spill * .025 + .027 * squeezeReal + .085*supply*imports;
  p.spontaneity = clamp(p.spontaneity + h * (1.65 * squeezeReal));
  const shortfall = 1 - Math.min(oldBudget, fiscalCapacity(s));
  p.soldierAlienation = clamp(p.soldierAlienation + h * (3.2 * shortfall));
  p.employmentRate = clamp(v * (1 + dt * (r * investment - alpha - beta - .012 * exportsLost - .007 * exchange-.095*ordersLost-.025*credit*debtor)), .4, .98);
  p.wageShare = clamp(u * (1 + dt * (-0.245 + 0.36 * v + 0.075 * strike - inflation - alpha)), 0.2, 0.85);
  const tech = h * (0.0065 + 0.00010 * g.monopolyConcentration);
  // 深危机中的集中清算同时冲销坏账，不能每季度无条件重置资本存量。
  const deval = p.economicCrisis >= 72 && d >= 70 && draw(s,'economy') < probForHours(.24,length) ? 0.063 : 0;
  p.capitalOutputRatio = clamp(sigma * (1 + tech - deval), 1.5, 6);
  p.profitRate = (1 - p.wageShare)*utilization / p.capitalOutputRatio;
  p.internationalTurmoil = clamp(p.internationalTurmoil + shock + h * ((45 - p.internationalTurmoil) * 0.04));
  p.debtStress = clamp(d + h * (1.35 + 2.2 * spill + 1.2 * debtor + 3.5 * slump + 22 * (interest - r)+5*credit*debtor) + shock * exposure * 0.4 - 265 * deval);
  const gap = 1 - p.employmentRate;
  const squeeze = Math.max(0, 0.19 - p.profitRate);
  // 出口价下跌直接影响订单，撤销补贴又挤压内需。债权霸权具铸币税缓冲，附庸债务国庞氏拐点更早爆发。
  const lostDemand = 54 * rentLoss + .23 * g.laborAristocracyPool * (1 - oldBudget);
  const ponziKnee = 68 - 18 * debtor;
  const debtStressTerm = .24 * p.debtStress + .65 * Math.max(0, p.debtStress - ponziKnee);
  const slumpTerm = 26 * slump * (.55 + .45 * exposure) + .16 * Math.max(0, p.fiscalDeficit! - 42);
  const stress = 230 * gap ** 2 + 165 * squeeze + debtStressTerm + 32 * spill + 260 * inflation + 16 * freeze + lostDemand + slumpTerm;
  p.economicCrisis = clamp(p.economicCrisis + (1-.72**h) * (stress - p.economicCrisis) + shock * exposure * 0.38);
  const mergers = (100 - g.monopolyConcentration) * (h * (.015 * unit((p.economicCrisis - 38) / 45)) + deval);
  g.monopolyConcentration = clamp(g.monopolyConcentration + mergers);
  for (const id of ['small_employers','self_employed'] as const) {
    const group = s.popGroups[id];
    const anxiety = h * (squeezeReal * 1.3) + mergers * (id === 'small_employers' ? 1.4 : .45);
    group.support = clamp(group.support - anxiety, -100);
    const displaced = Math.min(group.ideology.bourgeois, .5 * anxiety);
    group.ideology.bourgeois -= displaced;
    group.ideology.petty_bourgeois += displaced;
  }
}
