import type { EnemyCounterAction, V4State } from '../../data/schema/data_contract';
import { dispatchText } from './metadata';

export function reportCounter(s:V4State,atHour:number,kind:EnemyCounterAction['kind'],title:string,detail:string,counterHint:string){
  const id='counter-'+atHour+'-'+kind, actions=s.enemyOps!.recentActions;
  actions.push({id,atHour,kind,title:dispatchText(title),detail:dispatchText(detail),counterHint:dispatchText(counterHint)});
  if(actions.length>12)actions.splice(0,actions.length-12);
  s.delayedReportQueue.push({deliverAtHour:atHour,deliverOnTurn:s.turn+1,report:{
    id,turn:s.turn,channel:'security_alert',severity:'critical',sender:'值班台',title:dispatchText(title),
    body:dispatchText(detail+' '+counterHint),reliabilityNote:'当期核实',
  }});
}
