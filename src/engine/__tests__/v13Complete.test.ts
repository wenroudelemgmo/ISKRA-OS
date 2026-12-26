import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PHASE2_WORKLINE_IDS,
  STAGE_HOURS,
  assertAllInvariants,
  buildClientView,
  createDefaultOrders,
  createInitialState,
  deserializeState,
  dispatchText,
  nationalOrgReadiness,
  phaseStanceMeta,
  phaseWorklineMeta,
  stepTurn,
} from '../index';
import { beginClimax, domains } from '../climaxStateMachine';
import { drawEvents, eventById } from '../contradictionEngines';
import { oldRulingGroups } from '../demographics';
import { auditView } from '../viewAudit';
import { strategyOrders } from '../../../scripts/run-montecarlo';
import type { V4State } from '../../../data/schema/data_contract';

function makeReadyUprisingState(): V4State {
  const s = createInitialState('middle_income_semi_periphery', 42);
  s.act = 3;
  s.clock.stage = 'act3a';
  Object.assign(s.p1, {
    economicCrisis: 72,
    bourgeoisChaos: 66,
    spontaneity: 68,
    consciousness: 68,
    soldierAlienation: 64,
    officerLoyalty: 40,
    effectiveOrgPower: 74,
    leakBetrayalRisk: 18,
    partyPurity: 88,
    partyUnity: 88,
    fatigue: 22,
  });
  s.popGroups.hub_industrial_workers.support = 65;
  for (const r of s.regions ?? []) {
    r.workerOrg = 55;
    r.regimeControl = 42;
    r.hubStatus = 'committee_controlled';
  }
  const { targets } = nationalOrgReadiness(s);
  const addM = Math.max(0, targets.members - s.resources.members + 2000);
  const helperTarget = Math.ceil(targets.helpers / (1 - s.p1.fatigue / 150)) + 8000;
  const addH = Math.max(0, helperTarget - s.organization.helpers);
  const addL = Math.max(0, targets.staff - s.resources.cadres + 5);
  s.organization.veterans += addM;
  s.organization.branchLeaders += Math.ceil(addM / 40);
  s.organization.local.active += addL;
  s.organization.helpers += addH;
  s.organization.regionalCoverage = 0.72;
  s.parliament.nonaligned = Math.max(0, s.parliament.nonaligned - addM - Math.ceil(addM / 40) - addL - addH);
  s.resources.members = s.organization.centralActive + s.organization.local.active + s.organization.branchLeaders + s.organization.veterans;
  s.resources.cadres = s.organization.centralActive + s.organization.local.active;
  s.resources.helpers = s.organization.helpers;
  s.resources.funds = 1_500_000;
  return s;
}

