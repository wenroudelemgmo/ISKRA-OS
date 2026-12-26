import {describe,it,expect} from 'vitest';
import type {CompiledEventDef} from '../../../data/schema/data_contract';
import {createInitialState, createDefaultOrders, stepTurn, continuationOrders} from '../simulation';
import {advanceClock, createClock, stepHours, MONTH, QUARTER} from '../simulationClock';
import {dispatchCandidate, eventCooldownHours, drawEvents} from '../contradictionEngines';
import {isNightServiceEvent, periodDemand} from '../eventDeployment';

describe('v13 natural calendar and separate civilian service docket',()=>{
  it('keeps the 24-month horizon in twelve decisions, including the old three-month position',()=>{
    let c=createClock('act4',14568);
    const steps:number[]=[];
    while(c.elapsedHours-c.stageEnteredAtHour<24*MONTH){
      const h=stepHours(c);steps.push(h);c=advanceClock(c,h);
    }
    expect(steps).toEqual([...Array(6).fill(MONTH),...Array(6).fill(QUARTER)]);
    expect(c.decisionIndex).toBe(12);
    const old={...createClock('act4',14568),elapsedHours:16728,lastStepHours:MONTH,decisionIndex:17};
    let migrated=old;let remaining=0;
    while(migrated.elapsedHours-migrated.stageEnteredAtHour<24*MONTH){
      migrated=advanceClock(migrated);remaining++;
    }
    expect(remaining).toBe(9);
  });
  it('uses stable monthly cooling and a crossed calendar milestone only once',()=>{
    const s=createInitialState('emerging_bureaucratic',12);
    s.phase=2;s.act=4;s.p2.unlocked=true;s.clock={...createClock('act4'),elapsedHours:9*MONTH,lastStepHours:QUARTER};
    s.p2.consolidationTurnsSurvived=9;
    s.activeEventIds=[];s.triggeredEventHistory={};
    const e={id:'TEST_PUBLIC_CALENDAR',phase:2,minAct:4,maxAct:4,cooldownTurns:5,triggers:[{metric:'consolidationTurnsSurvived',op:'==',value:7}],choices:[]} as unknown as CompiledEventDef;
    expect(eventCooldownHours(e,QUARTER)).toBe(eventCooldownHours(e,MONTH));
    expect(dispatchCandidate(s,e)).toBe(true);
    s.triggeredEventHistory[e.id]=1;
    expect(dispatchCandidate(s,e)).toBe(false);
  });
  it('admits EV_V13_UPR_* uprising-night cards exclusively in act3b with 6-hour windows',()=>{
    const s=createInitialState('emerging_bureaucratic',12);
    s.act=3;s.clock=createClock('act3a');s.activeEventIds=[];s.eventInstances=[];s.triggeredEventHistory={};
    Object.assign(s.p1,{economicCrisis:66,bourgeoisChaos:58,spontaneity:66,soldierAlienation:52});
    const item = {id:'EV_V13_UPR_TEST', title:'城郊变电站与通讯机房夺权抢修',phase:1,minAct:3,maxAct:3, category:'起义之夜/能源交通',
      cooldownTurns:5,weight:1,triggers:[],choices:[{id:'A',label:'组织工人纠察队武装接管',stanceHint:'武装夺权',demand:{professionalStaff:1,members:20,helpers:40,durationHours:12,fixedCost:75},
      rule:{successNarrative:'机房顺利接管',failureNarrative:'遇敌阻击受挫',successEffects:{},failureEffects:{}}}],
      onTimeout:{effects:{},narrative:'错失六小时夺权窗口'},onDecline:{effects:{},narrative:'暂不介入'}} as unknown as CompiledEventDef;
    expect(isNightServiceEvent(item)).toBe(true);
    expect(dispatchCandidate(s,item)).toBe(false);
    s.clock=createClock('act3b');
    expect(dispatchCandidate(s,item)).toBe(true);
    expect(dispatchCandidate(s,{...item,id:'EV_P1_REGULAR'})).toBe(false);
    const quoted=periodDemand(s,item.choices[0].demand!,6);
    expect(quoted.durationHours).toBe(6);
    expect(quoted.members).toBeGreaterThan(0);
    expect(quoted.fixedCost).toBeGreaterThan(0);
    drawEvents(s);
    expect(s.eventInstances.length).toBeGreaterThan(0);
    expect(s.eventInstances.every(x=>x.eventId.startsWith('EV_V13_UPR_') && x.expiresAtHour-x.openedAtHour===6)).toBe(true);
    expect(continuationOrders({eventChoices:{example:'A'},emergencyFunding:[{id:'one',kind:'crisis_donation',amount:1}]})).toMatchObject({eventChoices:{},emergencyFunding:[],cadreDirectives:[]});
  });
  it('a quarter settles three consecutive months but advances the visible decision once',()=>{
    let s=createInitialState('emerging_bureaucratic',37);
    const at=6*MONTH;
    s.clock={...createClock('act4'),elapsedHours:at};
    s.phase=2;s.act=4;
    s.p2.unlocked=true;s.p2.takeoverTurn=s.turn;s.p2.consolidationHours=at;s.p2.consolidationTurnsSurvived=6;
    s.p2.cityMaintenance=75;
    s.finance.settledThroughHour=at;s.parliament.lastUpdatedHour=at;
    s.organization.lastUpdatedHour=at;s.strategicNetwork.lastUpdatedHour=at;
    s.activeEventIds=[];s.eventInstances=[];s.lastBudget=undefined;s.workforcePlan=undefined;
    const before=s;
    const orders={...createDefaultOrders(s),eventChoices:{},eventResponses:{},emergencyFunding:[],cadreDirectives:[]};
    s=stepTurn(s,orders);
    expect(s.clock.elapsedHours-before.clock.elapsedHours).toBe(QUARTER);
    expect(s.clock.decisionIndex-before.clock.decisionIndex).toBe(1);
    expect(s.turn-before.turn).toBe(1);
    const bills=s.decisionMonthlyBudgets!;
    expect(bills.map(b=>[b.startsAtHour,b.endsAtHour])).toEqual([[at,at+MONTH],[at+MONTH,at+2*MONTH],[at+2*MONTH,at+QUARTER]]);
    expect(bills.at(-1)!.projectedClosingCash+(bills.at(-1)!.eventAdjustment??0)).toBe(s.resources.funds);
  });
});
