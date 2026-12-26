/** Paired UI/economy smoke simulation. Writes JSONL to stdout. No state mutation outside stepTurn. */
import { createDefaultOrders, createInitialState, stepTurn, buildClientView, listCountries, assertAllInvariants } from '../src/engine';
import { strategyOrders, strategies } from './run-montecarlo';
import {readFileSync} from 'node:fs';
import { canonicalEventKey } from '../src/engine/eventDeployment';
const claims:Record<string,Record<string,number>>=JSON.parse(readFileSync(process.argv.slice(4).find(arg=>arg!=='--rows')??'data/events/current_claims.json','utf8'));
const editorial:{cards:Record<string,{other?:[string,string,number][]}>}=JSON.parse(readFileSync(process.argv[5]??'data/events/semantic_review.json','utf8'));
const samples=Number(process.argv[2]??4), start=Number(process.argv[3]??1);
if(!Number.isSafeInteger(samples)||samples<1||!Number.isSafeInteger(start)) throw Error('invalid sample');
import {auditView} from '../src/engine/viewAudit';
const totals={frames:0,impossible:0,premises:0,leaks:0,ledger:0,rebuilding:0,empty:0};
for(const c of listCountries()) for(const mode of [...strategies,'default','light'] as const) for(let seed=start;seed<start+samples;seed++){
  let s=createInitialState(c.id,seed);
  for(let turn=1;turn<=280;turn++){
    assertAllInvariants(s);
    const o=mode==='default'||mode==='light'?createDefaultOrders(s):strategyOrders(s,mode);
    if(mode==='light') for(const v of Object.values(o.allocations)){v.members=Math.floor(v.members*.65);v.helpers=Math.floor(v.helpers*.65)}
    const v=buildClientView(s,o),p=s.p1,b=v.budgetPreview!,cash=s.resources.funds;
    const cards=v.activeEvents;
    const impossible=cards.filter(x=>/物价失控|物价脱缰/.test(x.summary)&&p.inflationRate!<75).map(x=>canonicalEventKey(x.id));
    const premiseViolations=cards.filter(x=>Object.entries(claims[canonicalEventKey(x.id)]??{}).some(([k,min])=>Reflect.get(p,k)<min)).map(x=>canonicalEventKey(x.id));
    const additionalViolations=cards.filter(x=>(editorial.cards[canonicalEventKey(x.id)]?.other??[]).some(([k,op,v])=>op==='=='?Reflect.get(s.p2,k)!==v:Reflect.get(s.p2,k)>v)).map(x=>canonicalEventKey(x.id));
    auditView(v);
    const {nationalProfile,budgetPreview,lastBudgetSummary,hardLedger,...hidden}=v;
    const leak=/[%％]|\/\s*100/.test(JSON.stringify(hidden));
    const prev=v.lastBudgetSummary;
    const delta=prev?prev.openingCash+prev.totalIncome-prev.plannedPayment+prev.eventAdjustment-prev.closingCash:0;
    const row={country:c.id,name:c.codeName,seed,mode,turn:s.turn,day:s.clock.elapsedHours/24,stage:s.clock.stage,act:s.act,ending:s.ending?.endingId??null,members:s.resources.members,helpers:s.organization.helpers,central:s.organization.centralActive,local:s.organization.local.active,cash,crisis:p.economicCrisis,prices:p.inflationRate,deficit:p.fiscalDeficit,spontaneity:p.spontaneity,pressure:p.policeStingMeter,net:Object.values(b.income).reduce((a,z)=>a+z,0)-b.income.emergency-b.payableTotal,debt:p.debtStress,flight:p.capitalFlight,centPosts:s.organization.centralActive+s.organization.centralUnavailable,localPosts:s.organization.local.active+s.organization.local.unavailable,additionalViolations,premiseViolations,cards:cards.map(x=>canonicalEventKey(x.id)),impossible,leak,delta};
    totals.frames++;totals.impossible+=impossible.length;
    totals.premises+=premiseViolations.length+additionalViolations.length;
    totals.leaks+=Number(leak);totals.ledger+=Math.abs(delta);
    if(s.phase===2&&!s.ending){totals.rebuilding++;totals.empty+=Number(!cards.length)}
    if(process.argv.includes('--rows')||impossible.length||premiseViolations.length||additionalViolations.length||leak||delta)console.log(JSON.stringify(row));
    if(s.ending || turn===280)break;
    s=stepTurn(s,o);
  }
}
console.log(JSON.stringify(totals));
if(totals.impossible||totals.premises||totals.leaks||totals.ledger||!totals.rebuilding||totals.empty/totals.rebuilding>=.95)throw Error('前提、可见性、收支或重建来件异常');
