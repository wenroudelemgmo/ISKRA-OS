import type { InternationalState, SimulationState } from '../../data/schema/data_contract';
import { clamp } from './politicalEconomy';

export function createInternational(s: SimulationState): InternationalState {
  const p = s.p1, g = s.params;
  return { globalCapitalCycle: 16, shock:'normal',shockUntil:6*MONTH,shockStrength:.7,
    hegemonPressure: .32 * g.externalInterventionRisk, foreignLaborWave: p.internationalProletariatSupport,
    greatPowerRivalry: .7 * p.internationalTurmoil };
}
export function blockadePressure(s: SimulationState) {
  const a = s.international ?? createInternational(s);
  // 金融清算限制比货运禁令更难绕开，列强分歧仍能打开部分替代航线。
  const clearing=s.phase===2?1-(s.cyber?.clearingAutonomy??0)*.003:1;
  return a.hegemonPressure * (1 - .0045 * a.foreignLaborWave) * (1 - .005 * a.greatPowerRivalry)*clearing;
}
import { MONTH, QUARTER, naturalSteps } from './simulationClock';
import { draw } from './prng';
export function advanceInternational(s:SimulationState,dt=QUARTER){
  const a=s.international ??=createInternational(s), p=s.p1, g=s.params;
  for(const {length,at} of naturalSteps(s.clock?.elapsedHours??0,dt)){
    const h=length/QUARTER;
    if(!a.shock || at >= (a.shockUntil??0)){
      const r=draw(s,'international');
      a.shock=r<.36?'normal':r<.62?'demand':r<.82?'supply':'credit';
      a.shockUntil=at+MONTH*(3+Math.floor(8*draw(s,'international')));
      a.shockStrength=.45+.55*draw(s,'international');
    }
    const mix=(v:number,target:number,k:number)=>v+(target-v)*(1-k**h);
    const target={normal:28,demand:-45,supply:-9,credit:-27}[a.shock]*(a.shockStrength??1);
    a.globalCapitalCycle=clamp(mix(a.globalCapitalCycle,target,.35),-50,50);
    const slump=Math.max(0,-a.globalCapitalCycle);
    a.greatPowerRivalry=clamp(mix(a.greatPowerRivalry,20+.85*slump+.4*p.internationalTurmoil,.905));
    a.foreignLaborWave=clamp(a.foreignLaborWave+h*clamp(.07*(p.internationalProletariatSupport-a.foreignLaborWave)+.042*slump+.012*p.spontaneity-.55,-2,2));
    const threat=.48*p.effectiveOrgPower+.15*p.spontaneity+(s.phase===2?45:s.act===3?23:0);
    a.hegemonPressure=clamp(mix(a.hegemonPressure,.49*g.externalInterventionRisk+threat-.24*a.foreignLaborWave,.81));
    p.internationalTurmoil=clamp(p.internationalTurmoil+h*(.045*(a.greatPowerRivalry-35)+.025*(slump-12)));
  }
}