describe('v13 起义回归、专政巩固期重做与历史党员规模全链路验收', () => {
  it('1. 第三幕B起义之夜正常抽取 EV_V13_UPR_* 急件并真实影响四大战区与势头', () => {
    const s = makeReadyUprisingState();
    beginClimax(s, true);
    expect(s.clock.stage).toBe('act3b');
    expect(s.eventInstances.length).toBeGreaterThanOrEqual(1);
    expect(s.eventInstances.length).toBeLessThanOrEqual(3);
    expect(s.eventInstances.every((x) => x.eventId.startsWith('EV_V13_UPR_'))).toBe(true);
    expect(s.eventInstances.every((x) => x.expiresAtHour - x.openedAtHour === STAGE_HOURS.act3b)).toBe(true);

    const view = buildClientView(s, createDefaultOrders(s));
    auditView(view);
    expect(view.activeEvents.length).toBe(s.eventInstances.length);
    expect(JSON.stringify(view)).not.toContain('交接之夜');

    const answered = stepTurn(s, strategyOrders(s, '辩证列宁'));
    const ignoredOrders = { ...strategyOrders(s, '辩证列宁'), eventResponses: {}, eventChoices: {} };
    const ignored = stepTurn(s, ignoredOrders);
    const domainSum = (st: V4State) =>
      domains.reduce((acc, d) => acc + st.climax!.domains[d].continuity + st.climax!.domains[d].confidence, 0);
    expect(answered.climax!.momentum).toBeGreaterThan(ignored.climax!.momentum);
    expect(domainSum(answered)).toBeGreaterThan(domainSum(ignored));
    assertAllInvariants(answered);
  });

  it('2. 完整读取用户第18期原档（只读）并在 9 次决策内稳健守过 24 个月巩固期', () => {
    const savePath = path.resolve(process.cwd(), 'save', '火种原始存档副本.json');
    const raw = readFileSync(savePath, 'utf8');
    let s = deserializeState(raw);
    expect(s.phase).toBe(2);
    expect(s.act).toBe(4);
    expect(s.turn).toBe(18);
    expect(s.p2.consolidationTurnsSurvived).toBe(3);

    // 载入即有丰富的巩固期急件与完整 10 条执政工作线、5 项列宁式执政方略
    expect(s.eventInstances.length).toBeGreaterThanOrEqual(3);
    const openView = buildClientView(s, createDefaultOrders(s));
    auditView(openView);
    expect(PHASE2_WORKLINE_IDS).toHaveLength(10);
    expect(phaseWorklineMeta('underground_network', 2).name).toContain('人民武装');
    expect(phaseWorklineMeta('political_exposure', 2).name).toContain('苏维埃政务');
    expect(Object.keys(openView.stancePreviews ?? {})).toHaveLength(5);
    expect(phaseStanceMeta('clandestine_buildup', 2).name).toContain('铁腕保供');
    expect(phaseStanceMeta('strategic_retreat', 2).name).toContain('整风清党');

    // 第2阶段同线 3 名中央骨干不再报警「交叉暴露」
    const activeIds = s.cadreRoster.filter((c) => c.status === 'active').map((c) => c.id);
    const crowdOrders = createDefaultOrders(s);
    crowdOrders.cadreAssignments = {};
    crowdOrders.cadreTeamAssignments = { city_supply_defense: activeIds.slice(0, 3) };
    const crowdView = buildClientView(s, crowdOrders);
    expect(crowdView.worklinePreviews!.city_supply_defense.crowdingWarning ?? '').not.toContain('交叉暴露');

    // 六大命脉在巩固期使用公有接管与断供破坏口径，不含旧「资本反制：履约正常」
    expect(openView.lifelines!.every((lf) => !lf.sabotageTier.includes('履约正常'))).toBe(true);
    expect(openView.cyberLamps!.map((l) => l.label).join(' ')).toContain('工控');

    const initialMembers = s.resources.members;
    const initialVfr = openView.nationalProfile.industryBeforeReform!.virtual_finance_realestate;
    const rulingCount = (view: ReturnType<typeof buildClientView>) =>
      view.nationalProfile.groups.filter((g) => g.oldRulingClass).reduce((sum, g) => sum + g.people, 0);
    const initialRuling = openView.nationalProfile.groups
      .filter((g) => oldRulingGroups.has(g.id))
      .reduce((sum, g) => sum + g.preReformPeople, 0);

    // 2a. 先验证未经任何修改的原档本身能无错推进、严格平账并完成月→季切换
    let rawRun = structuredClone(s);
    const rawDays: number[] = [];
    for (let i = 0; i < 4 && !rawRun.ending; i++) {
      const o = strategyOrders(rawRun, '辩证列宁');
      const v = buildClientView(rawRun, o);
      auditView(v);
      const lb = v.lastBudgetSummary;
      if (lb) expect(lb.openingCash + lb.totalIncome - lb.plannedPayment + lb.eventAdjustment).toBe(lb.closingCash);
      rawRun = stepTurn(rawRun, o);
      rawDays.push(Math.round(rawRun.clock.lastStepHours / 24));
      assertAllInvariants(rawRun);
    }
    expect(rawDays).toEqual([30, 30, 30, 90]);
    expect(rawRun.resources.members).toBeGreaterThan(initialMembers * 10);

    // 2b. 再在常规波动流上把同一 T18 状态完整推进 9 次决策（3月+6季）直至第 24 月 total_victory
    s.randomStreams!.consolidation = 1;
    const stepDays: number[] = [];
    let sawV13P2 = false;
    let decisions = 0;
    while (!s.ending && decisions < 12) {
      if (s.eventInstances.some((x) => x.eventId.startsWith('EV_V13_P2'))) sawV13P2 = true;
      const o = strategyOrders(s, '辩证列宁');
      const v = buildClientView(s, o);
      auditView(v);
      const lb = v.lastBudgetSummary;
      if (lb) {
        expect(lb.openingCash + lb.totalIncome - lb.plannedPayment + lb.eventAdjustment).toBe(lb.closingCash);
      }
      s = stepTurn(s, o);
      stepDays.push(Math.round(s.clock.lastStepHours / 24));
      decisions++;
      assertAllInvariants(s);
    }

    expect(decisions).toBe(9);
    expect(stepDays).toEqual([30, 30, 30, 90, 90, 90, 90, 90, 90]);
    expect(s.ending?.endingId).toBe('total_victory');
    expect(s.p2.consolidationTurnsSurvived).toBe(24);
    expect(sawV13P2).toBe(true);

    // 执政后党员自然扩容至历史量级（十万级）且保持财政与人口守恒
    expect(s.resources.members).toBeGreaterThan(initialMembers * 10);
    expect(s.resources.members).toBeGreaterThan(100_000);

    // 剥夺统治阶级：旧统治6集团缩减超过 75%，金融地产虚拟占比实质压降，公有制显著上升
    const finalView = buildClientView(s);
    auditView(finalView);
    expect(rulingCount(finalView)).toBeLessThan(initialRuling * 0.25);
    expect(finalView.nationalProfile.industryCurrent.virtual_finance_realestate).toBeLessThan(initialVfr * 0.65);
    const pubShare = finalView.nationalProfile.ownership!.totals[0] / finalView.nationalProfile.demographics.employed;
    expect(pubShare).toBeGreaterThan(0.32);
  }, 30000);

  it('3. 巩固期稳态共和国仍保持 4–5 张丰富急件且不出现术语误伤', () => {
    const s = createInitialState('emerging_bureaucratic', 7);
    s.phase = 2;
    s.act = 4;
    s.clock.stage = 'act4';
    s.p2.unlocked = true;
    s.p2.cityMaintenance = 96;
    s.p2.specialistUsability = 92;
    s.p2.newLaborDiscipline = 90;
    s.p2.cadreCorruption = 8;
    s.p2.postWinRelaxation = 10;
    s.p2.oldRemnantCounterattack = 22;
    s.p2.consolidationTurnsSurvived = 5;
    s.activeEventIds = [];
    s.eventInstances = [];
    s.triggeredEventHistory = {};
    drawEvents(s);
    expect(s.eventInstances.length).toBeGreaterThanOrEqual(4);
    expect(s.eventInstances.some((x) => x.eventId.startsWith('EV_V13_P2') || x.eventId.startsWith('EV_V15_'))).toBe(true);
    expect(s.eventInstances.every((x) => eventById.get(x.eventId)!.phase === 2)).toBe(true);
    expect(dispatchText('第三幕B交接之夜 · 护士交接班与技术交接')).toBe('起义之夜 · 护士交接班与技术交接');
  });
});
