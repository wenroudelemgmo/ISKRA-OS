import claims from '../../../data/events/current_claims.json';
const hardClaims:Record<string,Record<string,number>>=claims;
import {currentClaimsHold} from '../worldPremises';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WindowFrame } from '../../client/components/WindowFrame';
import {
  activeProfessionals,
  fundingLimits, resolveStepHours, previewPeriod, isEditorialTopicEligible, competenceMultiplier,
  aggregate,
  aggregateByClass,
  aggregateByOccupation,
  assertAllInvariants,
  availableWorkforce,
  buildClientView,
  climaxView,
  computeBudgetPreview,
  computeRegionalHubControl,
  createDefaultOrders,
  createInitialState,
  CYBER_OP_META,
  DAY,
  deserializeState,
  domains,
  domainScore,
  EDITORIAL_META,
  EVENT_CHOICE_RULES,
  evaluateStances, deriveStancePlan,
  factionOverview,
  getEventChoiceDemand,
  inheritStandingOrders,
  LIFELINE_META,
  listCountries,
  MONTH,
  nationalOrgReadiness,
  networkSummary,
  orgSummary,
  planWorkforce,
  pressAgenda,
  QUARTER,
  readyForUprising,
  serializeState,
  STAGE_HOURS,
  stageLamps,
  stageView,
  stepTurn,
  TOPIC_PROFILE,
  totalMembers,
  uprisingChecks,
  validateStances,
} from '../index';
import { advanceGroups, groupIds, ideologies } from '../classMatrix';
import { advanceEconomy, fiscalCapacity } from '../politicalEconomy';
import { advanceInternational, blockadePressure } from '../internationalSystem';
import { advanceCadres, changeCadres, specialtyMultiplier } from '../cadreRoster';
import { advanceRegions, isCore, openSupply, secured, supplyLoss } from '../regionalNodes';
import { advanceCyber, meshCoverage, profilingRisk, publicReach } from '../cyberSurveillance';
import { lifelineIds, networkLeverage, projectLifelines } from '../modernSupplyChain';
import { derive, lines } from '../partySystem';
import { consolidate, currentAct, debrief, determineEnding } from '../phaseAndEndings';
import { drawEvents, eventAllowed, eventById, events, metric, plant, settleTags } from '../contradictionEngines';
import { applyEffects, prepScore, resolveEvents } from '../eventResolver';
import { publishEditorial } from '../propagandaDesk';
import { buildEditorialDrafts, resolveEditorialDraft, eventCatalog } from '../index';
import { recordPressDispatch } from '../factionDynamics';
import editorial from '../../../data/narrative/editorial_issues.json';
import compiled from '../../../data/events/events_compiled.json';
import { dispatchText } from '../metadata';
import { buildActiveEvents, publishReports } from '../translator';
import { advanceOrganization, enrollTraining } from '../organizationGrowth';
import { canonicalEventKey, clientEventKey, periodDemand } from '../eventDeployment';
import { fundedActivity, preparePeriod, settleBudget } from '../operatingBudget';
import { advanceFactions, factionIds, recordEventDiplomacy, registerCommitment } from '../factionDynamics';
import { advanceStrategicNetwork, computeCityMaintenanceImpact } from '../strategicNetwork';
import { advanceClimax, beginClimax } from '../climaxStateMachine';
import { advanceClock, createClock, decayForHours, naturalSteps, probForHours, relax } from '../simulationClock';
import { fulfillment, gradeExecution, resolveDeploymentBatch, validateChoices } from '../eventDeployment';
import { play, strategyOrders, traceCountry } from '../../../scripts/run-montecarlo';
import balance from '../../../data/balance/v4_balance.json';
import type {
  CompiledEventDef,
  DelayedTag,
  EditorialTopicId,
  SimulationState,
  V4State,
} from '../../../data/schema/data_contract';

const initial = (seed = 1) => createInitialState('middle_income_semi_periphery', seed);
const blank = (s: SimulationState) => strategyOrders(s, '躺平拖延');

const forbidden = /MVP|测试|原型|系统|参数|作为|AI|玩家|游戏提示|[%％]|\/\s*100|油印|发传单|军列/;
const allowedNumericPath = /^(?:(?:mobileRemaining|eventLockedWorkforce|worklineOverbooked)\.(?:professionalStaff|members|helpers)|workforceBreakdown\.(?:rosterMembers|rosterHelpers|rosterCentral|rosterLocal|availableMembers|availableHelpers|availableCentral|availableLocal|standingMembers|standingHelpers|standingCentral|standingLocal|standingDeployedMembers|standingDeployedHelpers|standingDeployedLocal|eventLockedMembers|eventLockedHelpers|eventLockedCentral|eventLockedLocal|freeCentral|freeLocal|mobileMembers|mobileHelpers)|lastBudgetSummary\.(?:turn|periodDays|openingCash|totalIncome|eventGrants|payableTotal|plannedPayment|unpaidObligations|lostServices|eventAdjustment|closingCash|(?:eventCashLogs|tagCashLogs)\.\d+\.amount)|worklinePreviews\.[a-z_]+\.(?:powerLevel|cadreCount|matchedSpecialtyCount|deployedMembers|deployedHelpers|deployedLocalStaff)|stancePreviews\.[a-z_]+\.intensity|lastTurnSummary\.turn|turn|phase|act|maxRecommendedWorklines|resources\.(?:cadres|members|helpers|funds)|hardLedger\.(?:ourDonorGroups|rivalCentristDonorGroups|ourUndergroundNodes|lostContactCount)|channelFeed\.\d+\.turn|dualDossier\.(?:byClass|byOccupation)\.\d+\.moodLevel|(?:editorialArchive\.\d+|latestEditorial)\.(?:turn|issueNumber|publishedAtHour|verifiedReports)|clock\.(?:elapsedHours|decisionIndex|stageEnteredAtHour|lastStepHours)|orgSummary\.(?:formalMembers|helpers|professionalStaff|branchLeaders|training|centralActive|localActive|trainingBranch|trainingProfessional|cellCapacityMembers|cellSubjectMembers|availablePromotionSeats|vettingCapacityPerPeriod|promotableLeaderPool|secretCoreLinesCovered|secretCoreLinesTotal|available\.(?:professionalStaff|members|helpers))|budgetPreview\.(?:openingCash|restrictedCash|spendableCash|projectedSpendableCash|meta\.(?:periodDays|staffCount|centralCount|localCount|monthlyStipendPerStaff|profTrainees|branchTrainees|obligatoryReliefHeads|upfrontIncome|deferredIncome)|fundingLimits\.(?:armed_expropriation|foreign_covert_aid|crisis_donation|wartime_voucher)|payableTotal|plannedPayment|unpaidObligations|projectedClosingCash|income\.(?:dues|helperDonations|legalBusiness|sympathizers|eventGrants|emergency)|expenses\.(?:professionalStaff|supportedStaff|fieldAllowance|worklineMaterials|infrastructure|relief|emergencyResponses|training|debtService|campaigns|worklines\.[a-z_]+))|standingOrders\.(?:reserveMembers|reserveHelpers|allocations\.[a-z_]+\.(?:members|helpers|localStaff|hours))|climaxView\.round|activeEvents\.\d+\.responseRequirements\.\d+\.(?:estimatedCost|demand\.(?:professionalStaff|members|helpers|durationHours|fixedCost)))$/;

function auditView(view: ReturnType<typeof buildClientView>) {
  function visit(node: unknown, path: string) {
    if (typeof node === 'number' && (path.startsWith('ending.') ? !Number.isFinite(node) : !allowedNumericPath.test(path) || !Number.isSafeInteger(node))) {
      throw new Error('未公开的读数：' + path + ' = ' + node);
    }
    if (typeof node === 'string' && forbidden.test(node)) {
      throw new Error('稿件漏校：' + path + ' ' + node);
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) visit(v, path ? path + '.' + k : k);
    }
  }
  visit(view, '');
}

