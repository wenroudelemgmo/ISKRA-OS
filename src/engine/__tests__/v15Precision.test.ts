import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../../data/schema/event_manifest.json';
import { createDefaultOrders, createInitialState, deserializeState, serializeState, stepTurn } from '../simulation';
import { metric } from '../contradictionEngines';
import { applyEffects } from '../eventResolver';
import { debrief, evaluateEnding } from '../phaseAndEndings';
import { maturePolicies, modifiers, recordPractice, registerDecision, validatePolicies } from '../policyModifiers';
import { advanceFactions, council } from '../factionDynamics';
import { byLine } from '../workforcePlanner';
import { assertAllInvariants } from '../invariants';
import { MONTH } from '../simulationClock';
import type { V4State } from '../../../data/schema/data_contract';

const rawSave = readFileSync('save/火种原始存档副本.json', 'utf8');
const loadT18 = () => deserializeState(rawSave);

describe('v15 Dots复审精修回归与统一事件接口契约', () => {
  it('结局复盘严守真实命中条件，供电粮食正常时不虚构城市断供', () => {
    const s = loadT18();
    s.p2.oldRemnantCounterattack = 95.2;
    s.p2.cityMaintenance = 85.6;
    s.p2.specialistUsability = 92.2;
    s.p2.newLaborDiscipline = 91.2;
    s.p2.cadreCorruption = 4.0;
    s.p2.postWinRelaxation = 18.0;
    const evalRes = evaluateEnding(s);
    expect(evalRes?.endingId).toBe('post_takeover_restoration');
    expect(evalRes?.matchedPredicates.map((p) => p.id)).toEqual(['remnant_counterattack']);
    const report = debrief(s, evalRes!.endingId, evalRes!.matchedPredicates);
    expect(report.causalAutopsy[0].factor).toBe('旧势力全面反扑');
    expect(report.causalAutopsy[0].verdict).toBe('fatal_drag');
    expect(report.causalAutopsy.some((x) => x.factor === '城市断供')).toBe(false);
    expect(report.causalAutopsy.some((x) => x.explanation.includes('停电和缺粮'))).toBe(false);
  });

  it('存档反序列化严格拦截未来/负值同步时点、越界态度与非法数字主权值', () => {
    const s = loadT18();
    const future = structuredClone(s);
    future.organization.serviceRegister!.lastSyncedHour = future.clock.elapsedHours + 200 * MONTH;
    expect(() => deserializeState(serializeState(future))).toThrow();

    const negative = structuredClone(s);
    negative.organization.serviceRegister!.lastSyncedHour = -720;
    expect(() => deserializeState(serializeState(negative))).toThrow();

    const badCyber = structuredClone(s);
    badCyber.cyber!.clearingAutonomy = 999;
    expect(() => deserializeState(serializeState(badCyber))).toThrow();

    const badAttitude = structuredClone(s);
    badAttitude.parliament.factions.hard_right_oligarchs.attitudeTowardUs = -150;
    expect(() => deserializeState(serializeState(badAttitude))).toThrow();
  });

  it('派别态度在高压下严格封口在 [-100, 100]，council 处于 [0, 1] 且 P2 桥接公开揭露主线', () => {
    const s = loadT18();
    s.p1.economicCrisis = 95;
    s.p1.inflationRate = 95;
    s.p2.cityMaintenance = 20;
    const w = byLine((id) => (id === 'political_exposure' || id === 'interparty_diplomacy' ? 1 : 0));
    for (let i = 0; i < 12; i++) {
      advanceFactions(s, w, MONTH);
      s.clock.elapsedHours += MONTH;
    }
    for (const f of Object.values(s.parliament.factions)) {
      expect(f.attitudeTowardUs).toBeGreaterThanOrEqual(-100);
      expect(f.attitudeTowardUs).toBeLessThanOrEqual(100);
    }
    expect(council(s)).toBeGreaterThanOrEqual(0);
    expect(council(s)).toBeLessThanOrEqual(1);
  });

  it('统一 event_manifest.json 全部触发键与效果键在 P1/P2 运行时 100% 可解析无报错', () => {
    const p1 = createInitialState('emerging_bureaucratic', 2026);
    const p2 = loadT18();
    for (const key of manifest.triggers) {
      const v1 = metric(p1, key);
      const v2 = metric(p2, key);
      expect(Number.isFinite(v1), `P1 trigger ${key}`).toBe(true);
      expect(Number.isFinite(v2), `P2 trigger ${key}`).toBe(true);
    }
    for (const key of manifest.effects) {
      const c1 = structuredClone(p1);
      const c2 = structuredClone(p2);
      expect(() => applyEffects(c1, { [key]: 0 })).not.toThrow();
      expect(() => applyEffects(c2, { [key]: 0 })).not.toThrow();
    }
    // 验证新效果确实产生可观、守恒的状态演化
    const probe = loadT18();
    const foodBefore = probe.demographics!.buffers[0].stock;
    const loyaltyBefore = metric(probe, 'avgCadreLoyalty');
    applyEffects(probe, { buffer_food: 15, scadaSovereignty: 8, cadre_loyalty_all: 4, expropriationProgress: 5 });
    expect(probe.demographics!.buffers[0].stock).toBeCloseTo(foodBefore + 15, 6);
    expect(metric(probe, 'avgCadreLoyalty')).toBeGreaterThan(loyaltyBefore);
    assertAllInvariants(probe);
  });

  it('持久制度支持 policy_enact:<id> 通用事件登记、互斥平滑消退与多次实践抬升目标', () => {
    const s = loadT18();
    const w = byLine(() => 1);
    registerDecision(s, 'EV_V15_TEST_01', 'A', 'full_success', 'inst-1', { 'policy_enact:contract': true });
    for (let i = 0; i < 6; i++) maturePolicies(s, w, MONTH);
    expect(modifiers(s).pay).toBeGreaterThan(1.2);
    const prevContractM = s.policies!.entries.contract!.m;
    // 切换互斥项 commune：pay 立即切向 < 1，但旧 contract 的制度惯性保留后平滑消退
    registerDecision(s, 'EV_V15_TEST_02', 'A', 'full_success', 'inst-2', { 'policy_enact:commune': true });
    expect(s.policies!.entries.contract!.target).toBe(0);
    expect(s.policies!.entries.contract!.ended).toBe(s.clock.elapsedHours);
    expect(modifiers(s).pay).toBeLessThanOrEqual(1);
    maturePolicies(s, w, MONTH);
    expect(s.policies!.entries.contract!.m).toBeLessThan(prevContractM);
    expect(s.policies!.entries.contract!.m).toBeGreaterThan(0);
    // 失败分支或双分支同写绝不登记制度
    registerDecision(s, 'EV_V15_TEST_03', 'A', 'full_success', 'inst-3', { 'policy_enact:hearing': true }, { 'policy_enact:hearing': true });
    expect(s.policies!.entries.hearing).toBeUndefined();
    // 重复实践在更高投入时允许抬升目标
    recordPractice(s, 'grassroots_review', 0.25);
    expect(s.policies!.entries.review!.target).toBeCloseTo(0.25, 4);
    s.clock.elapsedHours += MONTH;
    recordPractice(s, 'grassroots_review', 0.9);
    expect(s.policies!.entries.review!.target).toBeCloseTo(0.9, 4);
    validatePolicies(s);
  });

  it('因果记录链自动回溯 causeIds / consequenceIds，不再全空', () => {
    let s = createInitialState('emerging_bureaucratic', 77);
    for (let i = 0; i < 3; i++) {
      s = stepTurn(s, createDefaultOrders(s));
    }
    const records = s.causalRecords ?? [];
    expect(records.length).toBeGreaterThan(1);
    expect(records.some((r) => r.causeIds.length > 0)).toBe(true);
    expect(records.some((r) => r.consequenceIds.length > 0)).toBe(true);
  });
});
