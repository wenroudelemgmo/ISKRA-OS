import type { InternationalState, SimulationState } from '../../data/schema/data_contract';
import { clamp } from './politicalEconomy';

export function createInternational(s: SimulationState): InternationalState {
  const p = s.p1, g = s.params;
  return { globalCapitalCycle: clamp(24 - p.internationalTurmoil * .45, -50, 50),
    hegemonPressure: .32 * g.externalInterventionRisk, foreignLaborWave: p.internationalProletariatSupport,
    greatPowerRivalry: .7 * p.internationalTurmoil };
}
export function blockadePressure(s: SimulationState) {
  const a = s.international ?? createInternational(s);
  // 金融清算限制比货运禁令更难绕开，列强分歧仍能打开部分替代航线。
  return a.hegemonPressure * (1 - .0045 * a.foreignLaborWave) * (1 - .005 * a.greatPowerRivalry);
}
import { QUARTER, naturalSteps } from './simulationClock';
export function advanceInternational(s:SimulationState,dt=QUARTER){
  const a=s.international ??=createInternational(s), p=s.p1, g=s.params;
  for(const {length,end} of naturalSteps(s.clock?.elapsedHours??0,dt)){
    const h=length/QUARTER, t=2*Math.PI*end/(16*QUARTER);
    const mix=(v:number,target:number,k:number)=>v+(target-v)*(1-k**h);
    const drag=Math.min(21,.32*end/QUARTER+4*Math.max(0,p.capitalOutputRatio-2));
    a.globalCapitalCycle=clamp(mix(a.globalCapitalCycle,32*Math.cos(t)+8*Math.cos(2*t)-7-drag,.35),-50,50);
    const slump=Math.max(0,-a.globalCapitalCycle);
    a.greatPowerRivalry=clamp(mix(a.greatPowerRivalry,20+.85*slump+.4*p.internationalTurmoil,.905));
    a.foreignLaborWave=clamp(a.foreignLaborWave+h*clamp(.07*(p.internationalProletariatSupport-a.foreignLaborWave)+.042*slump+.012*p.spontaneity-.55,-2,2));
    const threat=.48*p.effectiveOrgPower+.15*p.spontaneity+(s.phase===2?45:s.act===3?23:0);
    a.hegemonPressure=clamp(mix(a.hegemonPressure,.49*g.externalInterventionRisk+threat-.24*a.foreignLaborWave,.81));
    p.internationalTurmoil=clamp(p.internationalTurmoil+h*(.045*(a.greatPowerRivalry-35)+.025*(slump-12)));
    if(s.phase===2){
      const pressure=blockadePressure(s);
      p.capitalFlight=clamp(mix(p.capitalFlight??0,pressure,.9));
      p.inflationRate=clamp(mix(p.inflationRate??0,100-s.p2.cityMaintenance+.5*pressure,.87));
    }
  }
}