function checkMatrix(s: SimulationState) {
  expect(Object.keys(s.popGroups)).toHaveLength(15);
  expect(aggregate(s.popGroups).weight).toBeCloseTo(1, 12);
  for (const g of Object.values(s.popGroups)) {
    expect(g.popShare).toBeGreaterThanOrEqual(0);
    expect(Math.abs(g.support)).toBeLessThanOrEqual(100);
    const v = Object.values(g.ideology);
    expect(v).toHaveLength(6);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    expect(v.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
  }
  expect(s.p1.profitRate).toBeCloseTo((1 - s.p1.wageShare) / s.p1.capitalOutputRatio, 12);
  expect(() => serializeState(s)).not.toThrow();
}

function checkView(s: SimulationState, view = buildClientView(s)) {
  expect(view.dualDossier.byClass).toHaveLength(4);
  expect(view.dualDossier.byOccupation).toHaveLength(7);
  expect(view.stageLamps && view.stageLamps.length).toBeGreaterThan(0);
  auditView(view);
  if (!s.ending) {
    for (const key of ['p1', 'p2', 'history', 'popGroups', 'rngState', 'delayedTags', 'params', 'finance', 'organization', 'parliament']) {
      expect(view).not.toHaveProperty(key);
    }
  }
}

function makeReadyAct3A(seed = 7): V4State {
  const s = initial(seed);
  const o = s.organization;
  const needVeterans = Math.max(0, 4200 - o.veterans);
  o.veterans += needVeterans;
  s.parliament.nonaligned -= needVeterans;
  // 成熟组织的支部已按十五人一组配齐书记，从老党员中转任。
  const leaders = Math.max(0, Math.ceil((o.veterans - 15 * o.branchLeaders) / 16));
  o.veterans -= leaders;
  o.branchLeaders += leaders;
  const needHelpers = Math.max(0, 45000 - o.helpers);
  o.helpers += needHelpers;
  s.parliament.nonaligned -= needHelpers;
  const needLocal = Math.max(0, 14 - o.local.active);
  o.local.active += needLocal;
  s.parliament.nonaligned -= needLocal;
  o.regionalCoverage = 0.72;
  s.resources.funds = 80000;
  s.p1.economicCrisis = 72;
  s.p1.bourgeoisChaos = 68;
  s.p1.spontaneity = 74;
  s.p1.consciousness = 70;
  s.p1.soldierAlienation = 72;
  s.p1.officerLoyalty = 42;
  s.p1.partyPurity = 78;
  s.p1.partyUnity = 78;
  s.p1.peripheralCoverage = 76;
  s.p1.undergroundResilience = 74;
  s.p1.legalBaggage = 8;
  s.p1.policeStingMeter = 12;
  s.p1.preparedness.hub_factory_cells = 82;
  s.p1.preparedness.peripheral_mutual_aid = 78;
  s.p1.preparedness.intel_audit_discipline = 78;
  s.p1.preparedness.underground_network = 78;
  s.popGroups.hub_industrial_workers.support = 72;
  s.popGroups.hub_industrial_workers.ideology.socialist = 55;
  s.popGroups.hub_industrial_workers.ideology.bourgeois = 15;
  s.popGroups.hub_industrial_workers.ideology.petty_bourgeois = 15;
  s.popGroups.hub_industrial_workers.ideology.nationalist = 5;
  s.popGroups.hub_industrial_workers.ideology.anarchist = 5;
  s.popGroups.hub_industrial_workers.ideology.feudal_religious = 5;
  for (const r of s.regions ?? []) {
    r.workerOrg = 68;
    r.unrest = 64;
    r.regimeControl = 26;
    r.hubStatus = 'committee_controlled';
  }
  for (const n of s.strategicNetwork.nodes) {
    n.institutionalTrust = 72;
    n.serviceCapacity = 82;
    n.disruption = 18;
  }
  s.act = 3;
  s.clock.stage = 'act3a';
  s.resources.cadres = activeProfessionals(o);
  s.resources.members = totalMembers(o);
  s.resources.helpers = o.helpers;
  derive(s);
  projectLifelines(s);
  assertAllInvariants(s);
  return s;
}

function afterTransfer(seed = 1): V4State {
  let s = makeReadyAct3A(seed);
  const o0 = createDefaultOrders(s);
  o0.transitionRequest = 'begin_climax';
  o0.climaxOrders = [];
  s = stepTurn(s, o0);
  expect(s.clock.stage).toBe('act3b');
  for (let i = 0; i < 5 && s.clock.stage === 'act3b' && !s.ending; i++) {
    const o = strategyOrders(s, '辩证列宁');
    s = stepTurn(s, o);
  }
  expect(s.clock.stage).toBe('act4');
  expect(s.phase).toBe(2);
  assertAllInvariants(s);
  return s;
}

describe('v9 月度推进与部署联动',()=>{
  it('自然年末检查维拉尼亚扩员、收支与反扑，按自然日取样',()=>{
    const trace=traceCountry();
    const year=trace.find(x=>x.days===360)!;
    expect(year.members).toBeGreaterThanOrEqual(1300);
    expect(year.members).toBeLessThanOrEqual(2200);
    expect(year.helpers).toBeGreaterThanOrEqual(18000);
    expect(year.helpers).toBeLessThanOrEqual(35000);
    expect(year.raidCount).toBeGreaterThanOrEqual(2);
    expect(year.raidCount).toBeLessThanOrEqual(6);
    expect(year.maxHeat).toBeGreaterThan(10);
    expect(trace.every(x=>x.funds>0)).toBe(true);
    const transition=trace.find(x=>x.stage==='act2')!.turn;
    expect(transition).toBeGreaterThanOrEqual(4); expect(transition).toBeLessThanOrEqual(6);
  });

  it('七国连续十三期核对冷却、完整视图、实际晋升和月度时钟',()=>{
    for(const country of listCountries()){
      let s=createInitialState(country.id,1);
      const seen=new Map<string,number>();
      for(let t=1;t<=13;t++){
        expect(s.turn).toBe(t);
        expect(s.organization.local.active).toBeGreaterThanOrEqual(2*s.organization.centralActive);
        const orders=strategyOrders(s,'辩证列宁');
        const view=buildClientView(s,orders);
        auditView(view);
        expect(Object.values(view.stancePreviews!)).toHaveLength(5);
        for(const inst of s.eventInstances){
          const previous=seen.get(inst.eventId);
          if(previous!==undefined) expect(t-previous,inst.eventId).toBeGreaterThanOrEqual(s.clock.stage==='act3a'?3:5);
          seen.set(inst.eventId,t);
        }
        const next=stepTurn(s,orders);
        if(s.clock.stage==='act2') expect(next.clock.elapsedHours-s.clock.elapsedHours).toBe(720);
        assertAllInvariants(next);
        s=next;
      }
      expect(s.organization.local.active).toBeGreaterThan(country.initialOrg.localStaff);
    }
  },30000);

  it('危机与情绪自然触发，迟滞区间不会随期号来回跳幕',()=>{
    const s=initial();
    Object.assign(s.p1,{economicCrisis:46,spontaneity:43});
    expect(currentAct(s)).toBe(1);
    s.p1.spontaneity=44;
    expect(currentAct(s)).toBe(2);
    s.act=2;
    Object.assign(s.p1,{economicCrisis:41,spontaneity:35});
    expect(currentAct(s)).toBe(2);
    s.p1.economicCrisis=39;
    expect(currentAct(s)).toBe(1);
    s.act=1; s.p1.economicCrisis=48;
    expect(currentAct(s)).toBe(2);
  });

  it('旧手选字段不能触发行动、抬高救济或改变结算',()=>{
    const s=initial(),o=blank(s);
    const forged={...o,stancePlan:{clandestineBuildup:true,legalPublicActivity:true,sectorAction:true,
      generalPoliticalStrike:true,strategicRetreat:true,intensity:{general_political_strike:3 as const}}};
    const v=buildClientView(s,forged);
    expect(Object.values(v.stancePreviews!).every(i=>!i.active&&i.triggerBasis&&i.nextCondition)).toBe(true);
    expect(v.budgetPreview).toEqual(buildClientView(s,o).budgetPreview);
    expect(v.budgetPreview!.expenses.relief).toBe(0);
    expect(stepTurn(s,forged)).toEqual(stepTurn(s,o));
    const safe=byLine(k=>Number(k==='underground_network'||k==='intel_audit_discipline'));
    expect(deriveStancePlan(s,safe)).toMatchObject({clandestineBuildup:true,strategicRetreat:true,generalPoliticalStrike:false});
    expect(evaluateStances(s,{transitionRequest:'begin_climax'},safe).levels.strategic_retreat).toBe(0);
    const full=byLine(()=>1.25);
    expect(deriveStancePlan(s,full).generalPoliticalStrike).toBe(false);
    s.p1.economicCrisis=s.p1.spontaneity=65;
    expect(deriveStancePlan(s,full)).toMatchObject({legalPublicActivity:true,sectorAction:true,generalPoliticalStrike:true,
      strategicRetreat:false,intensity:{general_political_strike:3}});
    full.peripheral_mutual_aid=.3;
    expect(deriveStancePlan(s,full).generalPoliticalStrike).toBe(false);
  });

  it('高暴露时严密地下网仍可能被捕，审查降低同种子被捕率，搜查逐笔留报',()=>{
    const arrests=(resilience:number,audit:number)=>{
      let count=0;
      for(let seed=1;seed<=64;seed++){
        const s=initial(seed), c=s.cadreRoster[0];
        s.p1.undergroundResilience=resilience;
        s.p1.policeStingMeter=85;
        c.exposureHeat=99;
        const o=createDefaultOrders(s);
        settleBudget(s,o,QUARTER);
        advanceCadres(s,o,evaluateStances(s,o,byLine(()=>1)),QUARTER,audit);
        if(c.status==='arrested'){
          count++;
          expect(s.enemyOps.recentActions.some(a=>a.kind==='cadre_search'&&a.detail.includes(c.codename))).toBe(true);
        }
        assertPopulationConservation(s);assertProfessionalRoster(s);
      }
      return count;
    };
    const protectedCases=arrests(85,1);
    expect(protectedCases).toBeGreaterThan(0);
    expect(protectedCases).toBeLessThan(arrests(0,0));
  });

  it('桌面只保留四步指引和只读姿态，动画结束前仍渲染窗口且控件静音',()=>{
    const read=(file:string)=>readFileSync(new URL('../../client/'+file,import.meta.url),'utf8');
    const desktop=read('components/DesktopShell.tsx'), board=read('components/TaskBoardWindow.tsx');
    const guide=desktop.split('className="turn-guide-bar"')[1].split('className="phase-hint"')[0];
    expect(guide.match(/<button/g)).toHaveLength(4);
    expect(guide).not.toMatch(/政党情况|外部情报/);
    expect(desktop).toContain('data-desktop-icon={app.key}');
    expect(desktop).toContain('data-taskbar-key={item.key}');
    expect(desktop).toContain('onDoubleClick=');
    expect(board).toContain('styles/stances.css');
    expect(board).toContain('当前自动形成斗争姿态');
    expect(board).toContain('发起全国交接决断');
    expect(board).not.toMatch(/toggleStance|setStanceIntensity|onUpdateStancePlan/);
    expect(read('styles/desktop.css')).toContain('prefers-reduced-motion: reduce');
    const noop=()=>{};
    const layout={x:0,y:0,w:600,h:400,open:true,minimized:false,maximized:false,zIndex:1,motion:'minimize' as const};
    const render=()=>renderToStaticMarkup(createElement(WindowFrame,{id:'tasks',title:'部署与财务',icon:null,children:null,
      layout,focused:true,onMove:noop,onFocus:noop,onResize:noop,onMinimize:noop,onClose:noop,onToggleMaximize:noop,onMotionEnd:noop}));
    expect(render().match(/data-sfx="none"/g)).toHaveLength(3);
    expect(render()).toContain('data-motion="minimize"');
    layout.minimized=true;
    expect(render()).toBe('');
  });
});

describe('1. 仿真时钟、变奏节奏与不变量基础', () => {
  it('四幕五阶段步长符合设计：90日 / 30日 / 3日 / 6小时 / 30日', () => {
    expect(STAGE_HOURS.act1).toBe(90 * DAY);
    expect(STAGE_HOURS.act2).toBe(720);
    expect(balance.press.p1).toBe(MONTH);
    expect(STAGE_HOURS.act3a).toBe(3 * DAY);
    expect(STAGE_HOURS.act3b).toBe(6);
    expect(STAGE_HOURS.act4).toBe(30 * DAY);
  });

  it('指数衰减、风险折算与松弛函数具备时间细分一致性', () => {
    const wholeDecay = decayForHours(0.85, QUARTER, QUARTER);
    const splitDecay = decayForHours(0.85, 30 * DAY, QUARTER) ** 3;
    expect(wholeDecay).toBeCloseTo(splitDecay, 12);

    const wholeProb = probForHours(0.4, QUARTER, QUARTER);
    const stepProb = probForHours(0.4, 30 * DAY, QUARTER);
    expect(1 - (1 - stepProb) ** 3).toBeCloseTo(wholeProb, 12);

    const r1 = relax(20, 80, 240, 720);
    const r2 = relax(relax(20, 80, 120, 720), 80, 120, 720);
    expect(r1).toBeCloseTo(r2, 10);
  });

  it('自然日子步切分跨零点不重算、不漏算', () => {
    const parts = [...naturalSteps(18, 36)];
    expect(parts).toEqual([
      { at: 18, length: 6, end: 24 },
      { at: 24, length: 24, end: 48 },
      { at: 48, length: 6, end: 54 },
    ]);
  });

  it('advanceClock 拒绝超出当前阶段步长或非法六小时步长', () => {
    const c1 = createClock('act1', 0);
    expect(() => advanceClock(c1, STAGE_HOURS.act1 + 1)).toThrow();
    const c3b = createClock('act3b', 100);
    expect(() => advanceClock(c3b, 12)).toThrow();
    expect(advanceClock(c3b, 6).elapsedHours).toBe(106);
  });

  it('七国各推进 12 个周期，10 项守恒定律与视图隔离全部成立', () => {
    const countries = listCountries();
    expect(countries).toHaveLength(7);
    for (const c of countries) {
      let s = createInitialState(c.id, 1972);
      expect(s.organization.centralActive).toBeGreaterThanOrEqual(4);
      expect(s.organization.centralActive).toBeLessThanOrEqual(6);
      assertAllInvariants(s);
      checkMatrix(s);
      checkView(s);
      for (let i = 0; i < 12 && !s.ending; i++) {
        const o = createDefaultOrders(s);
        s = stepTurn(s, o);
        assertAllInvariants(s);
        checkMatrix(s);
        checkView(s);
      }
    }
  });

  it('阶级与职业双维度汇总严格守恒全社会人口权重与咽喉权重', () => {
    const g = initial().popGroups;
    for (const rows of [aggregateByClass(g), aggregateByOccupation(g)]) {
      for (const key of ['population', 'choke'] as const) {
        const total = aggregate(g, groupIds, key === 'choke');
        expect(rows.reduce((n, row) => n + row[key].weight, 0)).toBeCloseTo(total.weight, 12);
        for (const k of ideologies) {
          expect(rows.reduce((n, row) => n + row[key].weight * row[key].ideology[k], 0) / total.weight)
            .toBeCloseTo(total.ideology[k], 10);
        }
      }
    }
  });

  it('视图读取与推进零副作用，存档回放完全确定且拒绝非法数值', () => {
    const s = initial(42);
    const saved = serializeState(s);
    const v = buildClientView(s);
    v.resources.funds = 0;
    v.channelFeed[0].body = '篡改';
    const next = stepTurn(s, createDefaultOrders(s));
    expect(serializeState(s)).toEqual(saved);
    expect(next).toEqual(stepTurn(deserializeState(saved), createDefaultOrders(s)));
    expect(() => deserializeState('{}')).toThrow();
    const bad = structuredClone(next);
    bad.p1.fatigue = Infinity;
    expect(() => serializeState(bad)).toThrow();
  });
});

describe('2. 同心圆组织规模、干训滞后与骨干突破上限', () => {
  it('在长期经营与危机中，党员与脱产骨干可真实突破 6 人并严格守恒人口', () => {
    let s = initial(11);
    const startM = s.resources.members;
    const startK = s.resources.cadres;
    for (let i = 0; i < 24 && !s.ending; i++) {
      s = stepTurn(s, strategyOrders(s, '辩证列宁'));
    }
    expect(s.resources.members).toBeGreaterThan(startM * 2);
    expect(s.resources.cadres).toBeGreaterThan(startK);
    expect(s.resources.cadres).toBeGreaterThan(6);
    expect(s.organization.centralActive).toBeGreaterThan(6);
    expect(s.cadreRoster.length).toBeGreaterThan(6);
    assertAllInvariants(s);
  });

  it('早期干训有专人负责，专业急件在常设工作线之外取得足额人手',()=>{
    const s=initial();
    const eventId='EV_P5_CRACK_27';
    s.eventInstances=[{id:'raid',eventId,openedAtHour:0,expiresAtHour:QUARTER}];
    s.activeEventIds=[eventId];s.p1.preparedness.underground_network=70;
    const orders=strategyOrders(s,'辩证列宁');
    expect(orders.cadreAssignments?.intel_audit_discipline).toBeTruthy();
    expect(orders.eventResponses?.raid.choiceIds).toEqual(['A']);
    const plan=planWorkforce(s,orders);
    const dispatch=plan.reservations.find(r=>r.id==='event:raid:A');
    expect(dispatch?.professionalStaff).toBe(1);
    expect(plan.shortfalls.some(x=>x.id==='event:raid:A')).toBe(false);
    expect(plan.remaining.professionalStaff).toBeGreaterThanOrEqual(0);
  });

  it('缺员时仍优先拒签封口条，不把反揭招安误判为接受招安', () => {
    const s = initial(), eventId = 'EV_P5_PARL_07';
    s.eventInstances = [{ id: 'seat', eventId, openedAtHour: 0, expiresAtHour: QUARTER }];
    s.activeEventIds = [eventId];
    s.p1.preparedness.intel_audit_discipline = 28;
    s.parliament.nonaligned += s.organization.helpers;
    s.resources.helpers = s.organization.helpers = 0;
    const o = strategyOrders(s, '辩证列宁');
    expect(o.eventResponses?.seat.choiceIds).toEqual(['B']);
    expect(planWorkforce(s, o).shortfalls.some(r => r.id === 'event:seat:B')).toBe(true);
  });

  it.each([{ unity: 61, leak: 20 }, { unity: 80, leak: 36 }])(
    '首回合团结度 $unity、泄密风险 $leak 时优先保障地下网和干训', ({ unity, leak }) => {
      const s = createInitialState('sanctioned_fortress', 1);
      s.p1.partyUnity = unity;
      s.p1.leakBetrayalRisk = leak;
      const o = strategyOrders(s, '辩证列宁');
      const team = s.cadreRoster.filter(c => c.status === 'active')
        .sort((a, b) => b.competence - a.competence || a.exposureHeat - b.exposureHeat);
      expect(o.cadreAssignments?.underground_network).toBe(team[0].id);
      expect(o.cadreAssignments?.intel_audit_discipline).toBe(team[1].id);
    });

  it('干训名额受在岗导师与支部骨干双向约束，且存在真实培养工时滞后', () => {
    const s = initial(3);
    const enrolled = enrollTraining(s, 'professional', 99);
    expect(enrolled).toBeGreaterThan(0);
    expect(enrolled).toBe(Math.min(Math.floor(s.organization.branchLeaders / 3),Math.floor(activeProfessionals(s.organization)/2)));
    expect(() => enrollTraining(s, 'professional', 1)).not.toThrow();
    expect(enrollTraining(s, 'professional', 1)).toBe(0);
    const beforeLocal = s.organization.local.active;
    const o = createDefaultOrders(s);
    settleBudget(s, o, 24);
    const { work } = fundedActivity(s, o);
    advanceOrganization(s, work, 24);
    // 24小时远小于72日培养周期，绝不瞬移结业
    expect(s.organization.local.active).toBe(beforeLocal);
  });

  it('站立分配跨周期自动沿用，减员时按比例整数压缩不越界', () => {
    let s = initial(5);
    const o = createDefaultOrders(s);
    s = stepTurn(s, o);
    expect(s.standingOrders).toBeDefined();
    const nextOrders = createDefaultOrders(s);
    expect(nextOrders.allocations.political_exposure.members).toBe(s.standingOrders!.allocations.political_exposure.members);

    // 模拟大幅疲劳导致出勤骤降，沿用自动压缩而不抛错
    s.p1.fatigue = 92;
    const compressed = inheritStandingOrders(s);
    const avail = availableWorkforce(s);
    const totalM = lines.reduce((n, k) => n + compressed.allocations[k].members, 0);
    expect(totalM + compressed.reserveMembers).toBeLessThanOrEqual(avail.members);
  });

  it('6 名中央具名骨干与地方脱产骨干池解耦，潜伏/审查/除名严格守恒', () => {
    let s = initial(8);
    const c = s.cadreRoster[0];
    c.exposureHeat = 78;
    c.loyalty = 48;
    for (const action of ['protect_hide', 'return_duty', 'internal_audit', 'expel_cadre'] as const) {
      s = stepTurn(s, { ...blank(s), cadreDirectives: [{ cadreId: c.id, action }] });
      assertAllInvariants(s);
      if (action === 'protect_hide') expect(s.cadreRoster[0].status).toBe('hiding');
      if (action === 'expel_cadre') expect(s.cadreRoster[0].status).toBe('expelled');
    }
    expect(() => stepTurn(s, { ...blank(s), cadreDirectives: [{ cadreId: c.id, action: 'return_duty' }] })).toThrow();
  });

  it('职业革命家具备对口专长加成、支持单线多人协作，拒绝一人兼占两席', () => {
    const s = initial();
    const c = s.cadreRoster[0];
    for (const profile of buildClientView(s).cadreRoster!) {
      expect(profile.specialty).toBeTruthy();
      expect(profile.specialtyLabel).toBeTruthy();
    }
    expect(specialtyMultiplier(c, c.specialty)).toBeGreaterThan(specialtyMultiplier(c, 'interparty_diplomacy'));
    const o = blank(s);
    o.cadreAssignments = { hub_factory_cells: 'martin', legal_platform: 'martin' };
    expect(() => stepTurn(s, o)).toThrow();
    const oMulti = blank(s);
    oMulti.reserveMembers = 0; oMulti.reserveHelpers = 0;
    oMulti.cadreTeamAssignments = { hub_factory_cells: ['martin', 'sofia'] };
    oMulti.allocations.hub_factory_cells = { cadreAssigned: true, members: 20, helpers: 30, localStaff: 0 };
    const singleEff = previewPeriod(s, { ...blank(s), reserveMembers: 0, reserveHelpers: 0, cadreTeamAssignments: { hub_factory_cells: ['martin'] }, allocations: oMulti.allocations }).work.hub_factory_cells;
    const multiEff = previewPeriod(s, oMulti).work.hub_factory_cells;
    expect(multiEff).toBeGreaterThan(singleEff);
  });
});

describe('v5 预算、交接与救济回归', () => {
  it('四种授权的上限可全额兑现，超额、冷却、预支和重复授权仅在草稿中容错', () => {
    const s = makeReadyAct3A();
    expect(fundingLimits(s).wartime_voucher).toBe(0);
    beginClimax(s,true);
    const limits = fundingLimits(s);
    expect(buildClientView(s).budgetPreview!.fundingLimits).toEqual(limits);
    for (const kind of Object.keys(limits) as (keyof typeof limits)[]) {
      const amount = limits[kind], id = 'limit-' + kind;
      expect(amount).toBeGreaterThan(0);
      expect(Number.isSafeInteger(amount)).toBe(true);
      const valid = { emergencyFunding:[{ id,kind,amount }] };
      const copy = structuredClone(s);
      expect(settleBudget(copy,valid).income.emergency).toBe(amount);
      expect(fundingLimits(copy)[kind]).toBe(0);
      for (const bad of [0,-1,.5,amount+1,NaN,Infinity]) {
        const invalid = { emergencyFunding:[{ id,kind,amount:bad }] };
        const preview = buildClientView(s,invalid).budgetPreview!;
        expect(preview.income.emergency).toBe(0);
        expect(preview.previewErrors?.length).toBeGreaterThan(0);
        expect(preview.warnings).toContain(preview.previewErrors![0]);
        expect(() => settleBudget(structuredClone(s),invalid)).toThrow();
        expect(() => stepTurn(s,invalid)).toThrow();
      }
    }
    s.finance.donationAdvance = 1;
    s.finance.obligations.push({id:'outstanding',kind:'voucher',amount:5000000,dueAtHour:MONTH});
    expect(fundingLimits(s)).toMatchObject({ crisis_donation:0, wartime_voucher:0 });
    expect(() => settleBudget(s,{emergencyFunding:[{id:'again',kind:'crisis_donation',amount:1}]})).toThrow();
    const o = createDefaultOrders(s), saved = serializeState(s);
    expect(o.stancePlan).toBeUndefined();
    o.emergencyFunding = [{id:'good',kind:'foreign_covert_aid',amount:10},{id:'good',kind:'armed_expropriation',amount:20}];
    const preview = previewPeriod(s,o).preview;
    expect(preview.income.emergency).toBe(10);
    expect(preview.previewErrors).toEqual(['筹款授权无效或重复']);
    auditView(buildClientView(s,o));
    expect(() => stepTurn(s,o)).toThrow();
    expect(serializeState(s)).toBe(saved);
  });

  it('六小时动员按同一班次预留、支付和核销三种原定时长的急件', () => {
    const s = makeReadyAct3A();
    const rows = [['EV_P1_PSEUDO_PARLIAMENT','B',18],['EV_P1_POLICE_LONG_LINE','C',24],['EV_P1_FLEX_EMPLOYMENT','C',36]] as const;
    for(const [id] of rows) Object.assign(s.p1,hardClaims[id]);
    s.activeEventIds = rows.map(([id])=>id);
    s.eventInstances = rows.map(([eventId])=>({ id:eventId,eventId,openedAtHour:0,expiresAtHour:72 }));
    const o = createDefaultOrders(s);
    o.transitionRequest = 'begin_climax';
    for (const [id,choice,hours] of rows) {
      const c = eventById.get(id)!.choices.find(x=>x.id===choice)!;
      expect(c.demand!.durationHours).toBe(hours);
      s.p1.preparedness[c.rule.checkWorkline!] = 90;
      o.eventResponses![id] = { choiceIds:[choice] };
    }
    for (const a of Object.values(o.allocations)) a.localStaff = 0;
    const period = previewPeriod(s,o), view = buildClientView(s,o);
    expect(resolveStepHours(s,o)).toBe(6);
    expect(period.plan.hours).toBe(6);
    for (const [id,choice] of rows) {
      const card = view.activeEvents.find(e=>e.id===id)!;
      expect(card.responseRequirements!.find(r=>r.choiceId===choice)).toMatchObject({canFulfill:true,demand:{durationHours:6}});
      expect(card.choices.find(c=>c.id===choice)!.prepAssessment).toBe('已有基础');
    }
    const next = stepTurn(s,o);
    expect(next.clock.stage).toBe('act3b');
    expect(next.workforcePlan).toEqual(period.plan);
    expect(next.lastBudget!.paid).toEqual(period.bill.paid);
    expect(next.lastBudget!.endsAtHour).toBe(6);
    expect(next.recentResolvedLogs).toHaveLength(3);
    expect(next.recentResolvedLogs.every(r=>r.outcomeGrade==='prepared_win')).toBe(true);
    assertAllInvariants(next);
  });

  it('同种子对照，实付二百户改善三类支持、疲惫、覆盖和帮手留存', () => {
    const s = initial(12);
    s.resources.funds = 5000000;
    s.p1.fatigue = 36;
    s.eventInstances = []; s.activeEventIds = [];
    const control = stepTurn(s,{reliefRecipients:0}), paid = stepTurn(s,{reliefRecipients:200});
    expect(paid.lastBudget!.deliveredReliefHouseholds).toBe(200);
    expect(paid.resources.funds).toBeLessThan(control.resources.funds);
    expect(paid.p1.fatigue).toBeLessThan(control.p1.fatigue);
    expect(paid.p1.peripheralCoverage).toBeGreaterThan(control.p1.peripheralCoverage);
    expect(paid.organization.helpers).toBeGreaterThan(control.organization.helpers);
    for (const id of ['hub_industrial_workers','gig_service_migrant_workers','rural_poor_laborers'] as const)
      expect(paid.popGroups[id].support).toBeGreaterThan(control.popGroups[id].support);
    assertAllInvariants(control); assertAllInvariants(paid);
    s.resources.funds = 0;
    const short = previewPeriod(s,{reliefRecipients:200}).bill;
    expect(short.paidRatio.relief).toBeLessThan(1);
    expect(short.deliveredReliefHouseholds).toBeCloseTo(200 * short.paidRatio.relief);
    const strike = createDefaultOrders(s);
    s.p1.economicCrisis = 50;
    strike.allocations.economic_agitation = {members:30,helpers:60,cadreAssigned:false,localStaff:1};
    strike.reliefRecipients = 1;
    const required = previewPeriod(s,strike).bill;
    expect(required.due.relief).toBeGreaterThan(0);
    expect(required.deliveredReliefHouseholds).toBe(0);
  });
});

describe('3. 自动耦合财务系统与无免费午餐约束', () => {
  it('工作线投入自动生成刚性预算，三路常规收入自动并行结算', () => {
    const s = initial();
    const idlePreview = computeBudgetPreview(s, blank(s));
    const activeOrders = createDefaultOrders(s);
    activeOrders.allocations.legal_platform.members = 12;
    activeOrders.allocations.legal_platform.helpers = 40;
    const activePreview = computeBudgetPreview(s, activeOrders);
    expect(activePreview.payableTotal).toBeGreaterThan(idlePreview.payableTotal);
    expect(activePreview.income.dues).toBeGreaterThan(0);
    expect(activePreview.income.legalBusiness).toBeGreaterThan(0);
    expect(activePreview.income.sympathizers).toBeGreaterThanOrEqual(0);
  });

  it('零现金无法免费运转工作线：欠款入账且实付比例折减工作实效', () => {
    const rich = initial(2);
    const broke = initial(2);
    broke.resources.funds = 0;
    const o = createDefaultOrders(broke);
    o.allocations.political_exposure.members = 60;
    o.allocations.hub_factory_cells.members = 60;
    o.allocations.peripheral_mutual_aid.helpers = 250;
    const richNext = stepTurn(rich, o);
    const brokeNext = stepTurn(broke, o);
    expect(brokeNext.lastBudget!.unpaidObligations + brokeNext.lastBudget!.lostServices).toBeGreaterThan(0);
    expect(brokeNext.p1.consciousness).toBeLessThanOrEqual(richNext.p1.consciousness);
    assertAllInvariants(brokeNext);
  });

  it('非常规筹款受额度、冷却、冻结与债务约束', () => {
    const s = initial(9);
    const o = blank(s);
    o.emergencyFunding = [{ id: 'auth-exprop-1', kind: 'armed_expropriation', amount: 2000 }];
    const next = stepTurn(s, o);
    expect(next.finance.restrictedCash).toBeGreaterThan(0);
    expect(next.p1.policeStingMeter).toBeGreaterThan(s.p1.policeStingMeter);
    expect(next.p1.partyPurity).toBeLessThan(s.p1.partyPurity);
    // 冷却期与重复授权号均被拒绝
    expect(() => stepTurn(next, { ...blank(next), emergencyFunding: [{ id: 'auth-exprop-1', kind: 'armed_expropriation', amount: 500 }] })).toThrow();
    // 一阶段普通期禁止发应急承兑凭单
    expect(() => stepTurn(s, { ...blank(s), emergencyFunding: [{ id: 'v1', kind: 'wartime_voucher', amount: 500 }] })).toThrow();
  });

  it('危机认捐预支从后续会费抵扣且未补齐前不可重复透支', () => {
    const s = initial(10);
    const o = blank(s);
    o.emergencyFunding = [{ id: 'don-1', kind: 'crisis_donation', amount: 200 }];
    const next = stepTurn(s, o);
    expect(next.p1.fatigue).toBeGreaterThan(stepTurn(s, blank(s)).p1.fatigue);
    assertAllInvariants(next);
  });
});

describe('4. 多线并行斗争姿态与协调过载', () => {
  it('旧行动单的只读校验能识别互斥命令，实盘忽略手选值', () => {
    const s = initial();
    const multi = createDefaultOrders(s);
    multi.stancePlan = {
      clandestineBuildup: true,
      legalPublicActivity: true,
      sectorAction: true,
      generalPoliticalStrike: false,
      strategicRetreat: false,
      intensity: { clandestine_buildup: 2, legal_public_agitation: 2, sector_strikes: 2 },
    };
    expect(() => validateStances(multi)).not.toThrow();
    const next = stepTurn(s, multi);
    assertAllInvariants(next);

    const conflict = structuredClone(multi);
    conflict.stancePlan!.strategicRetreat = true;
    conflict.stancePlan!.generalPoliticalStrike = true;
    expect(() => validateStances(conflict)).toThrow();
    expect(stepTurn(s,conflict)).toEqual(next);
  });

  it('高涨期多线部署会触发非线性协调损耗与开支抬升', () => {
    const s = initial();
    s.p1.economicCrisis=s.p1.spontaneity=60;
    changeCadres(s,-10);
    const single=evaluateStances(s,{},byLine(k=>Number(k==='political_exposure')));
    const overload=evaluateStances(s,{},byLine(()=>1.3));
    expect(overload.costFactor).toBeGreaterThan(single.costFactor);
    expect(overload.coordination).toBeLessThan(single.coordination);
  });
});

describe('5. 现代急件全量核验、多选实兵处置与超时后果', () => {
  it('全部急件逐一核验触发指标、国别旗标、效果安全与活局零泄露', () => {
    expect(compiled).toHaveLength(459);
    expect(eventCatalog.size).toBe(459);
    expect([...eventCatalog.keys()]).toEqual(compiled.map(e => e.id));
    expect(compiled.every(e => e.choices.length >= 4)).toBe(true);
    expect(eventById.size).toBe(events.length);
    for (const e of events) {
      const s = createInitialState(e.countryFilter?.[0] ?? 'middle_income_semi_periphery', 1);
      for (const flag of e.requireFlags ?? []) if (!flag.startsWith('!')) s.storyFlags![flag] = true;
      Object.assign(s.p1,hardClaims[e.id]);
      if(e.id==='EV_P6_P2_24')s.p2.consolidationTurnsSurvived=12;
      if(['EV_P2_EXPERT_SABOTAGE','EV_P4U_09'].includes(e.id))s.p2.cityMaintenance=50;
      expect(eventAllowed(s, e)).toBe(true);
      for (const t of e.triggers) expect(Number.isFinite(metric(s, t.metric))).toBe(true);
      s.phase = e.phase;
      s.act = e.minAct;
      s.p2.unlocked = e.phase === 2;
      s.clock.stage = e.phase === 2 ? 'act4' : e.minAct === 3 ? 'act3a' : e.minAct === 2 ? 'act2' : 'act1';
      s.eventInstances = [{ id: `test:${e.id}`, eventId: e.id, openedAtHour: 0, expiresAtHour: 720 }];
      s.activeEventIds = [e.id];
      const view = buildClientView(s);
      const card = view.activeEvents[0];
      expect(card).toBeDefined();
      expect(card.choices).toHaveLength(4);
      expect(card.responseRequirements).toHaveLength(4);
      expect(card.declinePreview).toBeDefined();
      expect(canonicalEventKey(card.id)).toBe(e.id);
      expect(canonicalEventKey(card.instanceId!)).toBe(s.eventInstances[0].id);
      expect(card.track).toBe(classifyEventTrack(e));
      checkView(s,view);
      for (const c of e.choices) {
        expect(Number.isFinite(prepScore(s, c.rule))).toBe(true);
        expect(EVENT_CHOICE_RULES[e.id][c.id].demand.durationHours).toBeGreaterThan(0);
        for (const effects of [c.rule.successEffects, c.rule.failureEffects]) {
          const copy = structuredClone(s);
          applyEffects(copy, effects);
          checkMatrix(copy);
        }
      }
    }
  }, 25000);

  it('七国专属急件均已扩容至每国至少 9 件，且伪造跨国急件无法生效', () => {
    const scoped = events.filter(e => e.countryFilter);
    expect(scoped.length).toBeGreaterThanOrEqual(63);
    for (const c of listCountries()) {
      const mine = scoped.filter(e => e.countryFilter!.includes(c.id));
      expect(mine.length).toBeGreaterThanOrEqual(9);
    }
  });

  it('非互斥方案允许并发多选并扣双份人力，对立路线组合被严格拒绝', () => {
    const flex = eventById.get('EV_P1_FLEX_EMPLOYMENT')!;
    expect(validateChoices(flex, ['A', 'B'])).toHaveLength(2);
    expect(() => validateChoices(flex, ['A', 'C'])).toThrow();

    const s = initial(4);
    s.eventInstances = [{ id: 'inst-flex', eventId: 'EV_P1_FLEX_EMPLOYMENT', openedAtHour: 0, expiresAtHour: 2160 }];
    s.activeEventIds = ['EV_P1_FLEX_EMPLOYMENT'];
    s.p1.preparedness.economic_agitation = 80;
    s.p1.preparedness.political_exposure = 80;
    const o = createDefaultOrders(s);
    o.reserveMembers = 60;
    o.reserveHelpers = 180;
    o.eventResponses = { 'inst-flex': { choiceIds: ['A', 'B'], priority: 2 } };
    const next = stepTurn(s, o);
    expect(next.recentResolvedLogs).toHaveLength(2);
    expect(next.resolvedInstanceIds).toContain('inst-flex');
    assertAllInvariants(next);
  });

  it.each([
    { gap: 0, ratio: 1, label: '已有基础', grade: 'full_success' },
    { gap: 0.1, ratio: 1, label: '尚欠火候', grade: 'partial_success' },
    { gap: 14, ratio: 1, label: '尚欠火候', grade: 'partial_success' },
    { gap: 14.1, ratio: 1, label: '准备薄弱', grade: 'failed' },
    { gap: 0.1, ratio: 0.86, label: '尚欠火候', grade: 'partial_success' },
    { gap: 0.1, ratio: 0.72, label: '尚欠火候', grade: 'failed' },
    { gap: 2, ratio: 0, label: '尚欠火候', grade: 'backfire' },
  ])('急件准备差 $gap、帮手实到比例 $ratio 时显示 $label，结算为 $grade', ({ gap, ratio, label, grade }) => {
    const s = initial(), eventId = 'EV_P1_FLEX_EMPLOYMENT';
    s.eventInstances = [{ id: 'gap', eventId, openedAtHour: 0, expiresAtHour: QUARTER }];
    s.activeEventIds = [eventId];
    s.p1.preparedness.economic_agitation = 35 - gap;
    expect(buildActiveEvents(s)[0].choices.find(c => c.id === 'A')?.prepAssessment).toBe(label);

    // 控制全党帮手可用池，直接测急件在部分实到与零实到时的 1.35 次方履行衰减
    const baseDemandA = getEventChoiceDemand(eventId, 'A').demand;
    // 为保证小国名册缩放不随测试截断帮手池而再次下修，固定通过疲劳度或精准缩减至名册缩放后的比例
    const o = blank(s);
    o.eventResponses = { gap: { choiceIds: ['A'] } };
    if (ratio === 0) {
      s.parliament.nonaligned += s.organization.helpers;
      s.organization.helpers = s.resources.helpers = 0;
    } else if (ratio < 1) {
      // 将目标需求按 0.58 下限后，求使 availableWorkforce.helpers = Math.floor(scaledDemand.helpers * ratio) 的精确总帮手数
      const scaledH = Math.max(4, Math.round(baseDemandA.helpers * 0.58));
      const targetHelpers = Math.floor(scaledH * ratio);
      const rate = 0.18 * (1 - Math.min(1, s.p1.fatigue / 100) * 0.55);
      let needTotalHelpers = Math.floor(targetHelpers / rate);
      while (Math.floor(needTotalHelpers * rate) > targetHelpers) needTotalHelpers--;
      while (Math.floor((needTotalHelpers + 1) * rate) <= targetHelpers) needTotalHelpers++;
      const diffH = s.organization.helpers - needTotalHelpers;
      if (diffH > 0) {
        s.organization.helpers -= diffH;
        s.resources.helpers = s.organization.helpers;
        s.parliament.nonaligned += diffH;
      }
    }
    const effectiveDemand = periodDemand(s, baseDemandA, QUARTER);
    const actualHelpers = Math.min(effectiveDemand.helpers, availableWorkforce(s).helpers);
    settleBudget(s, o);
    const { work } = fundedActivity(s, o);
    const { results, effects } = resolveDeploymentBatch(s, o, work, key => metric(s, key));
    const expectedF = actualHelpers / effectiveDemand.helpers;
    expect(results[0].fulfillment).toBeCloseTo(expectedF, 4);
    expect(results[0].grade).toBe(grade);
    if (grade === 'partial_success') {
      expect(results[0].execution).toBeCloseTo((.74 - .20 * gap / 14) * expectedF ** 1.35, 8);
      expect(effects.support_workers).toBeCloseTo(7 * results[0].execution);
      expect(effects.systemIllusion).toBe(3);
    } else if (grade !== 'full_success') {
      expect(effects.support_workers).toBe(-4);
    }
  });

  it('人手不足时履行度按 1.35 次方衰减，不答复逾期触发真实超时后果', () => {
    const d = getEventChoiceDemand('EV_P1_FLEX_EMPLOYMENT', 'B').demand;
    expect(fulfillment(d, undefined, 1)).toBe(0);
    expect(gradeExecution(0.8)).toBe('full_success');
    expect(gradeExecution(0.55)).toBe('partial_success');
    expect(gradeExecution(0.3)).toBe('failed');
    expect(gradeExecution(0.1)).toBe('backfire');

    const s = initial(6);
    s.eventInstances = [{ id: 'inst-timeout', eventId: 'EV_P1_FLEX_EMPLOYMENT', openedAtHour: 0, expiresAtHour: 72 }];
    s.activeEventIds = ['EV_P1_FLEX_EMPLOYMENT'];
    const o = blank(s);
    o.eventResponses = {};
    o.eventChoices = {};
    const next = stepTurn(s, o);
    expect(next.resolvedInstanceIds).toContain('inst-timeout');
    expect(next.recentResolvedLogs[0].outcomeGrade).toBe('unprepared_backfire');
    assertAllInvariants(next);
  });
});

describe('6. 资产阶级议会、政党分化守恒与战略网络专项', () => {
  it('政党承诺到期履约或违约改变公信力，分裂时人口严格守恒无增生', () => {
    let s = initial(12);
    const totalAdults = s.nationalScale.adultPopulation;
    const f = s.parliament.factions.centrist_reformists;
    registerCommitment(f, 'test-bill', 0, 100, 30 * DAY);
    f.grassrootsDiscontent = 95;
    f.promiseDebt = 95;
    f.cohesion = 15;
    f.internalLeftShare = 65;
    f.splitStage = 'breakaway';
    f.stageSinceHour = 0;
    const o = createDefaultOrders(s);
    o.factionRelations.centrist_reformists = 'hostile';
    s = stepTurn(s, o);
    expect(f.organizedMembers).toBeGreaterThan(0);
    const others = factionIds.reduce((n, id) => n + s.parliament.factions[id].organizedMembers, 0);
    expect(others + s.parliament.independentMembers + s.parliament.nonaligned + totalMembers(s.organization) + s.organization.helpers).toBe(totalAdults);
    expect(s.parliament.notices.length).toBeGreaterThan(0);
    expect(factionOverview(s).factions).toHaveLength(6);
    assertAllInvariants(s);
  });

  it('36 节点战略网络与专项攻关按实际工时推进并联动城市维持率', () => {
    let s = initial(14);
    expect(s.strategicNetwork.nodes).toHaveLength(36);
    const o = createDefaultOrders(s);
    o.reserveMembers = 50;
    o.reserveHelpers = 120;
    o.campaignOrders = [{
      id: 'camp-grid-1',
      regionId: 'heavy_energy',
      serviceId: 'power_cloud',
      startedAtHour: 0,
      plannedDurationHours: 90 * DAY,
      completedWorkHours: 0,
      requiredWorkHours: 400,
      members: 20,
      helpers: 40,
      professionalStaff: 1,
      status: 'active',
    }];
    s = stepTurn(s, o);
    const camp = s.strategicNetwork.campaigns.find(c => c.id === 'camp-grid-1')!;
    expect(camp.completedWorkHours).toBeGreaterThan(0);
    expect(networkSummary(s)).toHaveLength(6);
    const impact = computeCityMaintenanceImpact(s.strategicNetwork, 60, MONTH);
    expect(Number.isFinite(impact.next)).toBe(true);
    assertAllInvariants(s);
  });
});

describe('7. 辩证党报 62 专题与阶段自适应指示灯', () => {
  function pressStates() {
    const one=initial(), two=initial(), three=makeReadyAct3A(), extra=makeReadyAct3A();
    one.act=1; one.clock.stage='act1'; two.act=2; two.clock.stage='act2';
    beginClimax(extra,true);
    return { act1:one, act2:two, act3a:three, act3b:extra, act4:afterTransfer() };
  }

  it('逐篇核对目录、首版及两次追踪，独有效果须超出报头通用加成', () => {
    const states=pressStates();
    const ids=Object.keys(editorial.topics) as EditorialTopicId[];
    expect(ids).toHaveLength(62);
    expect(Object.keys(EDITORIAL_META)).toEqual(ids);
    expect(Object.keys(TOPIC_PROFILE).sort()).toEqual([...ids].sort());
    expect(['p1','uprising','p2'].map(stage=>ids.filter(id=>TOPIC_PROFILE[id].stage===stage).length)).toEqual([38,8,16]);
    const headlines=new Set<string>();
    // 让地区自行签收，关闭所有稿件共享的外围和发行渠道增益。
    const work=byLine(line=>line==='underground_network'||line==='peripheral_mutual_aid'?0:1);
    const mechanics=(s:V4State)=>[s.p1,s.p2,s.popGroups,s.regions,s.climax,s.cyber,s.international,s.parliament,s.enemyOps,s.strategicNetwork];
    for(const id of ids){
      const raw=editorial.topics[id];
      expect(raw.id).toBe(id);
      expect(TOPIC_PROFILE[id]).toEqual({stage:raw.stage,kind:raw.kind});
      expect(raw.variants).toHaveLength(2);
      const s=structuredClone(states[raw.windowActs[0] as keyof typeof states]);
      if (s.clock.stage === 'act4') s.p2.consolidationTurnsSurvived = 16;
      s.editorialHistory=[];s.pressDispatches=[];
      for(const region of s.regions!)region.workerOrg=50;
      if(s.climax)for(const d of Object.values(s.climax.domains))d.confidence=d.continuity=d.legitimacy=50;
      const control=structuredClone(s);
      recordPressDispatch(control,'control',id,4,6,work);
      for(const [i,copy] of [raw,...raw.variants].entries()){
        const draft=resolveEditorialDraft(s,id);
        expect(buildEditorialDrafts(s).find(x=>x.id===id)).toEqual(draft);
        expect(Object.values(draft).every(x=>typeof x==='string'||typeof x==='boolean')).toBe(true);
        expect(draft.recentlyPublished).toBe(i>0);
        const issue=publishEditorial(s,{editorialTopic:id,editorialChannel:'encrypted_mirror'},work)!;
        for(const key of ['headline','subhead','leadBody','regimeCounterSpin'] as const){
          expect(draft[key]).toBe(dispatchText(copy[key]));
          expect(issue[key]).toBe(draft[key]);
        }
        if(i===0)expect(mechanics(s),id).not.toEqual(mechanics(control));
        headlines.add(issue.headline);
        const view=buildClientView(s);
        expect(view.latestEditorial?.headline).toBe(draft.headline);
        auditView(view);
        // 单独驱动归档版次，保留期初时钟和预算快照。刊期限制在下一个用例中验证。
        s.pressDispatches=[];
      }
      expect(resolveEditorialDraft(s,id).headline).toBe(dispatchText(raw.variants.at(-1)!.headline));
    }
    expect(headlines.size).toBe(186);
    expect(()=>publishEditorial(states.act4,{editorialTopic:'offshore_debt_parasites'},work)).toThrow();
    for (const [state,topic] of [[states.act1,'act3a_martial_law_leak'],[states.act4,'p2_two_year_consolidation_ledger']] as const) {
      expect(() => publishEditorial(state,{editorialTopic:topic},work)).toThrow('稿件不属于本期报头与阶段');
      expect(() => recordPressDispatch(state,'invalid',topic,4,6,work)).toThrow('稿件不属于本期报头与阶段');
      expect(buildEditorialDrafts(state).some(d => d.id === topic)).toBe(false);
      expect(pressAgenda(state).recommendedEditorialTopics).not.toContain(topic);
    }
  },25000);

  it('五个时期按窗口严格选稿，连续六期轮换，巩固期在第八和第十六个月换版',()=>{
    const states=pressStates(), slates=new Set<string>(), labels=new Set<string>();
    for(const s of Object.values(states)){
      s.editorialHistory=[];s.pressDispatches=[];
      const act=s.clock.stage;
      const drafts=buildEditorialDrafts(s), primary=drafts.filter(d=>d.inPrimarySlate);
      expect(buildClientView(s).editorialDrafts).toEqual(drafts);
      expect(primary).toHaveLength(act==='act3b' ? 5 : act==='act4' ? 6 : 7);
      expect(drafts.every(d=>editorial.topics[d.id].windowActs.includes(act))).toBe(true);
      expect(drafts.filter(d=>d.recommended).map(d=>d.id)).toEqual(pressAgenda(s).recommendedEditorialTopics);
      expect(pressAgenda(s).recommendedEditorialTopics).toHaveLength(4);
      labels.add(primary[0].eraLabel);slates.add(primary.map(d=>d.id).sort().join(','));
      const seen=new Set<string>(), ids=new Set<string>();
      for(let i=0;i<6;i++){
        const topic=pressAgenda(s).recommendedEditorialTopics[0];
        const issue=publishEditorial(s,{},byLine(()=>1))!;
        expect(issue.topicId).toBe(topic);
        ids.add(topic);seen.add(issue.headline);
        s.turn++;s.clock.elapsedHours+=STAGE_HOURS[act];
        if(act==='act3b')s.climax!.round++;
        if(act==='act4')s.p2.consolidationTurnsSurvived++;
      }
      expect(seen.size).toBe(6);expect(ids.size).toBe(6);
      expect(buildEditorialDrafts(s).filter(d=>d.recentlyPublished)).toHaveLength(4);
    }
    expect(labels.size).toBe(5);expect(slates.size).toBe(5);
    const s=states.act4;s.editorialHistory=[];
    for(const [month,label,era] of [[7,'初期保供','early'],[8,'中期监督','mid'],[15,'中期监督','mid'],[16,'长期巩固','late']] as const){
      s.p2.consolidationTurnsSurvived=month;
      const drafts=buildEditorialDrafts(s);
      expect(drafts[0].eraLabel).toBe('第四幕 · '+label);
      expect(drafts.slice(0,4).some(d=>{const row=editorial.topics[d.id];return 'eraPhase' in row&&row.eraPhase===era;})).toBe(true);
    }
  });

  it('反扑、议会急件与交接短板改变推荐，局势注记经过校对',()=>{
    const {act2:s,act3b:extra}=pressStates();
    s.eventInstances=[];s.parliament.parliamentaryArenaHeat=0;s.p1.parliamentaryArenaHeat=0;
    for(const [kind,id] of [['press_seizure','act2_press_ban_relaunch'],['account_ban','act2_press_ban_relaunch'],
      ['fund_freeze','act2_frozen_relief_fund_trail'],['provocateur_raid','act2_provocateur_sting_warning'],['zubatov_split','act2_zubatov_aristocracy_bribe']] as const){
      s.enemyOps.recentActions=[{id:kind,kind,atHour:s.clock.elapsedHours,title:'测试系统 · 70%',detail:'',counterHint:''}];
      expect(pressAgenda(s).recommendedEditorialTopics).toContain(id);
      expect(buildEditorialDrafts(s)[0].situationTag).toBe(dispatchText('测试系统 · 70%'));
    }
    s.enemyOps.recentActions=[];
    s.eventInstances=[{id:'hearing',eventId:'EV_P5_PARL_01',openedAtHour:0,expiresAtHour:MONTH}];
    expect(pressAgenda(s).recommendedEditorialTopics).toEqual(expect.arrayContaining(['act2_anti_strike_bill_expose','act2_austerity_budget_rollcall']));
    for(const [domain,id] of [['communication','uprising_communications_tower_guard'],['energy_transport','uprising_grid_port_handover'],
      ['payment_administration','uprising_clearing_bank_seal'],['public_institutions','uprising_municipal_bread_medical']] as const){
      for(const key of domains){const d=extra.climax!.domains[key];d.legitimacy=d.confidence=d.continuity=key===domain?5:90;}
      expect(pressAgenda(extra).recommendedEditorialTopics[0]).toBe(id);
    }
    extra.climax!.round=3;
    expect(pressAgenda(extra).recommendedEditorialTopics).toContain('uprising_final_transfer_decree');
  });

  it('决断前夜逐项响应危机，巩固期按实际短板切换工作重点',()=>{
    const {act3a:s,act4:q}=pressStates();
    s.eventInstances=[];s.enemyOps.recentActions=[];
    Object.assign(s.p1,{coupClock:0,soldierAlienation:0,officerLoyalty:0,capitalFlight:0,effectiveOrgPower:0,
      systemIllusion:0,undisciplinedRiotRisk:0,debtStress:0,parliamentaryArenaHeat:0});
    s.parliament.parliamentaryArenaHeat=0;
    for(const [key,id] of [['coupClock','act3a_martial_law_leak'],['soldierAlienation','act3a_soldiers_family_letters'],
      ['officerLoyalty','act3a_soldiers_family_letters'],['capitalFlight','act3a_capital_flight_airport_watch'],
      ['effectiveOrgPower','act3a_dual_power_factory_committees'],['systemIllusion','act3a_compromise_cabinet_trap'],
      ['undisciplinedRiotRisk','act3a_hub_picket_discipline'],['debtStress','act3a_debt_moratorium_manifesto']] as const){
      s.p1[key]=98;
      expect(pressAgenda(s).recommendedEditorialTopics,key).toContain(id);
      s.p1[key]=0;
    }
    expect(pressAgenda(makeReadyAct3A()).recommendedEditorialTopics).toContain('act3a_crisis_ripeness_call');
    q.eventInstances=[];q.international!.hegemonPressure=15;
    q.p2.specialistSabotageRisk=99;
    expect(buildEditorialDrafts(q)[0].situationTag).toContain('专家');
    expect(pressAgenda(q).recommendedEditorialTopics).toContain('p2_sabotage_scada_foiled');
    q.p2.consolidationTurnsSurvived=8;q.p2.specialistSabotageRisk=10;q.p2.cadreCorruption=98;
    expect(buildEditorialDrafts(q)[0].situationTag).toContain('干部');
    expect(pressAgenda(q).recommendedEditorialTopics).toContain('p2_red_tape_recall_hearing');
  });

  it('阶段指示灯随辩证演变切换，二阶段彻底退役旧统治层裂痕与旧库收支', () => {
    const s1 = initial();
    const lamps1 = stageLamps(s1).map(l => l.label);
    expect(lamps1).toContain('资产阶级混乱度');
    expect(lamps1).toContain('旧库财政赤字');

    const s2 = afterTransfer();
    const view2 = buildClientView(s2);
    const allLampLabels = [...(view2.stageLamps ?? []), ...view2.situationLamps, ...view2.phase2Lamps].map(l => l.label);
    expect(allLampLabels).not.toContain('旧统治层裂痕');
    expect(allLampLabels).not.toContain('旧库收支');
    expect(allLampLabels).toContain('旧势力残余反扑');
    expect(allLampLabels).toContain('新政权保供财政');
    expect(allLampLabels).toContain('新劳动纪律');
    expect(view2.pressMasthead).toBe('《新火种报》');
    auditView(view2);
  });
});

describe('8. 第三幕B（6小时交接之夜）多轮可玩高潮与二阶段损耗继承', () => {
  it('进入第三幕B后绝不一键跳至二阶段，必须历时 3–5 轮六小时攻坚', () => {
    let s = makeReadyAct3A(15);
    expect(readyForUprising(s)).toBe(true);
    const enterOrders = createDefaultOrders(s);
    enterOrders.transitionRequest = 'begin_climax';
    enterOrders.climaxOrders = [];
    s = stepTurn(s, enterOrders);
    expect(s.clock.stage).toBe('act3b');
    expect(s.phase).toBe(1);
    expect(s.climax!.round).toBe(0);
    expect(climaxView(s)).toBeDefined();
    expect(pressAgenda(s).pressMasthead).toBe('《火种号外》');
    checkView(s);

    // 推进第 1、2 轮后仍处于 act3b（minRounds = 3）
    for (let r = 1; r <= 2; r++) {
      s = stepTurn(s, strategyOrders(s, '辩证列宁'));
      expect(s.clock.stage).toBe('act3b');
      expect(s.climax!.round).toBe(r);
      assertAllInvariants(s);
    }

    // 第 3–5 轮内完成移交并继承交接损耗进入 act4
    for (let r = 3; r <= 5 && s.clock.stage === 'act3b' && !s.ending; r++) {
      s = stepTurn(s, strategyOrders(s, '辩证列宁'));
      assertAllInvariants(s);
    }
    expect(s.clock.stage).toBe('act4');
    expect(s.phase).toBe(2);
    expect(s.climax!.outcome).toBe('transferred');
    expect(s.climax!.round).toBeGreaterThanOrEqual(3);
    expect(s.p2.targetHours).toBe(24 * MONTH);
    expect(s.p2.cityMaintenance).toBeGreaterThan(20);
  });

  it('第三幕B空置不作为将在 5 轮内失速失败并结案', () => {
    let s = makeReadyAct3A(16);
    const enter = createDefaultOrders(s);
    enter.transitionRequest = 'begin_climax';
    enter.climaxOrders = [];
    s = stepTurn(s, enter);
    expect(s.clock.stage).toBe('act3b');
    for (let i = 0; i < 6 && !s.ending; i++) {
      const idle = blank(s);
      idle.climaxOrders = [];
      s = stepTurn(s, idle);
      assertAllInvariants(s);
    }
    expect(s.climax!.outcome).toBe('failed');
    expect(s.ending).toBeTruthy();
    expect(['adventurist_defeat', 'internal_collapse']).toContain(s.ending!.endingId);
  });

  it('条件未熟强行发起交接触发盲动败亡，终局不可重复推进且附带因果链', () => {
    const s = initial();
    const end = stepTurn(s, strategyOrders(s, '盲动冒险'));
    expect(end.ending?.endingId).toBe('adventurist_defeat');
    expect(end.ending!.causalAutopsy).toHaveLength(3);
    expect(end.ending!.causalRecords!.length).toBeGreaterThan(0);
    expect(stepTurn(end, blank(end))).toEqual(end);
  });
});

describe('9. 政治经济学边界、延迟隐患、旧档无损迁移与宏观检验', () => {
  it('经济工联策略无法突破工联主义天花板，危机不自动生成社会主义自觉', () => {
    let s = initial(3);
    const base = aggregate(s.popGroups).ideology.socialist;
    for (let i = 0; i < 16 && !s.ending; i++) {
      const o = strategyOrders(s, '经济工联');
      o.eventResponses = {};
      o.eventChoices = {};
      s = stepTurn(s, o);
      expect(s.p1.consciousness).toBeLessThanOrEqual(35);
      expect(aggregate(s.popGroups).ideology.socialist).toBeLessThanOrEqual(base + 1e-8);
    }
  });

  it('连续无原则合并走向招安伪胜利，有限结盟保留独立性', () => {
    let s = initial(), ally = initial();
    for (let i = 0; i < 4 && !s.ending; i++) {
      const o = blank(ally);
      o.factionRelations.centrist_reformists = 'tactical_alliance';
      ally = stepTurn(ally, o);
      s = stepTurn(s, strategyOrders(s, '合法妥协'));
    }
    expect(s.ending?.endingId).toBe('coopted_pseudo_win');
    expect(ally.cooptedPoints).toBe(0);
    expect(ally.p1.partyPurity).toBeGreaterThan(s.p1.partyPurity);
  });

  it('八种延迟隐患均在到期时刻精确落账且不重算', () => {
    const payloads: DelayedTag['payloadType'][] = [
      'police_sting', 'frozen_dirty_money', 'foreign_agent_scandal', 'insider_leak',
      'small_owner_panic', 'reformist_trap_backfire', 'expert_sabotage', 'grain_hoarding',
    ];
    for (const payload of payloads) {
      const s = initial(1);
      s.p2.cityMaintenance = 70;
      s.p2.specialistUsability = 60;
      plant(s, payload, 50, 1);
      expect(settleTags(s)).toHaveLength(0);
      s.clock.elapsedHours = s.delayedTags[0].dueAtHour!;
      expect(settleTags(s)).toHaveLength(1);
      expect(s.delayedTags).toHaveLength(0);
      checkMatrix(s);
    }
  });

  it('国际周期、封锁压力、财政悬崖与数字暗战协同传导', () => {
    const a = initial(), b = initial();
    a.p1.fiscalDeficit = 64.99;
    b.p1.fiscalDeficit = 65;
    expect(fiscalCapacity(a)).toBe(1);
    expect(fiscalCapacity(b)).toBeLessThan(1);
    const w = Object.fromEntries(lines.map(k => [k, 0.5])) as Record<typeof lines[number], number>;
    advanceGroups(a, w, 1, QUARTER);
    advanceGroups(b, w, 1, QUARTER);
    advanceEconomy(a, w, 0, QUARTER);
    advanceEconomy(b, w, 0, QUARTER);
    expect(b.p1.soldierAlienation).toBeGreaterThan(a.p1.soldierAlienation);

    advanceInternational(a, QUARTER);
    expect(blockadePressure(a)).toBeGreaterThanOrEqual(0);
    advanceCyber(a, w, QUARTER);
    expect(meshCoverage(a)).toBeGreaterThanOrEqual(0);
    expect(profilingRisk(a)).toBeGreaterThanOrEqual(0);
    expect(publicReach(a)).toBeGreaterThan(0);
    expect(networkLeverage(a)).toBeGreaterThanOrEqual(0);
    expect(Object.keys(CYBER_OP_META)).toHaveLength(6);
    expect(Object.keys(LIFELINE_META)).toHaveLength(6);
    expect(lifelineIds).toHaveLength(6);
  });

  it('复辟红线在巩固期优先于胜利，24 个月巩固满期且纯洁度达标触发彻底胜利', () => {
    for (const field of [{ cityMaintenance: 15 }, { cadreCorruption: 88 }, { oldRemnantCounterattack: 92 }]) {
      const s = afterTransfer();
      Object.assign(s.p2, { consolidationHours: 24 * MONTH, consolidationTurnsSurvived: 24 }, field);
      expect(determineEnding(s)).toBe('post_takeover_restoration');
    }
    const win = afterTransfer();
    win.p2.consolidationHours = 24 * MONTH;
    win.p2.consolidationTurnsSurvived = 24;
    win.p1.partyPurity = 60;
    win.p2.cityMaintenance = 68;
    win.p2.cadreCorruption = 28;
    win.p2.oldRemnantCounterattack = 45;
    expect(determineEnding(win)).toBe('total_victory');
    const report = debrief(win, 'total_victory');
    expect(report.causalAutopsy).toHaveLength(3);
    expect([report.title, report.subtitle, report.epilogue, ...report.causalAutopsy.map(x => x.explanation)].join('')).not.toMatch(forbidden);
  });

  it('旧版 v3 存档可无损迁移至 v4，保留真实历史与余额且通过全部守恒校验', () => {
    const v4 = initial(77);
    const legacy = structuredClone(v4) as unknown as Record<string, unknown>;
    delete legacy.schemaVersion;
    delete legacy.clock;
    delete legacy.nationalScale;
    delete legacy.organization;
    delete legacy.finance;
    delete legacy.parliament;
    delete legacy.strategicNetwork;
    delete legacy.eventInstances;
    delete legacy.resolvedInstanceIds;
    delete legacy.causalRecords;
    const legacyState = legacy as unknown as SimulationState;
    legacyState.resources.cadres = 4;
    legacyState.resources.members = 95;
    legacyState.resources.helpers = 320;
    legacyState.resources.funds = 4321;
    const restored = deserializeState(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(4);
    expect(restored.resources.funds).toBe(4321);
    expect(restored.resources.members).toBe(95);
    expect(restored.resources.helpers).toBe(320);
    expect(restored.resources.cadres).toBe(4);
    assertAllInvariants(restored);
    const next = stepTurn(restored, createDefaultOrders(restored));
    assertAllInvariants(next);
  });

  it('低精度情报产生乐观偏置与延迟投递，公开硬账不受失真影响', () => {
    let s = initial(21);
    s.p1.intelAccuracy = 12;
    for (const id of groupIds) s.popGroups[id].support = 5;
    const accurate = structuredClone(s);
    accurate.p1.intelAccuracy = 80;
    const vAcc = buildClientView(accurate);
    const vLow = buildClientView(s);
    expect(vLow.dualDossier.byClass[0].moodLevel).toBeGreaterThan(vAcc.dualDossier.byClass[0].moodLevel);
    expect(vLow.hardLedger).toEqual(vAcc.hardLedger);
    s = stepTurn(s, blank(s));
    expect(s.delayedReportQueue.length).toBeGreaterThan(0);
    expect(s.delayedReportQueue[0].deliverAtHour).toBeGreaterThan(s.clock.elapsedHours);
    checkView(s);
  });

  it('七国各有六大战略地区且四十二地名互不重复，核心枢纽控制影响起义判定', () => {
    const names = new Set<string>();
    for (const c of listCountries()) {
      const s = createInitialState(c.id, 2026);
      expect(s.regions).toHaveLength(6);
      for (const r of s.regions!) names.add(r.name);
      expect(stageView(s).stageLamps!.length).toBeGreaterThan(0);
    }
    expect(names.size).toBe(42);

    const s = makeReadyAct3A(2);
    expect(computeRegionalHubControl(s.regions!)).toBeGreaterThan(50);
    expect(s.regions!.some(r => isCore(r) && secured(r))).toBe(true);
    expect(uprisingChecks(s).hubs).toBe(true);
    openSupply(s);
    expect(supplyLoss(s)).toBeGreaterThanOrEqual(0);
    advanceRegions(s, QUARTER);
    expect(orgSummary(s).formalMembers).toBe(s.resources.members);
    expect(currentAct(s)).toBe(3);
  });

  it.each(['合法妥协','盲动冒险','经济工联','躺平拖延'] as const)('%s 在七国配对种子中不得获胜', strategy => {
    for (const country of listCountries()) {
      const state = play(strategy,1,country.id);
      expect(state.ending).toBeTruthy();
      expect(state.ending!.endingId).not.toBe('total_victory');
      assertAllInvariants(state);
    }
  },45000);

  it('辩证列宁策略在多随机种子下可打通四幕与 24 个月巩固期并存在失败路径', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      let s = initial(seed);
      while (!s.ending && s.turn <= 240) {
        s = stepTurn(s, strategyOrders(s, '辩证列宁'));
      }
      expect(s.ending).toBeTruthy();
      seen.add(s.ending!.endingId);
      assertAllInvariants(s);
      checkView(s);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  }, 45000);
});

import { eventCooldownHours, hearingWeight } from '../contradictionEngines';
import { campaignCap } from '../modernSupplyChain';
import templates from '../../../data/narrative/translator_templates.json';

describe('v5 报刊、急件与结转后效果', () => {
  it('巩固期按月开放稿件，过期选稿回退到本期推荐', () => {
    const post = afterTransfer();
    for (const [id,threshold] of [['p2_red_tape_recall_hearing',6],['p2_rural_coop_credit_station',14],['p2_two_year_consolidation_ledger',16]] as const) {
      post.p2.consolidationTurnsSurvived = threshold - 1;
      expect(isEditorialTopicEligible(post,id)).toBe(false);
      post.p2.consolidationTurnsSurvived = threshold;
      expect(isEditorialTopicEligible(post,id)).toBe(true);
      expect(buildEditorialDrafts(post).some(d=>d.id===id)).toBe(true);
    }
    const s = initial(), o = createDefaultOrders(s);
    const fallback = stepTurn(s,{...o,editorialTopic:'act3a_martial_law_leak'});
    expect(fallback.lastEditorialTopic).toBeDefined();
    expect(fallback.lastEditorialTopic).toBe(stepTurn(s,o).lastEditorialTopic);
    expect(isEditorialTopicEligible(s,fallback.lastEditorialTopic!)).toBe(true);
  });

  it('地区接力在战略网络推进和地区重算后仍提升最弱两区', () => {
    const s = initial(); s.act = 2; s.clock.stage = 'act2';
    s.eventInstances = []; s.activeEventIds = [];
    s.regions!.forEach((r,i)=>{ r.workerOrg = 40+i; });
    const o = createDefaultOrders(s);
    o.allocations.underground_network = {members:0,helpers:0,cadreAssigned:false};
    o.cadreAssignments!.underground_network = null;
    const control = stepTurn(s,{...o,editorialTopic:'act2_petty_shopkeeper_tax_squeeze'});
    const next = stepTurn(s,{...o,editorialTopic:'act2_regional_strike_relay'});
    expect(next.lastEditorialTopic).toBe('act2_regional_strike_relay');
    expect(next.p1.preparedness.hub_factory_cells).toBeGreaterThan(control.p1.preparedness.hub_factory_cells);
    for (const {role} of s.regions!.slice(0,2)) {
      const trust = (state:V4State) => state.strategicNetwork.nodes.filter(n=>n.regionId===role).reduce((v,n)=>v+n.institutionalTrust,0);
      expect(trust(next)).toBeGreaterThan(trust(control));
      expect(next.regions!.find(r=>r.role===role)!.workerOrg).toBeGreaterThan(control.regions!.find(r=>r.role===role)!.workerOrg);
    }
    assertAllInvariants(next);
  });

  it('五种国际形势可投递全部十九条电讯，常规三期一次也轮换', () => {
    const seen = new Set<string>(), wire = templates.satiricalNewsWire.internationalWire;
    const neutral = {hegemonPressure:20,foreignLaborWave:20,greatPowerRivalry:20,globalCapitalCycle:0};
    for (const situation of [{hegemonPressure:80},{foreignLaborWave:80},{greatPowerRivalry:80},{globalCapitalCycle:-26},{}]) {
      const s = initial(9);
      Object.assign(s.international!,neutral,situation);
      let previous = '';
      for (s.turn=1; s.turn<=12; s.turn++) {
        s.reportHistory=[];
        publishReports(s,[]);
        const report=s.reportHistory.find(r=>r.channel==='international');
        if (!report) continue;
        expect(report.body).not.toBe(previous);
        previous=report.body; seen.add(report.body);
      }
    }
    expect(seen.size).toBe(19);
    expect(seen).toEqual(new Set(wire.map(dispatchText)));
  });

  it('议会与巩固事件分别归轨，听证权重、当前步长冷却和轮换均生效', () => {
    const event = (id:string) => eventById.get(id)!;
    expect(classifyEventTrack(event('EV_P4_17'))).toBe('policy');
    expect(classifyEventTrack(event('EV_P4_18'))).toBe('crisis');
    expect(classifyEventTrack(event('EV_M4_40'))).toBe('parliament');
    expect(getEventChoiceDemand('EV_M4_40','C').isPoliticalStance).toBe(true);
    expect(getEventChoiceDemand('EV_M4_40','A').isPoliticalStance).toBe(false);
    for (const id of ['EV_P4_02','EV_P5_PARL_01','EV_M4_40'])
      expect(hearingWeight(event(id),60,true)-hearingWeight(event(id),60,false)).toBe(6);
    expect(hearingWeight(event('EV_P4_17'),60,true)).toBe(1);
    expect(event('EV_P1_GLOBAL_SOLIDARITY').maxAct).toBe(3);
    const early = event('EV_P1_FLEX_EMPLOYMENT');
    expect(eventCooldownHours(early,QUARTER)).toBe(Math.max(early.cooldownHours??0,QUARTER*Math.max(5,early.cooldownTurns)));
    expect(eventCooldownHours(early,72)).toBe(Math.max(early.cooldownHours??0,72*Math.max(3,Math.ceil(early.cooldownTurns/2))));
    for (const turn of [7,8]) {
      const s = makeReadyAct3A(); s.turn=turn; s.p1.policeStingMeter=70;
      s.eventInstances=[]; s.activeEventIds=[]; s.triggeredEventHistory={};
      drawEvents(s);
      const drawnTracks = s.activeEventIds.map(id=>classifyEventTrack(event(id)));
      expect(drawnTracks.length).toBeGreaterThanOrEqual(1);
      expect(drawnTracks.length).toBeLessThanOrEqual(5);
      expect(Math.max(...drawnTracks.map(t=>drawnTracks.filter(k=>k===t).length))).toBeLessThanOrEqual(3);
      expect(s.activeEventIds.every(id=>currentClaimsHold(s,id))).toBe(true);
    }
  });

  it('已付排班提高准备度，急件优先锁定机动兵力并在工作线超编时显式上报', () => {
    const s = initial(), eventId='EV_P1_FLEX_EMPLOYMENT';
    s.eventInstances=[{id:'flex',eventId,openedAtHour:0,expiresAtHour:QUARTER}]; s.activeEventIds=[eventId];
    s.p1.preparedness.economic_agitation=34;
    s.strategicNetwork.campaigns=[{id:'legacy',regionId:'heavy_energy',startedAtHour:0,plannedDurationHours:QUARTER,
      requiredWorkHours:720,completedWorkHours:0,members:3,helpers:5,professionalStaff:1,status:'active'}];
    const demandA = getEventChoiceDemand(eventId, 'A').demand;
    const o = { allocations:{economic_agitation:{members:40,helpers:20,cadreAssigned:false}},eventResponses:{flex:{choiceIds:['A']}} };
    const p=previewPeriod(s,o), v=buildClientView(s,o);
    expect(v.mobileRemaining).toEqual(p.plan.remaining);
    expect(v.eventLockedWorkforce?.members).toBe(demandA.members);
    expect(v.mobileRemaining!.members).toBe(p.plan.available.members - 40 - demandA.members - 3);
    expect(v.activeEvents[0].choices[0].prepAssessment).toBe('已有基础');
    expect(v.activeEvents[0].responseRequirements![0].canFulfill).toBe(true);
    expect(stepTurn(s,o).recentResolvedLogs[0].outcomeGrade).toBe('prepared_win');
    // 当常规工作线排满全部出勤，急件仍优先锁定并如实报告工作线超编数
    o.allocations.economic_agitation.members = p.plan.available.members;
    const overView = buildClientView(s, o);
    expect(overView.activeEvents[0].responseRequirements![0].canFulfill).toBe(true);
    expect(overView.worklineOverbooked!.members).toBe(demandA.members);
    auditView(v);
  });

  it('真实急件的组织力变更在两次推导后仍有基层存量支撑', () => {
    const s = makeReadyAct3A(), eventId='EV_M4_40';
    s.eventInstances=[{id:'bill',eventId,openedAtHour:0,expiresAtHour:72}]; s.activeEventIds=[eventId];
    const control = stepTurn(s,{}), next = stepTurn(s,{eventResponses:{bill:{choiceIds:['A']}}});
    expect(next.recentResolvedLogs[0].outcomeGrade).toBe('prepared_win');
    expect(next.p1.preparedness.hub_factory_cells).toBeGreaterThan(control.p1.preparedness.hub_factory_cells+5);
    expect(next.p1.peripheralCoverage).toBeGreaterThan(control.p1.peripheralCoverage+5);
    expect(next.p1.effectiveOrgPower).toBeGreaterThan(control.p1.effectiveOrgPower);
    const loss = structuredClone(s);
    applyEffects(loss,{effectiveOrgPower:-10}); derive(loss);
    expect(loss.p1.effectiveOrgPower).toBeLessThan(s.p1.effectiveOrgPower);
    assertAllInvariants(next);
  });

  it('六成执行把军官忠诚度降低八点折为四点八，负面成本不打折', () => {
    const s = initial(), e = structuredClone(eventById.get('EV_P1_FLEX_EMPLOYMENT')!);
    s.eventInstances=[{id:'partial',eventId:e.id,openedAtHour:0,expiresAtHour:QUARTER}]; s.activeEventIds=[e.id];
    e.choices[0].rule.successEffects={officerLoyalty:-8,provocateurDepth:-5,fatigue:4};
    s.p1.preparedness.economic_agitation=35-9.8;
    const catalog=new Map([[e.id,e]]), o={eventResponses:{partial:{choiceIds:['A']}}};
    settleBudget(s,o,QUARTER,catalog);
    const batch=resolveDeploymentBatch(s,o,byLine(()=>0),key=>metric(s,key),catalog);
    expect(batch.results[0].execution).toBeCloseTo(.6);
    expect(batch.effects.officerLoyalty).toBeCloseTo(-4.8);
    expect(batch.effects.provocateurDepth).toBeCloseTo(-3);
    expect(batch.effects.fatigue).toBe(4);
  });
});

import {counterActions} from '../enemyAI';
import {byLine} from '../workforcePlanner';
import {classifyEventTrack} from '../contradictionEngines';
import {assertFinancialLedger,assertPopulationConservation,assertProfessionalRoster} from '../invariants';

describe('v5 组织、驻点、反扑与定性回执',()=>{
  it('书记分母排除干部和书记，开放名额与实际同期开班一致', () => {
    for (const country of listCountries()) {
      const s = createInitialState(country.id), o = s.organization;
      const summary = buildClientView(s).orgSummary!;
      expect(summary.cellSubjectMembers).toBe(o.veterans);
      expect(summary.cellCapacityMembers).toBe(o.branchLeaders*20);
      expect(enrollTraining(s,'professional',1000)).toBe(summary.availablePromotionSeats);
      expect(orgSummary(s).availablePromotionSeats).toBe(0);
      expect(enrollTraining(s,'professional',1)).toBe(0);
      assertAllInvariants(s);
    }
    const s = initial(), o = s.organization;
    o.veterans -= 40; o.branchLeaders += 40;
    expect(orgSummary(s).availablePromotionSeats).toBe(Math.floor(activeProfessionals(o)/2));
    expect(orgSummary(s).promotableLeaderPool).toBeGreaterThan(activeProfessionals(o));
    expect(competenceMultiplier(s.cadreRoster[0])).toEqual(specialtyMultiplier(s.cadreRoster[0],'legal_platform'));
  });

  it('冻结款由实付复核和地下联络逐步解冻，期初余额和总现金守恒', () => {
    const s = initial(); s.finance.restrictedCash = 4000;
    const o = createDefaultOrders(s), preview = buildClientView(s,o).budgetPreview!;
    expect(preview.spendableCash).toBe(s.resources.funds-4000);
    expect(preview.restrictedCash).toBeGreaterThan(0);
    expect(preview.restrictedCash).toBeLessThan(4000);
    expect(preview.projectedSpendableCash).toBe(preview.projectedClosingCash-preview.restrictedCash);
    expect(computeBudgetPreview(s,{}).restrictedCash).toBe(4000);
    const blocked = structuredClone(s); blocked.p1.policeStingMeter = 65;
    expect(computeBudgetPreview(blocked,o).restrictedCash).toBe(4000);
    const next = stepTurn(s,o);
    expect(next.lastBudget!.restrictedCash).toBe(preview.restrictedCash);
    expect(next.lastBudget!.projectedClosingCash).toBe(preview.projectedClosingCash);
    assertAllInvariants(next);
  });

  it('第一期从期初基线取趋势，九盏外部灯按各自指标比较，交接及巩固保留关键灯', () => {
    const s = initial(), next = stepTurn(s,createDefaultOrders(s));
    expect(next.history).toHaveLength(1);
    const view = buildClientView(next);
    expect(view.stageLamps!.some(l=>l.trend!=='flat')).toBe(true);
    const keys = ['globalCapitalCycle','hegemonPressure','foreignLaborWave','greatPowerRivalry'];
    const indicators = next.history[0].indicators!;
    const trend = (key:string) => {
      const delta = indicators[key] - s.initialIndicators![key];
      return Math.abs(delta)<1e-6 ? 'flat' : delta>0 ? 'up' : 'down';
    };
    for (const lamp of view.cyberLamps!) expect(lamp.trend).toBe(trend(lamp.key));
    view.internationalLamps!.forEach((lamp,i)=>expect(lamp.trend).toBe(trend(keys[i])));
    const extra = makeReadyAct3A(); beginClimax(extra,true);
    const lamps = stageLamps(extra);
    expect(lamps.filter(l=>l.group==='climax')).toHaveLength(5);
    expect(lamps.map(l=>l.key)).toEqual(expect.arrayContaining(['partyPurity','partyUnity','spontaneity','consciousness','leakBetrayalRisk','internationalProletariatSupport']));
    expect(stageLamps(afterTransfer()).map(l=>l.key)).toContain('internationalProletariatSupport');
  });

  it('零劳动与未付款均无战力，编辑实效与同刊期冷却共同控制签发', () => {
    const s = initial(), o = createDefaultOrders(s);
    expect(buildClientView(s,o).canPublishEditorial).toBe(true);
    const empty = structuredClone(o);
    empty.allocations.political_exposure.members=empty.allocations.political_exposure.helpers=0;
    const inactive = buildClientView(s,empty);
    expect(inactive.worklinePreviews!.political_exposure).toMatchObject({powerLevel:0,powerLabel:'未形成有效战力'});
    expect(inactive.canPublishEditorial).toBe(false);
    const broke = structuredClone(s); broke.resources.funds=0;
    const unpaid = buildClientView(broke,{...o,reliefRecipients:10000});
    expect(unpaid.worklinePreviews!.political_exposure.powerLevel).toBe(0);
    expect(unpaid.canPublishEditorial).toBe(false);
    publishEditorial(s,{},byLine(()=>1));
    expect(buildClientView(s,o).canPublishEditorial).toBe(false);
  });

  it('专项尾期只计日历重叠，欠工不能在最后两天补算整月', () => {
    const s = initial(); s.act=2; s.clock.stage='act2';
    const c = {id:'tail',regionId:'heavy_energy' as const,startedAtHour:0,plannedDurationHours:30*DAY,
      requiredWorkHours:300,completedWorkHours:0,members:20,helpers:10,professionalStaff:0,status:'active' as const};
    expect(campaignCap(c,MONTH)).toBeCloseTo(300);
    expect(campaignCap(c,MONTH,28*DAY)).toBeCloseTo(20);
    expect(campaignCap(c,MONTH,30*DAY)).toBe(0);
    s.clock.elapsedHours=s.finance.settledThroughHour=s.organization.lastUpdatedHour=s.parliament.lastUpdatedHour=s.strategicNetwork.lastUpdatedHour=28*DAY;
    s.eventInstances=[]; s.activeEventIds=[]; s.strategicNetwork.campaigns=[c];
    const next = stepTurn(s,{}), tail = next.strategicNetwork.campaigns[0];
    expect(tail.status).toBe('suspended');
    expect(tail.completedWorkHours).toBeCloseTo(20);
    expect(next.workforcePlan!.reservations.find(r=>r.id==='campaign:tail')!.hours).toBeLessThanOrEqual(2*DAY);
    assertAllInvariants(next);
  });

  it('地方网络充足才提拔具名同志，档案池耗尽后继续增补地方，党籍不重复计算',()=>{
    const s=initial(13),o=s.organization;
    const original=totalMembers(o);
    const n=Math.max(0,40-o.branchLeaders);
    o.branchLeaders+=n;o.veterans-=n;
    o.veterans-=70-o.local.active; o.local.active=70;
    s.resources.cadres=activeProfessionals(o);
    const oldLocal=o.local.active,oldCentral=o.centralActive;
    const reserves=s.cadreRoster.filter(c=>c.onReserve).map(c=>c.codename);
    const seats=28-oldCentral;
    o.training=[{track:'professional',count:seats+2,startedAtHour:0,creditedHours:0}];
    s.resources.funds=1000000;
    settleBudget(s,blank(s),QUARTER);
    advanceOrganization(s,byLine(k=>k==='intel_audit_discipline'?1:0),QUARTER);
    expect(s.cadreRoster).toHaveLength(28);
    expect(s.lastPromotionNames).toHaveLength(seats);
    expect(s.lastPromotionNames!.slice(0,reserves.length)).toEqual(reserves);
    expect(s.cadreRoster.every(c=>c.status==='active' && !c.onReserve)).toBe(true);
    expect(o.centralActive).toBe(28);
    expect(o.local.active).toBe(oldLocal+2);
    expect(totalMembers(o)).toBe(original);
    assertPopulationConservation(s);assertProfessionalRoster(s);
    expect(()=>assertProfessionalRoster({...s,organization:{...o,centralUnavailable:1}})).toThrow();
  });
  it('书记负担同时限制出勤和协调，审查与提拔扣除在训书记',()=>{
    const s=initial(),o=s.organization;
    const shift=Math.floor(o.veterans/10);o.veterans-=shift;o.branchLeaders+=shift;
    const full=availableWorkforce(s),orders=createDefaultOrders(s),work=byLine(()=>1);
    const strong=evaluateStances(s,orders,work);
    o.veterans+=o.branchLeaders-1;o.branchLeaders=1;
    expect(availableWorkforce(s).members).toBeLessThan(full.members);
    expect(evaluateStances(s,orders,work).coordination).toBeLessThan(strong.coordination);
    o.veterans-=8;o.branchLeaders=9;
    expect(enrollTraining(s,'professional',1)).toBe(1);
    expect(orgSummary(s)).toMatchObject({cellCapacityMembers:180,trainingProfessional:1,promotableLeaderPool:2,vettingCapacityPerPeriod:Math.floor(8*2*STAGE_HOURS[s.clock.stage]/DAY)});
    assertAllInvariants(s);
  });
  it.each([60,90])('%i 日专项在一个月内不能提前完工',days=>{
    const s=initial();s.act=2;s.clock.stage='act2';
    const o=blank(s);o.campaignOrders=[{id:'grid',regionId:'heavy_energy',serviceId:'power_cloud',startedAtHour:0,plannedDurationHours:days*DAY,requiredWorkHours:240,completedWorkHours:0,members:10,helpers:15,professionalStaff:0,status:'active'}];
    const next=stepTurn(s,o), c=next.strategicNetwork.campaigns[0];
    expect(next.clock.elapsedHours).toBe(720);expect(c.status).toBe('active');
    expect(c.completedWorkHours).toBeGreaterThan(0);expect(c.completedWorkHours).toBeLessThanOrEqual(240*30/days+1e-6);
    assertAllInvariants(next);
  });
  it('相同工时定向增加重工区出勤与扎根，继承驻点且可清空',()=>{
    const s=initial(8),o=createDefaultOrders(s),before=serializeState(s);
    const focused={...o,worklineFocusRegions:{hub_factory_cells:'heavy_energy' as const}};
    const view=buildClientView(s,focused);
    expect(view.worklinePreviews!.hub_factory_cells.focusRegionLabel).toBeTruthy();
    expect(serializeState(s)).toBe(before);auditView(view);
    const a=stepTurn(s,o),b=stepTurn(s,focused);
    const nodes=(state:V4State)=>state.strategicNetwork.nodes.filter(n=>n.regionId==='heavy_energy');
    const participants=(state:V4State)=>nodes(state).reduce((t,n)=>t+n.organizedParticipants,0);
    expect(participants(b)).toBeGreaterThan(participants(a));
    expect(b.regions!.find(x=>x.role==='heavy_energy')!.workerOrg).toBeGreaterThan(a.regions!.find(x=>x.role==='heavy_energy')!.workerOrg);
    expect(createDefaultOrders(b).worklineFocusRegions?.hub_factory_cells).toBe('heavy_energy');
    expect(inheritStandingOrders(b,{worklineFocusRegions:{hub_factory_cells:null}}).worklineFocusRegions?.hub_factory_cells).toBeNull();
  });
  it('查封、封号、冻结均有实际代价，并保留资金和人口账',()=>{
    const seen=new Set<string>();
    for(let seed=1;seed<=64&&seen.size<4;seed++){
      const s=initial(seed);s.lastEditorialChannel='factory_pamphlet';
      Object.assign(s.p1,{legalPresence:60,legalBaggage:48,regimeTactic:'repression',undergroundResilience:0,economicCrisis:20});
      Object.assign(s.cyber!,{surveillanceHeat:100,opsecHygiene:0});
      settleBudget(s,blank(s),QUARTER);
      const cash=s.resources.funds,helpers=s.organization.helpers;
      counterActions(s,byLine(()=>0),QUARTER);
      for(const a of s.enemyOps.recentActions){
        seen.add(a.kind);
        if(a.kind==='press_seizure'){
          expect(s.resources.funds).toBeLessThan(cash);expect(s.organization.helpers).toBeLessThan(helpers);
          expect(s.lastBudget?.eventAdjustment).toBe(s.resources.funds-cash);
          expect(s.enemyOps.sealedPressChannels.factory_pamphlet).toBeGreaterThan(QUARTER);
          const issue=publishEditorial(s,{editorialChannel:'factory_pamphlet'},byLine(()=>1));
          expect(issue?.impactNote).toContain('渠道遭查封');
        }
        if(a.kind==='account_ban'){expect(s.p1.legalPresence).toBeLessThan(60);expect(s.enemyOps.publicAccountBanUntilHour).toBeGreaterThan(QUARTER);}
        if(a.kind==='fund_freeze')expect(s.finance.restrictedCash).toBeGreaterThan(0);
      }
      assertFinancialLedger(s);assertPopulationConservation(s);
    }
    expect([...seen].sort()).toEqual(['account_ban','fund_freeze','local_sweep','press_seizure']);
    const s=initial(),o=blank(s);o.reserveMembers=0;o.reserveHelpers=0;
    o.allocations.legal_platform={members:10,helpers:20,cadreAssigned:false};
    const full=computeBudgetPreview(s,o,MONTH).income.legalBusiness;
    s.enemyOps.publicAccountBanUntilHour=DAY*30;
    expect(full).toBeGreaterThan(0);expect(computeBudgetPreview(s,o,MONTH).income.legalBusiness).toBe(Math.floor(full/2));
  });
  it('四轨配额、政治表态需求与新事件目录',()=>{
    for (const [prefix,n,track] of [['PARL',32,'parliament'],['CRACK',40,'crackdown'],['BLOOD',10,'crisis'],['POLICY',18,'policy']] as const) {
      const series = events.filter(e => e.id.startsWith('EV_P5_' + prefix + '_'));
      expect(series).toHaveLength(n);
      for (let i=1;i<=n;i++) {
        const id='EV_P5_'+prefix+'_'+String(i).padStart(2,'0');
        const event=eventById.get(id)!;
        expect(event,id).toBeDefined();
        expect(classifyEventTrack(event)).toBe(track);
        if(prefix==='POLICY'&&i>=14)expect(event.phase).toBe(2);
      }
    }
    for(const stage of ['act1','act2'] as const){
      const s=initial(9);s.act=stage==='act1'?1:2;s.clock.stage=stage;
      s.eventInstances=[];s.activeEventIds=[];s.triggeredEventHistory={};s.p1.policeStingMeter=65;
      drawEvents(s);const cards=buildClientView(s).activeEvents;
      expect(cards.length).toBeGreaterThan(0);expect(cards.length).toBeLessThanOrEqual(stage === 'act1' ? 4 : 6);
      expect(cards.every(c=>currentClaimsHold(s,canonicalEventKey(c.id)))).toBe(true);
      for(const c of cards)expect(c.track).toBe(classifyEventTrack(eventById.get(c.id)!));
    }
    const field = events.flatMap(e => e.choices.map(c => ({e,c}))).find(({e,c}) => classifyEventTrack(e) === 'parliament' && c.id !== 'D' && /停摆|跨厂纠察/.test(c.label));
    expect(field).toBeDefined();
    if (field) {
      const response = getEventChoiceDemand(field.e.id,field.c.id);
      expect(response.isPoliticalStance).toBe(false);
      expect(response.demand.members).toBeGreaterThan(3);
      expect(response.demand.helpers).toBeGreaterThan(6);
    }
    const d=getEventChoiceDemand('EV_P5_PARL_01','A');expect(d.isPoliticalStance).toBe(true);
    expect(d.demand.members).toBeGreaterThanOrEqual(5);
    expect(d.demand.fixedCost).toBeGreaterThanOrEqual(55);
    expect(d.demand.durationHours).toBeLessThanOrEqual(18);
  });
  it('旧档补齐反扑记录，四人至三十二人名册可往返，越界与伪造驻点拒收', () => {
    const old: SimulationState = structuredClone(initial());
    delete old.enemyOps;
    const restored = deserializeState(serializeState(old));
    expect(restored.enemyOps).toEqual({ sealedPressChannels:{}, publicAccountBanUntilHour:0, provocateurDepth:0, recentActions:[] });
    restored.cadreRoster = restored.cadreRoster.filter(c => c.status === 'active');
    expect(deserializeState(serializeState(restored)).cadreRoster).toHaveLength(4);
    const reserve = { ...restored.cadreRoster[0], status:'hiding' as const, onReserve:true, assignedWorkline:null };
    for (let i = 4; i < 32; i++) restored.cadreRoster.push({ ...reserve, id:'reserve-' + i });
    expect(deserializeState(serializeState(restored)).cadreRoster).toHaveLength(32);
    restored.cadreRoster.push({ ...reserve,id:'overflow' });
    expect(() => deserializeState(serializeState(restored))).toThrow();
    restored.cadreRoster.pop();
    restored.standingOrders = inheritStandingOrders(restored);
    restored.standingOrders.worklineFocusRegions = { legal_platform:'heavy_energy' };
    expect(() => deserializeState(serializeState(restored))).toThrow('驻点记录缺损');
  });
  it('内线收网优先影响暴露最高的在岗人员，中派妥协议案产生履约记录', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 64 && kinds.size < 3; seed++) {
      const s = initial(seed), exposed = s.cadreRoster[2];
      exposed.exposureHeat = 90;
      s.enemyOps.provocateurDepth = 75;
      Object.assign(s.p1,{ economicCrisis:60, fiscalDeficit:30 });
      const illusion = s.p1.systemIllusion;
      counterActions(s,byLine(() => 0),QUARTER);
      for (const a of s.enemyOps.recentActions) {
        kinds.add(a.kind);
        if (a.kind === 'provocateur_raid') {
          expect(exposed.status).toBe('arrested');
          expect(s.organization.centralUnavailable).toBe(1);
        }
        if (a.kind === 'zubatov_split') {
          expect(s.p1.systemIllusion).toBeGreaterThan(illusion);
          expect(s.parliament.factions.centrist_reformists.commitments.at(-1)?.status).toBe('open');
        }
        expect(s.delayedReportQueue.some(x => x.report.id === a.id && x.report.channel === 'security_alert' && x.report.severity === 'critical')).toBe(true);
      }
      assertPopulationConservation(s);
      assertProfessionalRoster(s);
    }
    expect([...kinds].sort()).toEqual(['local_sweep','provocateur_raid','zubatov_split']);
  });
  it('趋势取上一次已结转记录，预览不会修改历史或随机流', () => {
    const s = initial(31);
    const a = stepTurn(s, createDefaultOrders(s));
    const b = stepTurn(a, createDefaultOrders(a));
    const prior = b.history.at(-2)!.indicators!;
    b.p1.spontaneity = prior.spontaneity + 1;
    b.p1.consciousness = prior.consciousness - 1;
    b.p1.fatigue = prior.fatigue;
    const saved = serializeState(b);
    const lamps = buildClientView(b,createDefaultOrders(b)).stageLamps!;
    for (const [key,trend] of [['spontaneity','up'],['consciousness','down'],['fatigue','flat']]) {
      expect(lamps.find(l => l.key === key)?.trend).toBe(trend);
    }
    expect(serializeState(b)).toBe(saved);
  });
  it('两阶段灯牌、九维外部态势、趋势与上期回执（无出戏四象限条目）',()=>{
    const s=initial(),v=buildClientView(s,createDefaultOrders(s));
    const keys='spontaneity consciousness fatigue systemIllusion economicCrisis inflationRate capitalFlight fiscalDeficit regimeTactic bourgeoisChaos rivalPartyChaos enemyPanicUnity coupClock soldierAlienation officerLoyalty partyPurity partyUnity peripheralCoverage legalPresence legalBaggage undergroundResilience intelAccuracy effectiveOrgPower undisciplinedRiotRisk leakBetrayalRisk internationalTurmoil internationalProletariatSupport'.split(' ');
    expect(v.stageLamps!.map(l=>l.key)).toEqual(expect.arrayContaining(keys));
    expect(v.stageLamps!.some(l=>l.key==='quadrant')).toBe(false);
    const next=stepTurn(s,createDefaultOrders(s)),receipt=buildClientView(next),post=buildClientView(afterTransfer());
    expect(receipt.lastTurnSummary?.turn).toBe(1);expect(receipt.lastTurnSummary?.resourceLine).toContain('核心骨干');
    expect(post.stageLamps!.map(l=>l.key)).toEqual(expect.arrayContaining('specialistUsability specialistSabotageRisk cityMaintenance oldRemnantCounterattack cadreCorruption postWinRelaxation newLaborDiscipline breathingRoom treasury partyPurity partyUnity'.split(' ')));
    for(const view of [v,receipt,post]){
      expect(view.cyberLamps).toHaveLength(5);expect(view.internationalLamps).toHaveLength(4);
      expect(view.pressChannelStatus).toHaveLength(3);expect(Object.keys(view.worklinePreviews!)).toHaveLength(12);
      expect(Object.keys(view.stancePreviews!)).toHaveLength(5);
      for(const l of view.stageLamps!){expect(l.group).toBeTruthy();expect(['up','flat','down']).toContain(l.trend);}
      auditView(view);
    }
  });

  it('v6 回归：密报期数严格对齐刚结转期号、多骨干扎堆抬高交叉暴露、议会急件双向演化各党关系', () => {
    // 1. 期数一致防错位：结算第 1 期推进到第 2 期后，急件回执和告警归入第 1 期而非误标成第 2 期
    const s0 = initial(15);
    const firstEv = s0.eventInstances[0];
    const o0 = createDefaultOrders(s0);
    o0.eventResponses![firstEv.id] = { choiceIds: ['A'], priority: 1 };
    const s1 = stepTurn(s0, o0);
    expect(s1.turn).toBe(2);
    expect(s1.lastTurnSummary?.turn).toBe(1);
    const outcomeReport = s1.reportHistory.find(r => r.channel === 'event_outcome');
    expect(outcomeReport?.turn).toBe(1);

    // 2. 同线扎堆 ≥3 名职业革命家发出交叉暴露预警并抬高暴露热度
    const sCrowd = initial(16);
    const activeIds = sCrowd.cadreRoster.filter(c => c.status === 'active').map(c => c.id);
    const oCrowd = blank(sCrowd);
    oCrowd.cadreTeamAssignments = { political_exposure: activeIds.slice(0, 3) };
    oCrowd.allocations.political_exposure = { cadreAssigned: true, members: 20, helpers: 40, localStaff: 0 };
    const crowdView = buildClientView(sCrowd, oCrowd);
    expect(crowdView.worklinePreviews!.political_exposure.crowdingWarning).toContain('交叉暴露');
    const afterCrowd = stepTurn(sCrowd, oCrowd);
    const oSolo = blank(sCrowd);
    oSolo.cadreTeamAssignments = { political_exposure: [activeIds[0]] };
    oSolo.allocations.political_exposure = { cadreAssigned: true, members: 20, helpers: 40, localStaff: 0 };
    const afterSolo = stepTurn(sCrowd, oSolo);
    expect(afterCrowd.cadreRoster[0].exposureHeat).toBeGreaterThan(afterSolo.cadreRoster[0].exposureHeat);

    // 3. 外部政党关系由议会急件抉择双向动态演化（揭露中派使对方高层敌视、妥协则滑向招安）
    const sParl = initial(17);
    sParl.act = 2; sParl.clock.stage = 'act2';
    sParl.eventInstances = [{ id: 'parl-centrist', eventId: 'EV_P1_CENTRIST_UNITY_TRAP', openedAtHour: 0, expiresAtHour: QUARTER }];
    sParl.activeEventIds = ['EV_P1_CENTRIST_UNITY_TRAP'];
    sParl.p1.preparedness.political_exposure = 80;
    const beforeAtt = sParl.parliament.factions.centrist_reformists.attitudeTowardUs ?? 0;
    const oExpose = createDefaultOrders(sParl);
    oExpose.eventResponses = { 'parl-centrist': { choiceIds: ['A'], priority: 1 } };
    const afterExpose = stepTurn(sParl, oExpose);
    expect(afterExpose.parliament.factions.centrist_reformists.attitudeTowardUs!).toBeLessThan(beforeAtt);
    expect(afterExpose.p1.factionRelations.centrist_reformists).toBe('hostile');

    const oMerge = createDefaultOrders(sParl);
    oMerge.eventResponses = { 'parl-centrist': { choiceIds: ['B'], priority: 1 } };
    const afterMerge = stepTurn(sParl, oMerge);
    expect(afterMerge.parliament.factions.centrist_reformists.ourStanceScore!).toBeGreaterThan(0);

    // 4. 《怎么办？》手工业方式警报：秘密核心线空置且外围扩大时，泄密风险显著高于核心专业覆盖
    const sCraft = initial(18);
    sCraft.organization.helpers = 1800; sCraft.resources.helpers = 1800;
    sCraft.standingOrders = inheritStandingOrders(sCraft, {
      ...blank(sCraft),
      cadreTeamAssignments: { economic_agitation: [sCraft.cadreRoster[0].id] },
      allocations: { ...blank(sCraft).allocations, economic_agitation: { cadreAssigned: true, members: 20, helpers: 100, localStaff: 0 } },
    });
    derive(sCraft);
    const sPro = structuredClone(sCraft);
    sPro.standingOrders = inheritStandingOrders(sPro, {
      ...blank(sPro),
      cadreTeamAssignments: {
        underground_network: [sPro.cadreRoster[2].id],
        political_exposure: [sPro.cadreRoster[1].id],
        intel_audit_discipline: [sPro.cadreRoster[3].id],
      },
    });
    derive(sPro);
    expect(sCraft.p1.leakBetrayalRisk).toBeGreaterThan(sPro.p1.leakBetrayalRisk + 5);
    expect(buildClientView(sCraft).orgSummary!.craftRiskTone).toBe('danger');
  });

  it('v7 回归：真实货币9项账簿守恒、历史资金效果与检定定标、自然宏观演进无伪回合锁、显式暂不介入与高危反扑重惩', () => {
    // 1. 真实货币 9 项支出守恒与列宁主义分层核算（在职党员/帮手食宿路费 + 分线器材物料 + 脱产生活费 + 秘密据点持续维护）
    const sFin = initial(19172026);
    expect(sFin.resources.funds).toBe(598000);
    const oFin = createDefaultOrders(sFin);
    expect(Object.keys(oFin.eventResponses ?? {})).toHaveLength(0); // 不再预填假空响应
    const bp = computeBudgetPreview(sFin, oFin);
    expect(bp.income.dues).toBeGreaterThan(0);
    expect(bp.income.helperDonations ?? 0).toBeGreaterThan(0);
    expect(bp.expenses.professionalStaff).toBeGreaterThan(50000);
    expect(bp.expenses.fieldAllowance ?? 0).toBeGreaterThan(0);
    expect(bp.expenses.worklineMaterials ?? 0).toBeGreaterThan(0);
    const wlSum = Object.values(bp.expenses.worklines).reduce((a, b) => a + b, 0);
    expect((bp.expenses.fieldAllowance ?? 0) + (bp.expenses.worklineMaterials ?? 0)).toBe(wlSum);
    expect(bp.expenses.infrastructure).toBeGreaterThan(20000);
    auditView(buildClientView(sFin, oFin));

    // 2. 历史 effects.funds 与 metric='funds' 真实货币定标（富商遗产绝不倒贴，funds 检定按月薪储备真实生效）
    expect(metric(sFin, 'funds')).toBeCloseTo(130, 1);
    const sBequest = initial(2026);
    sBequest.eventInstances = [{ id: 'bq', eventId: 'EV_P1_RICH_BEQUEST', openedAtHour: 0, expiresAtHour: QUARTER }];
    sBequest.activeEventIds = ['EV_P1_RICH_BEQUEST'];
    sBequest.p1.preparedness.underground_network = 90;
    sBequest.p1.preparedness.intel_audit_discipline = 90;
    const oBq = blank(sBequest);
    oBq.eventResponses = { bq: { choiceIds: ['A'], priority: 1 } };
    const afterBq = stepTurn(sBequest, oBq);
    expect(afterBq.lastBudget!.eventAdjustment ?? 0).toBeGreaterThan(50000);
    assertAllInvariants(afterBq);

    // 3. Q3B 自然宏观演进（零人工回合锁）：七国开局均在第一幕，维拉尼亚在第 3–5 期自然切入第二幕，卡拉帕/北境不再第 1 期空降 Act 2
    for (const c of listCountries()) {
      const sc = createInitialState(c.id, 19172026);
      expect(sc.act, c.id).toBe(1);
      expect(sc.clock.stage, c.id).toBe('act1');
    }
    let sPace = createInitialState('middle_income_semi_periphery', 19172026);
    let act2Turn = 99;
    for (let t = 1; t <= 6; t++) {
      const o = createDefaultOrders(sPace);
      for (const inst of sPace.eventInstances) o.eventResponses![inst.id] = { choiceIds: [], priority: 0, declined: true };
      sPace = stepTurn(sPace, o);
      if (act2Turn === 99 && sPace.act >= 2) act2Turn = sPace.turn;
    }
    expect(act2Turn).toBeGreaterThanOrEqual(3);
    expect(act2Turn).toBeLessThanOrEqual(6);

    // 4. Q1 显式 0 资源「暂不介入」：不占用兵力与经费；放任高危搜捕反扑真实触发党员/帮手被捕流失与核心骨干暴露/离岗，且全部守恒成立
    const sDecline = initial(31);
    sDecline.eventInstances = [{ id: 'raid-decline', eventId: 'EV_P5_CRACK_01', openedAtHour: 0, expiresAtHour: QUARTER }];
    sDecline.activeEventIds = ['EV_P5_CRACK_01'];
    sDecline.p1.policeStingMeter = 50;
    sDecline.cadreRoster[0].exposureHeat = 65;
    const prevM = sDecline.resources.members, prevH = sDecline.organization.helpers;
    const oDecline = blank(sDecline);
    oDecline.eventResponses = { 'raid-decline': { choiceIds: [], priority: 0, declined: true } };
    const planDecline = planWorkforce(sDecline, oDecline);
    expect(planDecline.eventLocked).toEqual({ professionalStaff: 0, members: 0, helpers: 0 });
    expect(computeBudgetPreview(sDecline, oDecline).expenses.emergencyResponses).toBe(0);
    const viewDecline = buildClientView(sDecline, oDecline);
    expect(viewDecline.activeEvents[0].declinePreview?.severity).toBe('severe');
    auditView(viewDecline);
    const afterDecline = stepTurn(sDecline, oDecline);
    expect(afterDecline.recentResolvedLogs[0].outcomeGrade).toBe('declined');
    expect(afterDecline.recentResolvedLogs[0].choiceLabel).toBe('暂不介入');
    expect(afterDecline.resources.members).toBeLessThan(prevM);
    expect(afterDecline.organization.helpers).toBeLessThan(prevH);
    expect(afterDecline.cadreRoster[0].status !== 'active' || afterDecline.cadreRoster[0].exposureHeat > 65).toBe(true);
    assertAllInvariants(afterDecline);

    // 5. 高压幕次急件并发扩容：Act 2=4–5、Act 3a=5–6、Act 4=4–5
    const sA3 = makeReadyAct3A();
    sA3.p1.economicCrisis = 65; sA3.p1.bourgeoisChaos = 58;
    sA3.eventInstances = []; sA3.activeEventIds = []; sA3.triggeredEventHistory = {};
    drawEvents(sA3);
    expect(sA3.eventInstances.length).toBeGreaterThanOrEqual(1);
    expect(sA3.eventInstances.length).toBeLessThanOrEqual(5);
  });

  it('v8 回归：人力归队回执与首期充足机动池、富商遗产实打实进账并入常驻账簿、脱产生活费平衡与防误招安/二阶段自动迁移', () => {
    // 1. 首期 58/42 排班不设隐藏 reserveMembers，批完急件仍保留充足机动党员，且下期急件兵力全额归队并写明回执
    const s0 = initial(19172026);
    const o0 = createDefaultOrders(s0);
    expect(o0.reserveMembers).toBe(0);
    const v0 = buildClientView(s0, o0);
    expect(v0.workforceBreakdown!.mobileMembers).toBeGreaterThanOrEqual(50);
    for (const inst of s0.eventInstances) {
      o0.eventResponses![inst.id] = { choiceIds: ['A'], priority: 1 };
    }
    const v0After = buildClientView(s0, o0);
    expect(v0After.workforceBreakdown!.mobileMembers).toBeGreaterThanOrEqual(10);
    const s1 = stepTurn(s0, o0);
    const v1 = buildClientView(s1, createDefaultOrders(s1));
    expect(v1.workforceBreakdown!.eventLockedMembers).toBe(0);
    expect(v1.lastTurnSummary?.manpowerLine).toContain('已全部归队');
    expect(v1.lastTurnSummary?.eventDigestLine).toContain('急件结案');
    auditView(v1);

    // 2. 急件骨干优先用机动中央骨干，不无端顶掉常设工作线地方专职；且 canFulfill 不把已占线中央骨干误算为可用急件骨干
    const sStaff = initial(19);
    const oStaff = blank(sStaff);
    oStaff.allocations.political_exposure = { cadreAssigned: true, members: 10, helpers: 10, localStaff: 2 };
    oStaff.cadreTeamAssignments = { political_exposure: [sStaff.cadreRoster[0].id, sStaff.cadreRoster[1].id, sStaff.cadreRoster[2].id] };
    // 剩余 1 名空闲中央骨干 + 3 名地方专职（2 名在工作线）；1 个需 1 骨干的急件应先用空闲中央骨干，工作线地方专职 0 超编
    sStaff.eventInstances = [{ id: 'tech-1', eventId: 'EV_P1_RICH_BEQUEST', openedAtHour: 0, expiresAtHour: QUARTER }];
    sStaff.activeEventIds = ['EV_P1_RICH_BEQUEST'];
    const planStaff = planWorkforce(sStaff, oStaff);
    expect(planStaff.worklineOverbooked!.professionalStaff).toBe(0);

    // 3. 富商子弟遗产（A 接管 / D 独立互助信托）：实打实大额进账 + 写入上期实结流水 + 下期起产生持续常驻收益写进收支明细
    const sTrust = initial(2026);
    sTrust.eventInstances = [{ id: 'bq-d', eventId: 'EV_P1_RICH_BEQUEST', openedAtHour: 0, expiresAtHour: QUARTER }];
    sTrust.activeEventIds = ['EV_P1_RICH_BEQUEST'];
    sTrust.p1.preparedness.legal_platform = 90;
    const oTrust = blank(sTrust);
    oTrust.eventResponses = { 'bq-d': { choiceIds: ['D'], priority: 1 } };
    const afterTrust = stepTurn(sTrust, oTrust);
    expect(afterTrust.lastBudget!.eventAdjustment ?? 0).toBeGreaterThan(150000);
    expect(afterTrust.lastBudget!.eventCashLogs!.some(item => item.title.includes('富商子弟遗产') && item.amount > 150000)).toBe(true);
    expect(afterTrust.recentResolvedLogs[0].narrative).toContain('现款实入');
    expect(afterTrust.recentResolvedLogs[0].narrative).toContain('独立互助信托');
    const nextTrustView = buildClientView(afterTrust, createDefaultOrders(afterTrust));
    expect(nextTrustView.lastBudgetSummary!.openingCash + nextTrustView.lastBudgetSummary!.totalIncome - nextTrustView.lastBudgetSummary!.plannedPayment + nextTrustView.lastBudgetSummary!.eventAdjustment)
      .toBe(nextTrustView.lastBudgetSummary!.closingCash);
    expect(nextTrustView.budgetPreview!.income.eventGrants ?? 0).toBeGreaterThan(45000);
    expect(nextTrustView.budgetPreview!.meta!.activeGrantLabels).toContain('独立工人互助信托输血');
    auditView(nextTrustView);

    // 中央与地方分档核算，七国开局常规收支均保持盈余。
    for (const c of listCountries()) {
      const sc = createInitialState(c.id, 19172026);
      const bp = computeBudgetPreview(sc, createDefaultOrders(sc));
      const regIn = bp.income.dues + (bp.income.helperDonations ?? 0) + bp.income.legalBusiness + bp.income.sympathizers + (bp.income.eventGrants ?? 0);
      expect(regIn, c.id).toBeGreaterThan(bp.payableTotal);
      if (c.id === 'middle_income_semi_periphery') {
        const price=1+.36*(sc.p1.inflationRate??0)/100+.22*sc.p1.economicCrisis/100;
        expect(bp.expenses.professionalStaff).toBe(Math.ceil((4*.56+11*.30)*3*price*sc.nationalScale.medianMonthlyIncome));
        expect(bp.meta!.monthlyStipendPerStaff).toBeLessThan(3500);
      }
    }

    // 5. 防误招安陷阱：多次正当有限联动不会把小资左翼顶进 unprincipled_merger
    const sDip = initial(21);
    sDip.parliament.factions.petty_left_democrats.ourStanceScore = 58;
    sDip.p1.factionRelations.petty_left_democrats = 'tactical_alliance';
    for (let i = 0; i < 4; i++) {
      recordEventDiplomacy(sDip, '小业主合作社联署议案', '地方代表联合质询税负', '签署有限协议联合质询', '有限结盟争取合作', {}, true, true);
    }
    expect(sDip.parliament.factions.petty_left_democrats.ourStanceScore).toBeLessThanOrEqual(60);
    expect(sDip.p1.factionRelations.petty_left_democrats).toBe('tactical_alliance');
    const sP2 = afterTransfer(3);
    // 模拟刚进入二阶段时旧排班里二阶段两条新线为 0，createDefaultOrders 应自动迁移排班使其非零
    sP2.standingOrders!.allocations.city_supply_defense = { cadreAssigned: false, members: 0, helpers: 0, localStaff: 0 };
    sP2.standingOrders!.allocations.specialist_oversight = { cadreAssigned: false, members: 0, helpers: 0, localStaff: 0 };
    const p2Auto = createDefaultOrders(sP2);
    expect(p2Auto.allocations.city_supply_defense.members).toBeGreaterThan(0);
    expect(p2Auto.allocations.specialist_oversight.members).toBeGreaterThan(0);
  });
});

