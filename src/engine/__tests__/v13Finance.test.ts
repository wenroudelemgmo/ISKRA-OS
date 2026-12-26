import {describe,expect,it} from 'vitest';
import {createDefaultOrders, createInitialState, listCountries} from '../simulation';
import {availableWorkforce, effectiveServiceRegister} from '../workforcePlanner';
import {computeBudgetPreview, contributionBase, initializeConsolidationRegisters, previewPeriod} from '../operatingBudget';
import {syncOrganization} from '../organizationGrowth';
import {MONTH} from '../simulationClock';
import {periodDemand} from '../eventDeployment';
import type {EventResourceDemand} from '../../../data/schema/data_contract';

const fixture=()=>{
  const s=createInitialState('middle_income_semi_periphery',17);
  s.phase=2;s.act=4;s.clock.stage='act4';s.p2.takeoverTurn=1;
  s.organization.newcomers.push({count:11,eligibleAtHour:MONTH});
  s.parliament.nonaligned-=11;
  syncOrganization(s);
  return s;
};
const sum=(items:number[])=>items.reduce((n,v)=>n+v,0);

describe('v13 organization ledger and service register',()=>{
  it('opening defaults remain positive in all seven countries',()=>{
    for(const c of listCountries()){
      const s=createInitialState(c.id,1), b=computeBudgetPreview(s,createDefaultOrders(s,true));
      expect(b.operatingNet,c.id).toBeGreaterThan(0);
      expect(s.organization.serviceRegister).toBeUndefined();
      expect(s.finance.confirmedContributors).toBeUndefined();
    }
  });
  it('legacy P2 opens registers without changing previous cash or settlement; preview stays read-only',()=>{
    const s=fixture(), cash=s.resources.funds, finance=structuredClone(s.finance);
    const before=computeBudgetPreview(s,{},MONTH);
    expect(s.finance).toEqual(finance);expect(s.organization.serviceRegister).toBeUndefined();
    initializeConsolidationRegisters(s);
    const snapshot=structuredClone(s);
    initializeConsolidationRegisters(s);
    expect(s).toEqual(snapshot);
    expect(s.resources.funds).toBe(cash);
    const {confirmedContributors,...priorFinance}=s.finance;
    expect(priorFinance).toEqual(finance);
    expect(confirmedContributors).toEqual(contributionBase(s));
    expect(computeBudgetPreview(s,{},MONTH)).toEqual(before);
    expect(before.meta?.publicTreasuryStatus).toBe('unverified');
  });
  it('nominal roll expansion does not enlarge dispatch, central income, infrastructure, or existing allocation yield',()=>{
    const s=fixture();initializeConsolidationRegisters(s);
    const order=createDefaultOrders(s,true), other=structuredClone(s);
    const extraM=other.organization.veterans*9, extraH=other.organization.helpers*9;
    other.organization.veterans+=extraM;other.organization.helpers+=extraH;
    other.parliament.nonaligned-=extraM+extraH;syncOrganization(other);
    expect(other.resources.members).toBeGreaterThan(s.resources.members*5);
    expect(effectiveServiceRegister(other)).toEqual(effectiveServiceRegister(s));
    expect(availableWorkforce(other)).toEqual(availableWorkforce(s));
    expect(contributionBase(other)).toEqual(contributionBase(s));
    const a=previewPeriod(s,order,MONTH), b=previewPeriod(other,order,MONTH);
    expect(b.preview.income).toEqual(a.preview.income);
    expect(b.preview.expenses).toEqual(a.preview.expenses);
    expect(b.preview.fundingLimits).toEqual(a.preview.fundingLimits);
    expect(b.plan.available).toEqual(a.plan.available);
    const publicForum:EventResourceDemand={scope:'public_forum',professionalStaff:1,members:20,helpers:60,durationHours:8,fixedCost:1000};
    expect(periodDemand(other,publicForum,MONTH)).toEqual(periodDemand(s,publicForum,MONTH));
    expect(b.work).toEqual(a.work);
    expect(b.preview.meta?.registerAccounting?.rosterMembers).toBeGreaterThan(a.preview.meta!.registerAccounting!.rosterMembers);
    expect(b.preview.meta?.registerAccounting?.serviceMembers).toBe(a.preview.meta!.registerAccounting!.serviceMembers);
    for(const k of ['members','helpers','professionalStaff'] as const){
      expect(sum(b.plan.reservations.map(r=>r[k]))+b.plan.remaining[k]).toBe(b.plan.available[k]);
    }
  });
  it('public aid is not automatically charged as a strike: explicit organization relief remains paid and balanced',()=>{
    const s=fixture();initializeConsolidationRegisters(s);
    const base=computeBudgetPreview(s,{},MONTH);
    expect(base.expenses.relief).toBe(0);
    expect(base.meta?.reliefAccounting?.obligatoryHouseholdHours).toBe(0);
    const {bill}=previewPeriod(s,{reliefRecipients:8,reliefHours:24},MONTH);
    expect(bill.meta?.reliefAccounting?.billedHouseholdHours).toBe(192);
    expect(bill.meta?.reliefAccounting?.paid).toBe(bill.paid.relief);
    expect(bill.due.relief).toBeGreaterThan(0);
    expect(bill.openingCash+sum(Object.values(bill.income))).toBe(bill.plannedPayment+bill.projectedClosingCash);
    expect(bill.payableTotal).toBe(bill.plannedPayment+bill.unpaidObligations+bill.lostServices);
  });
  it('an explicit corrected registration can increase only the service or contribution side independently',()=>{
    const s=fixture();initializeConsolidationRegisters(s);
    s.organization.veterans+=500;s.parliament.nonaligned-=500;syncOrganization(s);
    const available=availableWorkforce(s), contrib=contributionBase(s);
    s.organization.serviceRegister!.members+=100;
    expect(availableWorkforce(s).members).toBeGreaterThan(available.members);
    expect(contributionBase(s)).toEqual(contrib);
    const after=availableWorkforce(s);
    s.finance.confirmedContributors!.members+=100;
    expect(contributionBase(s).members).toBe(contrib.members+100);
    expect(availableWorkforce(s)).toEqual(after);
  });
});