describe('跨期账簿、实派与接管反馈', () => {
  it('七国首期按总额取整后分摊余数，不隐扣预备队', () => {
    for (const country of listCountries()) {
      const s = createInitialState(country.id), o = createDefaultOrders(s);
      const available = availableWorkforce(s);
      for (const k of ['members','helpers'] as const) {
        const deployed = lines.reduce((n,line) => n + o.allocations[line][k], 0);
        expect(deployed).toBe(Math.floor(available[k] * .58));
      }
      expect([o.reserveMembers,o.reserveHelpers]).toEqual([0,0]);
    }
  });

  it('急件挤占满排时按实派人数登记资历和回执，短班按实付工时计费', () => {
    const s = initial(), eventId = 'EV_P1_FLEX_EMPLOYMENT';
    s.activeEventIds = [eventId];
    s.eventInstances = [{ id:'short', eventId, openedAtHour:0, expiresAtHour:6 }];
    const o = blank(s);
    o.reserveMembers = 0;
    o.allocations.economic_agitation.members = availableWorkforce(s).members;
    o.eventResponses = { short:{choiceIds:['A']} };
    const view = buildClientView(s,o), next = stepTurn(s,o);
    const req = view.activeEvents[0].responseRequirements!.find(r => r.choiceId === 'A')!;
    expect(req.canFulfill).toBe(false);
    expect(req.estimatedCost).toBe(next.lastBudget!.due['event:short:A']);
    expect(next.workforcePlan!.reservations.every(r => r.newcomers === 0)).toBe(true);
    expect(view.worklineOverbooked!.members).toBeGreaterThan(0);
    expect(next.lastTurnSummary!.manpowerLine).toContain('实派 ' + view.workforceBreakdown!.standingDeployedMembers + ' 名党员');
    next.workforcePlan!.eventLocked!.members++;
    expect(() => assertAllInvariants(next)).toThrow(/急件锁定/);
  });

  it('同一进项按有效小时结转，整季和月、周、日、六小时组合精确相等', () => {
    const settle = (periods:number[]) => {
      const s = initial();
      s.finance.recurringGrants = [
        {id:'fixed',label:'分期拨付',monthlyWageUnits:1.37,expiresAtHour:37*DAY+6},
        {id:'trust',label:'长期信托',monthlyWageUnits:2.5},
      ];
      let income = 0;
      for (const dt of periods) {
        const preview = computeBudgetPreview(s,{},dt);
        const bill = settleBudget(s,{},dt);
        expect(preview.income).toEqual(bill.income);
        income += bill.income.eventGrants!;
        s.clock = advanceClock(s.clock,dt);
      }
      expect(s.finance.recurringGrants.map(g=>g.id)).toEqual(['trust']);
      return income;
    };
    const expected = Math.floor(4600 * (1.37 * 37.25 / 30 + 7.5));
    expect(settle([QUARTER])).toBe(expected);
    expect(settle([MONTH,7*DAY,6,DAY,QUARTER-38*DAY-6])).toBe(expected);
  });

  it('遗产拨付从次期期初足算一年，流水与总账分别校验', () => {
    const s = initial(2026), eventId = 'EV_P1_RICH_BEQUEST';
    s.activeEventIds = [eventId];
    s.eventInstances = [{ id:'fund', eventId, openedAtHour:0, expiresAtHour:QUARTER }];
    s.p1.preparedness.underground_network = s.p1.preparedness.intel_audit_discipline = 90;
    const next = stepTurn(s,{...blank(s),eventResponses:{fund:{choiceIds:['A']}}});
    expect(next.lastBudget!.income.eventGrants).toBe(0);
    expect(next.finance.recurringGrants![0].expiresAtHour).toBe(next.clock.elapsedHours + 12*MONTH);
    next.lastBudget!.eventCashLogs![0].amount++;
    expect(() => deserializeState(serializeState(next))).toThrow(/事件流水/);
  });

  it('同一复核力度下分成六小时短班不会凭空加速小额解冻', () => {
    const frozenAfter = (steps:number[]) => {
      const s = initial();
      s.finance.restrictedCash = 120;
      const orders = createDefaultOrders(s);
      for (const dt of steps) {
        settleBudget(s,orders,dt);
        s.clock = advanceClock(s.clock,dt);
      }
      return s.finance.restrictedCash;
    };
    const whole = frozenAfter([7*DAY]);
    expect(whole).toBeLessThan(120);
    expect(frozenAfter(Array(28).fill(6))).toBe(whole);
  });

  it('单名支部骨干六小时审查不足一人时保留尾数，到达一人即可接纳', () => {
    const s = initial();
    // 保留支部席位，只留一名书记当班，其余脱产受训。
    s.organization.training.push({track:'professional',count:s.organization.branchLeaders-1,startedAtHour:0,creditedHours:0});
    s.p1.economicCrisis = 100;
    s.p1.partyUnity = 100;
    s.p1.fatigue = 0;
    for (const group of Object.values(s.popGroups)) group.support = 80;
    const work = Object.fromEntries(lines.map(k => [k,1])) as Record<typeof lines[number], number>;
    const joins = [];
    for (let i=0; i<3; i++) {
      joins.push(advanceOrganization(s,work,6).joined);
      s.clock = advanceClock(s.clock,6);
    }
    expect(joins).toEqual([0,1,0]);
  });

  it('视图档号可回签，旧档原号仍可用，终局史料和常驻款标签也要校对', () => {
    const s = initial(), eventId = 'EV_P1_FATIGUE_DESPAIR', id = eventId + '@0';
    s.act = 2;
    s.clock.stage = 'act2';
    s.activeEventIds = [eventId];
    s.eventInstances = [{ id,eventId,openedAtHour:0,expiresAtHour:QUARTER }];
    s.finance.recurringGrants = [{id:'grant',label:'AI测试系统 20％',monthlyWageUnits:1}];
    const view = buildClientView(s), key = view.activeEvents[0].instanceId!;
    auditView(view);
    expect(key).toBe(clientEventKey(id));
    const answer = (k:string) => stepTurn(s,{...blank(s),eventResponses:{[k]:{choiceIds:['A']}}});
    const next = answer(key);
    expect(next.recentResolvedLogs[0].choiceId).toBe('A');
    expect(next).toEqual(answer(id));
    next.history[0].keyEventTitles.push('AI测试 70/100');
    next.ending = debrief(next,'internal_collapse');
    auditView(buildClientView(next));
    expect(next.history[0].keyEventTitles.at(-1)).toContain('AI');
  });

  it('短班交接后撤回旧急件，新阶段无占位，月份与真实接管时刻一致', () => {
    let s = makeReadyAct3A(), eventId = 'EV_P1_FLEX_EMPLOYMENT';
    s.activeEventIds = [eventId];
    s.eventInstances = [{id:'old',eventId,openedAtHour:0,expiresAtHour:QUARTER}];
    s = stepTurn(s,{...createDefaultOrders(s),transitionRequest:'begin_climax',climaxOrders:[]});
    expect(s.eventInstances.some(x=>x.id==='old')).toBe(true);
    for (let i=0; i<5 && s.phase===1; i++) {
      s = stepTurn(s,{...strategyOrders(s,'辩证列宁'),eventResponses:{},eventChoices:{}});
    }
    expect(s.phase).toBe(2);
    expect(s.resolvedInstanceIds.filter(k=>k==='old')).toHaveLength(1);
    expect(s.eventInstances.every(x=>eventCatalog.get(x.eventId)!.phase===2)).toBe(true);
    expect(s.p2.consolidationHours).toBe(0);
    s.p2.consolidationHours = MONTH;
    s.p2.consolidationTurnsSurvived = 1;
    expect(() => assertAllInvariants(s)).toThrow(/交接时刻/);
  });

  it('专家流失与劳动纪律下滑降低保供，断供反过来抬高复辟压力', () => {
    const s = afterTransfer(), o = blank(s);
    const simulate = (skill:number, discipline:number) => {
      const draft = structuredClone(s);
      draft.p2.specialistUsability = skill;
      draft.p2.newLaborDiscipline = discipline;
      settleBudget(draft,o,MONTH);
      advanceStrategicNetwork(draft,o,fundedActivity(draft,o).work,MONTH);
      return draft.p2.cityMaintenance;
    };
    const healthy = simulate(90,90);
    expect(simulate(10,90)).toBeLessThan(healthy);
    expect(simulate(90,10)).toBeLessThan(healthy);
    const w = previewPeriod(s,o).work;
    const pressure = (supply:number) => {
      const draft = structuredClone(s);
      draft.p2.cityMaintenance = supply;
      consolidate(draft,w,MONTH);
      return draft.p2.oldRemnantCounterattack;
    };
    expect(pressure(35)).toBeGreaterThan(pressure(85));
  });

  it('拒绝损坏的随机流与群体意见键', () => {
    const s = initial();
    s.randomStreams!.economy = 2 ** 32;
    expect(() => deserializeState(serializeState(s))).toThrow(/随机流/);
    const t = initial(), m = t.popGroups.hub_industrial_workers.ideology;
    Object.assign(m,{other:m.socialist});
    Reflect.deleteProperty(m,'socialist');
    expect(() => assertAllInvariants(t)).toThrow(/类别/);
  });
});
