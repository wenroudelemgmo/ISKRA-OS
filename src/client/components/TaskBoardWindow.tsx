import '../styles/stances.css';
import { Reading } from './DesktopFeedback';
import React, { useEffect, useMemo, useState } from 'react';
import type {
  ClientViewModel,
  ClimaxOrder,
  DomainId,
  EmergencyFundingKind,
  EmergencyFundingOrder,
  ExternalFactionId,
  RegionRoleTag,
  StrategicCampaign,
  TurnOrders,
  WorkforceAvailability,
  WorklineAllocation,
  WorklineId,
} from '@data/schema/data_contract';
import {
  DAY,
  EMERGENCY_FUNDING_META,
  FACTION_META,
  LIFELINE_META,
  REGION_ROLE_LABELS,
  SECRET_CORE_LINES,
  phaseStanceMeta,
  phaseWorklineMeta,
  PHASE2_WORKLINE_IDS,
  factionIds,
  fieldLines,
} from '@engine/index';
import { soundManager } from '@client/audio/soundManager';

export interface QualitativeReadinessItem {
  key: string;
  label: string;
  ok: boolean;
  hint?: string;
}

interface TaskBoardWindowProps {
  view: ClientViewModel;
  orders: TurnOrders;
  requestedTab?: 'worklines' | 'stances_finance';
  requestedTabNonce?: number;
  deployableCentral: number;
  usedCentral: number;
  totalLocalStaff: number;
  usedLocalStaff: number;
  availableWorkforce: WorkforceAvailability;
  usedMembers: number;
  usedHelpers: number;
  eventLocked: WorkforceAvailability;
  worklineOverbooked: WorkforceAvailability;
  activeCampaigns: StrategicCampaign[];
  nextFundingHour: Partial<Record<EmergencyFundingKind, number>>;
  currentHour: number;
  donationAdvance: number;
  readinessChecklist: QualitativeReadinessItem[];
  step2Highlighted?: boolean;
  urgentShortfallCount?: number;
  masthead?: string;
  onConfirmDeploymentAndNext?: () => void;
  onCompressWorklinesToFit: () => void;
  onUpdateAllocation: (id: WorklineId, next: WorklineAllocation) => void;
  onUpdateWorklineFocusRegion: (id: WorklineId, region: RegionRoleTag | null) => void;
  onUpdateDiplomacyTarget: (factionId: ExternalFactionId | null) => void;
  onAddCadreToWorkline: (worklineId: WorklineId, cadreId: string) => void;
  onRemoveCadreFromWorkline: (worklineId: WorklineId, cadreId: string) => void;
  onResetAllocations: () => void;
  onAutoDistribute: () => void;
  onToggleBeginClimax: () => void;
  onUpdateClimaxOrders: (next: ClimaxOrder[]) => void;
  onUpdateEmergencyFunding: (next: EmergencyFundingOrder[]) => void;
}

type BoardTab = 'worklines' | 'stances_finance';

const PHASE1_WORKLINES: WorklineId[] = [
  'political_exposure',
  'underground_network',
  'hub_factory_cells',
  'peripheral_mutual_aid',
  'intel_audit_discipline',
  'economic_agitation',
  'legal_platform',
  'rural_outreach',
  'military_infiltration',
  'interparty_diplomacy',
];
const PHASE2_WORKLINES: WorklineId[] = ['specialist_oversight', 'city_supply_defense'];
const FIELD_LINE_SET = new Set<WorklineId>(fieldLines);
const SECRET_CORE_SET = new Set<WorklineId>(SECRET_CORE_LINES);



const FOCUS_LABELS: Record<ClimaxOrder['focus'], string> = {
  handover: '移交授权',
  continuity: '民生续接',
  confidence: '稳固信心',
};

const ALL_REGIONS: RegionRoleTag[] = [
  'capital_admin',
  'port_logistics',
  'heavy_energy',
  'rural_granary',
  'suburban_gig',
  'garrison_rail',
];

function adaptiveStep(avail: number, baseSmall: number, baseLarge: number): [number, number] {
  if (avail >= 40000) return [baseSmall * 250, baseLarge * 250];
  if (avail >= 15000) return [baseSmall * 100, baseLarge * 100];
  if (avail >= 5000) return [baseSmall * 25, baseLarge * 25];
  if (avail >= 2000) return [baseSmall * 10, baseLarge * 10];
  if (avail >= 400) return [baseSmall * 3, baseLarge * 4];
  return [baseSmall, baseLarge];
}

const fmtYuan = (n: number) => `${Math.round(n).toLocaleString('zh-CN')} 元`;

export const TaskBoardWindow: React.FC<TaskBoardWindowProps> = ({
  view,
  orders,
  requestedTab,
  requestedTabNonce = 0,
  deployableCentral,
  usedCentral,
  totalLocalStaff,
  usedLocalStaff,
  availableWorkforce,
  usedMembers,
  usedHelpers,
  eventLocked,
  worklineOverbooked,
  activeCampaigns,
  nextFundingHour,
  currentHour,
  donationAdvance,
  readinessChecklist,
  step2Highlighted,
  urgentShortfallCount = 0,
  masthead = '《火种快报》',
  onConfirmDeploymentAndNext,
  onCompressWorklinesToFit,
  onUpdateAllocation,
  onUpdateWorklineFocusRegion,
  onUpdateDiplomacyTarget,
  onAddCadreToWorkline,
  onRemoveCadreFromWorkline,
  onResetAllocations,
  onAutoDistribute,
  onToggleBeginClimax,
  onUpdateClimaxOrders,
  onUpdateEmergencyFunding,
}) => {
  const [tab, setTab] = useState<BoardTab>(requestedTab ?? 'worklines');
  const [showAllDormant, setShowAllDormant] = useState<boolean>(false);
  const [expandedIds, setExpandedIds] = useState<Set<WorklineId>>(() => new Set());
  const [showLineBreakdown, setShowLineBreakdown] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [confirmUnreadyClimax, setConfirmUnreadyClimax] = useState<boolean>(false);

  useEffect(() => {
    if (requestedTab && requestedTabNonce > 0) setTab(requestedTab);
  }, [requestedTab, requestedTabNonce]);

  useEffect(() => {
    setConfirmReset(false);
    setConfirmUnreadyClimax(false);
  }, [view.turn]);

  const visibleWorklines =
    view.phase === 2 ? PHASE2_WORKLINE_IDS : PHASE1_WORKLINES;

  const roster = view.cadreRoster ?? [];
  const rosterById = useMemo(() => new Map(roster.map((c) => [c.id, c])), [roster]);
  const retiringIds = new Set(
    (orders.cadreDirectives ?? [])
      .filter((d) => d.action === 'protect_hide' || d.action === 'expel_cadre')
      .map((d) => d.cadreId),
  );
  const deployableList = roster.filter((c) => c.status === 'active' && !retiringIds.has(c.id));

  // 直接采用引擎权威人力四分账（在册 -> 本期出勤 = 常设工作线 + 本期急件 + 空闲机动）
  const wf = view.workforceBreakdown;
  const freeCentral = wf ? wf.freeCentral : Math.max(0, deployableCentral - usedCentral);
  const freeLocal = wf
    ? wf.freeLocal
    : Math.max(0, totalLocalStaff - usedLocalStaff - Math.max(0, eventLocked.professionalStaff - freeCentral));
  const mobileMembers = wf
    ? wf.mobileMembers
    : view.mobileRemaining
      ? view.mobileRemaining.members
      : Math.max(0, availableWorkforce.members - eventLocked.members - usedMembers);
  const mobileHelpers = wf
    ? wf.mobileHelpers
    : view.mobileRemaining
      ? view.mobileRemaining.helpers
      : Math.max(0, availableWorkforce.helpers - eventLocked.helpers - usedHelpers);
  const periodAvailM = wf ? wf.availableMembers : availableWorkforce.members;
  const periodAvailH = wf ? wf.availableHelpers : availableWorkforce.helpers;
  const hasOverbooked =
    worklineOverbooked.members > 0 ||
    worklineOverbooked.helpers > 0 ||
    worklineOverbooked.professionalStaff > 0;

  const budget = view.budgetPreview;
  const [mSmall, mBig] = adaptiveStep(periodAvailM, 2, 10);
  const [hSmall, hBig] = adaptiveStep(periodAvailH, 5, 25);
  const lSmall = totalLocalStaff >= 250 ? 5 : 1;
  const lBig = totalLocalStaff >= 400 ? 50 : totalLocalStaff >= 120 ? 20 : totalLocalStaff >= 30 ? 5 : 0;

  const stances = Object.values(view.stancePreviews ?? {});
  const enabledStanceCount = stances.filter(item => item.active).length;
  const totalIncome = budget
    ? (budget.income.publicAppropriation ?? 0) + budget.income.dues + (budget.income.helperDonations ?? 0) + budget.income.legalBusiness + budget.income.sympathizers + (budget.income.eventGrants ?? 0) + budget.income.emergency
    : 0;
  const isDeficit = Boolean(budget && (budget.unpaidObligations > 0 || budget.plannedPayment < budget.payableTotal));

  const regionMap = useMemo(
    () => new Map((view.regions ?? []).map((r) => [r.id as RegionRoleTag, r])),
    [view.regions],
  );

  const getTeamForLine = (wl: WorklineId): string[] => {
    const arr = orders.cadreTeamAssignments?.[wl];
    if (Array.isArray(arr)) return arr.filter(Boolean);
    const single = orders.cadreAssignments?.[wl];
    return single ? [single] : [];
  };

  const findCadreCurrentWorkline = (cadreId: string): WorklineId | null => {
    for (const wl of visibleWorklines) {
      if (getTeamForLine(wl).includes(cadreId)) return wl;
    }
    return null;
  };

  const adjustLineField = (id: WorklineId, field: 'members' | 'helpers' | 'localStaff', delta: number) => {
    const cur = orders.allocations[id];
    const currentVal = cur[field] ?? 0;
    const remaining =
      field === 'members'
        ? mobileMembers
        : field === 'helpers'
          ? mobileHelpers
          : freeLocal;
    const clampedDelta =
      delta > 0 ? Math.min(delta, Math.max(0, remaining)) : Math.max(delta, -currentVal);
    if (clampedDelta === 0) return;
    soundManager.play('tick');
    onUpdateAllocation(id, {
      ...cur,
      [field]: Math.max(0, currentVal + clampedDelta),
    });
  };

  const quickActivateWorkline = (id: WorklineId) => {
    soundManager.play('switch');
    setExpandedIds((prev) => new Set(prev).add(id));
    const cur = orders.allocations[id];
    if (cur.members === 0 && cur.helpers === 0 && mobileMembers > 0) {
      const addM = Math.min(mobileMembers, Math.max(mSmall, Math.min(12, Math.floor(mobileMembers * 0.25))));
      const addH = Math.min(mobileHelpers, Math.max(hSmall, Math.min(30, Math.floor(mobileHelpers * 0.25))));
      onUpdateAllocation(id, { ...cur, members: addM, helpers: addH });
    }
  };

  const toggleEmergencyFunding = (kind: EmergencyFundingKind) => {
    const existing = orders.emergencyFunding ?? [];
    if (existing.some((x) => x.kind === kind)) {
      soundManager.play('click');
      onUpdateEmergencyFunding(existing.filter((x) => x.kind !== kind));
      return;
    }
    const authMax = budget?.fundingLimits?.[kind] ?? 0;
    if (authMax <= 0) return;
    const reqAmount = Math.max(1, Math.min(authMax, Math.floor(authMax * 0.6) || authMax));
    soundManager.play('alert');
    onUpdateEmergencyFunding([
      ...existing,
      { id: `${kind}:${currentHour}:${existing.length}`, kind, amount: reqAmount },
    ]);
  };

  const climaxMap = useMemo(() => {
    const m = new Map<DomainId, ClimaxOrder['focus']>();
    for (const co of orders.climaxOrders ?? []) m.set(co.domain, co.focus);
    return m;
  }, [orders.climaxOrders]);

  const setDomainFocus = (domain: DomainId, focus: ClimaxOrder['focus'] | null) => {
    const rest = (orders.climaxOrders ?? []).filter((o) => o.domain !== domain);
    soundManager.play('switch');
    onUpdateClimaxOrders(focus ? [...rest, { domain, focus }] : rest);
  };

  const legacyActiveCampaigns = activeCampaigns.filter((c) => c.status === 'active');

  const isLineActiveOrExpanded = (id: WorklineId) => {
    const alloc = orders.allocations[id];
    // 二阶段核心保供与专家监督两条救命线始终置顶展开，绝不折叠隐藏
    if (view.phase === 2 && PHASE2_WORKLINES.includes(id)) return true;
    return (
      showAllDormant ||
      expandedIds.has(id) ||
      getTeamForLine(id).length > 0 ||
      (alloc.localStaff ?? 0) > 0 ||
      alloc.members > 0 ||
      alloc.helpers > 0
    );
  };
  const activeLines = visibleWorklines.filter(isLineActiveOrExpanded);
  const dormantLines = visibleWorklines.filter((id) => !isLineActiveOrExpanded(id));

  const renderWorklineCard = (id: WorklineId) => {
    const meta = phaseWorklineMeta(id,view.phase);
    const alloc = orders.allocations[id];
    const teamIds = getTeamForLine(id);
    const localN = alloc.localStaff ?? 0;
    const isActive = teamIds.length > 0 || localN > 0 || alloc.members > 0 || alloc.helpers > 0;
    const unsupervisedWarn = isActive && teamIds.length === 0 && localN === 0;
    const isP2 = meta.phase === 2;
    const isSecretCore = view.phase===1&&SECRET_CORE_SET.has(id);
    const lineCost = budget?.expenses.worklines[id] ?? 0;
    const preview = view.worklinePreviews?.[id];
    const powerLevel = preview?.powerLevel ?? 0;
    const canFocusRegion = FIELD_LINE_SET.has(id);
    const focusRegion = orders.worklineFocusRegions?.[id] ?? null;

    const addableCadres = [...deployableList]
      .filter((c) => !teamIds.includes(c.id))
      .sort((a, b) => {
        const aPrimary = Number(a.specialty === id);
        const bPrimary = Number(b.specialty === id);
        if (bPrimary !== aPrimary) return bPrimary - aPrimary;
        const aSec = Number(a.secondarySpecialty === id);
        const bSec = Number(b.secondarySpecialty === id);
        if (bSec !== aSec) return bSec - aSec;
        const aFree = Number(!findCadreCurrentWorkline(a.id));
        const bFree = Number(!findCadreCurrentWorkline(b.id));
        return bFree - aFree;
      });

    return (
      <div
        key={id}
        className={`workline-card ${
          teamIds.length > 0 || localN > 0 ? 'supervised' : unsupervisedWarn ? 'unsupervised-active' : ''
        }`}
      >
        <div className="workline-head" style={{ gap: 6, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            {isP2 && (
              <span style={{ fontSize: 10, padding: '1px 5px', background: '#5c1d22', color: '#fecaca', fontFamily: 'var(--font-mono)' }}>
                巩固期
              </span>
            )}
            {isSecretCore && (
              <span
                className="os-badge"
                title="核心秘密职能线：由职业革命家集中掌握才能隔绝外围暴露风险"
                style={{ fontSize: 10, padding: '1px 5px', background: '#1e293b', border: '1px solid #475569', color: '#93c5fd', fontFamily: 'var(--font-mono)' }}
              >
                秘密核心
              </span>
            )}
            <span className="workline-name" title={meta.shortDesc}>{meta.name}</span>
            {lineCost > 0 && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: '#fbbf24' }}>
                -{fmtYuan(lineCost)}
              </span>
            )}
            {(alloc.members > 0 || alloc.helpers > 0 || localN > 0) && (
              <button
                type="button"
                className="retro-btn small"
                style={{ padding: '0 5px', fontSize: 10, height: 18 }}
                title="一键撤回该线党员、帮手与地方骨干至机动池"
                onClick={() => {
                  soundManager.play('click');
                  onUpdateAllocation(id, { ...alloc, members: 0, helpers: 0, localStaff: 0 });
                }}
              >
                撤人
              </button>
            )}
          </div>

          <select
            aria-label={`${meta.name} 增派职业革命家`}
            className="cadre-inline-select"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              soundManager.play('switch');
              onAddCadreToWorkline(id, e.target.value);
            }}
          >
            <option value="">
              + 派驻职业革命家 ({teamIds.length}人在岗)
            </option>
            {addableCadres.map((c) => {
              const currentWl = findCadreCurrentWorkline(c.id);
              const matchTag = c.specialty === id ? '★对口 ' : c.secondarySpecialty === id ? '·兼通 ' : '';
              const moveTag = currentWl ? ` [调自:${phaseWorklineMeta(currentWl,view.phase).name.slice(0, 4)}]` : ' [待命]';
              return (
                <option key={c.id} value={c.id}>
                  {matchTag}{c.codename}·{c.title} ({c.competenceTier}){moveTag}
                </option>
              );
            })}
          </select>
        </div>

        {/* 单线多名职业革命家核心小组标签（点击 × 撤回待命） */}
        {teamIds.length > 0 && (
          <div className="cadre-team-row">
            {teamIds.map((cid) => {
              const c = rosterById.get(cid);
              if (!c) return null;
              const isPrimary = c.specialty === id;
              const isSecondary = c.secondarySpecialty === id;
              return (
                <span
                  key={cid}
                  className={`cadre-chip ${isPrimary ? 'matched' : isSecondary ? 'secondary' : ''}`}
                  title={`${c.leanLabel} · ${c.loyaltyTier} · 主专长：${c.specialtyLabel}${c.secondarySpecialtyLabel ? ` / 兼通：${c.secondarySpecialtyLabel}` : ''} ${view.phase===1?`· 暴露：${c.heatTier}`:''}`}
                >
                  <span>
                    {isPrimary ? '★ ' : isSecondary ? '· ' : ''}
                    {c.codename}({c.title})
                  </span>
                  {isPrimary && <span className="cadre-match-tag">对口</span>}
                  <button
                    type="button"
                    className="cadre-chip-remove"
                    aria-label={`撤出 ${c.codename}`}
                    onClick={() => {
                      soundManager.play('click');
                      onRemoveCadreFromWorkline(id, cid);
                    }}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* 实时效能与瓶颈反馈 */}
        {preview && (
          <>
            <div className="power-bar-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: '#94a3b8' }}>预计效能</span>
                <span className="power-pips" aria-label={preview.powerLabel}>
                  {[1, 2, 3, 4].map((lv) => (
                    <span
                      key={lv}
                      className={`power-pip ${powerLevel >= lv ? `on lvl-${powerLevel}` : ''}`}
                    />
                  ))}
                </span>
                <strong
                  style={{
                    color:
                      powerLevel === 4
                        ? '#d8b4fe'
                        : powerLevel === 3
                          ? '#4ade80'
                          : powerLevel === 2
                            ? '#60a5fa'
                            : powerLevel === 1
                              ? '#fbbf24'
                              : '#64748b',
                  }}
                >
                  {preview.powerLabel}
                </strong>
              </div>
              {preview.focusRegionLabel && (
                <span style={{ color: '#fde68a', fontSize: 10.5 }}>
                  📍 强攻：{preview.focusRegionLabel}
                </span>
              )}
            </div>
            <div className="workline-feedback-note">
              <strong style={{color:'#93c5fd'}}>{preview.profileLabel}</strong>
              <div>{preview.staffingGuide}</div>
              {preview.helperWarning&&<div role="status" style={{color:'#fdba74'}}>{preview.helperWarning}</div>}
              {id==='legal_platform'&&budget&&lineCost>0&&<strong style={{color:budget.income.legalBusiness>=lineCost?'#86efac':'#fdba74'}}>
                {budget.income.legalBusiness>=lineCost?'当前净创收':'高压承压净支出'} {fmtYuan(Math.abs(budget.income.legalBusiness-lineCost))} · 未摊共用设施
              </strong>}
              <div>当班执行　{preview.localEfficiency}</div>
              <div>覆盖预估　{preview.regionalBreadth}</div>
              <div>历期积累　{preview.sustainedDepth}</div>
            </div>
            <div className="workline-feedback-note">{preview.effectSummary}</div>
            {preview.synergy && <div className="workline-feedback-note" style={{color:'#86efac'}}>{preview.synergy}</div>}
            {preview.crowdingWarning && (
              <div className="workline-bottleneck" style={{ borderLeftColor: '#ef4444', color: '#fecaca' }}>
                ⚠ {preview.crowdingWarning}
              </div>
            )}
            {preview.bottleneckWarning && (
              <div className="workline-bottleneck">⚠ {preview.bottleneckWarning}</div>
            )}
          </>
        )}

        <div className="alloc-row">
          <div className="alloc-stepper">
            <span style={{ color: '#93c5fd' }}>
              党员 {alloc.members}
              {preview?.deployedMembers !== undefined && preview.deployedMembers < alloc.members && (
                <span style={{ color: '#fbbf24', fontSize: 10 }} title="本期急件临时借调部分人手，下期任务结束后自动恢复原配额">
                  {' '}(实派{preview.deployedMembers})
                </span>
              )}
            </span>
            <div className="alloc-stepper-btns">
              <button type="button" className="step-btn" disabled={alloc.members <= 0} title={`-${mBig}`} onClick={() => adjustLineField(id, 'members', -mBig)}>«</button>
              <button type="button" className="step-btn" disabled={alloc.members <= 0} title={`-${mSmall}`} onClick={() => adjustLineField(id, 'members', -mSmall)}>-</button>
              <button type="button" className="step-btn" disabled={mobileMembers <= 0} title={`+${mSmall}`} onClick={() => adjustLineField(id, 'members', mSmall)}>+</button>
              <button type="button" className="step-btn" disabled={mobileMembers <= 0} title={`+${mBig}`} onClick={() => adjustLineField(id, 'members', mBig)}>»</button>
            </div>
          </div>

          <div className="alloc-stepper">
            <span style={{ color: '#cbd5e1' }}>
              帮手 {alloc.helpers}
              {preview?.deployedHelpers !== undefined && preview.deployedHelpers < alloc.helpers && (
                <span style={{ color: '#fbbf24', fontSize: 10 }} title="本期急件临时借调部分帮手，下期自动恢复">
                  {' '}(实派{preview.deployedHelpers})
                </span>
              )}
            </span>
            <div className="alloc-stepper-btns">
              <button type="button" className="step-btn" disabled={alloc.helpers <= 0} title={`-${hBig}`} onClick={() => adjustLineField(id, 'helpers', -hBig)}>«</button>
              <button type="button" className="step-btn" disabled={alloc.helpers <= 0} title={`-${hSmall}`} onClick={() => adjustLineField(id, 'helpers', -hSmall)}>-</button>
              <button type="button" className="step-btn" disabled={mobileHelpers <= 0} title={`+${hSmall}`} onClick={() => adjustLineField(id, 'helpers', hSmall)}>+</button>
              <button type="button" className="step-btn" disabled={mobileHelpers <= 0} title={`+${hBig}`} onClick={() => adjustLineField(id, 'helpers', hBig)}>»</button>
            </div>
          </div>

          <div className="alloc-stepper">
            <span style={{ color: '#4ade80' }}>
              地方骨干 {localN}
              {preview?.deployedLocalStaff !== undefined && preview.deployedLocalStaff < localN && (
                <span style={{ color: '#fbbf24', fontSize: 10 }} title="本期急件临时借调地方专职，下期自动恢复">
                  {' '}(实派{preview.deployedLocalStaff})
                </span>
              )}
            </span>
            <div className="alloc-stepper-btns">
              {lBig > 0 && <button type="button" className="step-btn" disabled={localN <= 0} title={`-${lBig}`} onClick={() => adjustLineField(id, 'localStaff', -lBig)}>«</button>}
              <button type="button" className="step-btn" disabled={localN <= 0} title={`-${lSmall}`} onClick={() => adjustLineField(id, 'localStaff', -lSmall)}>-</button>
              <button type="button" className="step-btn" disabled={freeLocal <= 0} title={`+${lSmall}`} onClick={() => adjustLineField(id, 'localStaff', lSmall)}>+</button>
              {lBig > 0 && <button type="button" className="step-btn" disabled={freeLocal <= 0} title={`+${lBig}`} onClick={() => adjustLineField(id, 'localStaff', lBig)}>»</button>}
            </div>
          </div>
        </div>

        {/* 一线工作线内嵌地方驻点重心 */}
        {canFocusRegion && (
          <div className="workline-region-row">
            <span style={{ color: '#94a3b8' }}>地方驻点重心：</span>
            <select
              aria-label={`${meta.name} 驻点重心`}
              className={`cadre-inline-select ${focusRegion ? 'assigned' : ''}`}
              style={{ maxWidth: 250 }}
              value={focusRegion ?? ''}
              onChange={(e) => {
                soundManager.play('switch');
                onUpdateWorklineFocusRegion(id, (e.target.value || null) as RegionRoleTag | null);
              }}
            >
              <option value="">全国均衡铺开（各区常规推进）</option>
              {ALL_REGIONS.map((role) => {
                const reg = regionMap.get(role);
                return (
                  <option key={role} value={role}>
                    {reg ? `${reg.name} [${reg.statusLabel} · ${reg.orgTier}]` : REGION_ROLE_LABELS[role]}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* 外部派别统战线内嵌主攻瓦解目标党（双边态度由急件抉择演化，此项仅决定集中盯防揭露对象） */}
        {view.phase===1&&id === 'interparty_diplomacy' && (
          <div className="workline-region-row">
            <span style={{ color: '#94a3b8' }}>主攻瓦解目标党：</span>
            <select
              aria-label="主攻瓦解目标党"
              className={`cadre-inline-select ${orders.diplomacyTargetFaction ? 'assigned' : ''}`}
              style={{ maxWidth: 250 }}
              value={orders.diplomacyTargetFaction ?? ''}
              onChange={(e) => {
                soundManager.play('switch');
                onUpdateDiplomacyTarget((e.target.value || null) as ExternalFactionId | null);
              }}
            >
              <option value="">全议场均衡侦察与接纳离队基层</option>
              {factionIds.map((fid) => (
                <option key={fid} value={fid}>
                  主攻：{FACTION_META[fid].name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="win-pane-shell">
      <div className="win-pinned-header">
        <div
          className="summary-pill-row"
          title={`在册全党：正式党员 ${wf?.rosterMembers ?? view.resources.members} 人、外围帮手 ${wf?.rosterHelpers ?? view.resources.helpers} 人、脱产骨干 ${wf ? wf.rosterCentral + wf.rosterLocal : deployableCentral + totalLocalStaff} 人。急件人手仅占本周期、下期自动归队；常设工作线按旧排班续派。`}
        >
          <span className="summary-stat">
            <span className="k">骨干余</span>
            <Reading value={freeCentral + freeLocal} style={{ color: '#4ade80' }}>中{freeCentral}·地{freeLocal}</Reading>
          </span>
          <span className="summary-stat" title={`在册党员 ${(wf?.rosterMembers ?? view.resources.members).toLocaleString('zh-CN')} 人 → 本期中央可排轮班出勤 ${periodAvailM} ＝ 常设线 ${wf?.standingDeployedMembers ?? usedMembers} ＋ 本期急件 ${eventLocked.members} ＋ 空闲 ${mobileMembers}（其余党员由各地工厂与农村基层支部就地留守运转）`}>
            <span className="k">{view.phase === 2 ? '党员(在册/轮班)' : '党员'}</span>
            <Reading value={periodAvailM} reserve={mobileMembers} style={{ color: worklineOverbooked.members > 0 ? '#fbbf24' : '#60a5fa' }}>
              {view.phase === 2 ? `册${(wf?.rosterMembers ?? view.resources.members).toLocaleString('zh-CN')}·班` : '出勤'}{periodAvailM}（线{wf?.standingDeployedMembers ?? usedMembers}·急{eventLocked.members}·余{mobileMembers}）
            </Reading>
          </span>
          <span className="summary-stat" title={`在册 ${wf?.rosterHelpers ?? view.resources.helpers} → 本期可出勤 ${periodAvailH} ＝ 常设线 ${wf?.standingDeployedHelpers ?? usedHelpers} ＋ 本期急件 ${eventLocked.helpers} ＋ 空闲 ${mobileHelpers}`}>
            <span className="k">帮手</span>
            <Reading value={periodAvailH} reserve={mobileHelpers} style={{ color: worklineOverbooked.helpers > 0 ? '#fbbf24' : '#cbd5e1' }}>
              {view.phase===2?'册'+(wf?.rosterHelpers??view.resources.helpers).toLocaleString('zh-CN')+'·班':'出勤'}{periodAvailH}（线{wf?.standingDeployedHelpers ?? usedHelpers}·急{eventLocked.helpers}·余{mobileHelpers}）
            </Reading>
          </span>
        </div>

        {((orders.reserveMembers??0)>0||(orders.reserveHelpers??0)>0)&&<small>留备已含在机动余量中，急件优先。党员 {Math.min(mobileMembers,orders.reserveMembers??0)} 人 · 帮手 {Math.min(mobileHelpers,orders.reserveHelpers??0)} 人</small>}
        {budget && (() => {
          const spendable = budget.spendableCash ?? Math.max(0, budget.openingCash - budget.restrictedCash);
          const projSpendable = budget.projectedSpendableCash ?? Math.max(0, budget.projectedClosingCash - budget.restrictedCash);
          const upfrontIn = budget.meta?.upfrontIncome ?? (totalIncome - budget.income.legalBusiness);
          const deferredIn = budget.meta?.deferredIncome ?? budget.income.legalBusiness;
          const periodTag = budget.meta ? (budget.meta.periodDays > 0 ? `${budget.meta.periodDays}日` : '6小时') : '本期';
          return (
            <div
              className={`summary-pill-row ${isDeficit ? 'deficit' : ''}`}
              title={`账期 ${periodTag}｜期初可用 ${fmtYuan(spendable)} + 当期即收 ${fmtYuan(upfrontIn)} - 本期实付 ${fmtYuan(budget.plannedPayment)}${deferredIn > 0 ? ` + 期末书社回款 ${fmtYuan(deferredIn)}` : ''} = 预计结余 ${fmtYuan(projSpendable)}（若含应付缺口 ${fmtYuan(Math.max(0, budget.payableTotal - budget.plannedPayment))} 则转欠款或折损）`}
            >
              <span className="summary-stat">
                <span className="k">可用现款</span>
                <Reading value={spendable}>{fmtYuan(spendable)}</Reading>
              </span>
              {budget.restrictedCash > 0 && (
                <span className="summary-stat" title="遭银行锁卡冻结，靠「情报核实」与「地下网」逐期解冻">
                  <span className="k">冻结</span>
                  <Reading value={budget.restrictedCash} inverse style={{ color: '#f87171' }}>{fmtYuan(budget.restrictedCash)}</Reading>
                </span>
              )}
              <span className="summary-stat">
                <span className="k">{periodTag}进项</span>
                <Reading value={totalIncome} style={{ color: '#4ade80' }}>+{fmtYuan(totalIncome)}</Reading>
              </span>
              <span className="summary-stat">
                <span className="k">{periodTag}应付</span>
                <Reading value={budget.payableTotal} inverse style={{ color: '#fbbf24' }}>
                  -{fmtYuan(budget.payableTotal)}
                  {budget.expenses.emergencyResponses > 0 ? ` (含急件 ${fmtYuan(budget.expenses.emergencyResponses)})` : ''}
                </Reading>
              </span>
              <span className="summary-stat">
                <span className="k">预计结余</span>
                <Reading value={projSpendable} style={{ color: isDeficit ? '#f87171' : '#86efac' }}>
                  {fmtYuan(projSpendable)}
                  {budget.unpaidObligations > 0 ? ` (欠款 ${fmtYuan(budget.unpaidObligations)})` : ''}
                </Reading>
              </span>
            </div>
          );
        })()}

        {/* 急件优先锁定导致原有工作线临时借调时的温和提示：引擎自动临时借调、下期自动复原，不再逼迫永久缩线 */}
        {hasOverbooked && (
          <div className="overbooked-banner">
            <span>
              ⚡ 本期急件临时向常设线借调（
              {[
                worklineOverbooked.members > 0 ? `党员 ${worklineOverbooked.members}` : '',
                worklineOverbooked.helpers > 0 ? `帮手 ${worklineOverbooked.helpers}` : '',
                worklineOverbooked.professionalStaff > 0 ? `地方骨干 ${worklineOverbooked.professionalStaff}` : '',
              ]
                .filter(Boolean)
                .join('、')}
              ），下期急件归队后常设线自动复原。
            </span>
            <button
              type="button"
              className="retro-btn small amber"
              title="将当前借调后的较低配额永久写回常设工作线（若不点击，下期会自动恢复原配额）"
              onClick={() => {
                soundManager.play('switch');
                onCompressWorklinesToFit();
              }}
            >
              永久按比例缩线
            </button>
          </div>
        )}

        {budget && ((budget.previewErrors && budget.previewErrors.length > 0) || budget.warnings.length > 0) && (
          <div
            style={{
              fontSize: 10.5,
              color: '#fecaca',
              background: 'rgba(127, 29, 29, 0.35)',
              border: '1px solid #991b1b',
              padding: '2px 6px',
              marginBottom: 5,
            }}
          >
            ⚠ {[...(budget.previewErrors ?? []), ...budget.warnings].join(' ')}
          </div>
        )}

        {urgentShortfallCount > 0 && (
          <div
            style={{
              fontSize: 10.5,
              color: '#fde68a',
              background: 'rgba(120, 53, 15, 0.35)',
              border: '1px solid #b45309',
              padding: '2px 6px',
              marginBottom: 5,
            }}
          >
            ⚠ 右侧有 {urgentShortfallCount} 项已选急件超出全党可用总兵力或金库余款，建议改选克制方案或启用应急筹款。
          </div>
        )}

        <div
          className="tab-bar"
          style={{
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 0,
            paddingBottom: 0,
            borderBottom: 'none',
            gap: 4,
          }}
        >
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`tab-btn ${tab === 'worklines' ? 'active' : ''}`}
              onClick={() => { soundManager.play('tick'); setTab('worklines'); }}
            >
              {view.stage === 'act3b' ? '★ 起义之夜' : `工作线部署 (${activeLines.length})`}
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'stances_finance' ? 'active' : ''}`}
              onClick={() => { soundManager.play('tick'); setTab('stances_finance'); }}
            >
              形势姿态与财务
            </button>
          </div>

          {tab === 'worklines' && (
            <div style={{ display: 'flex', gap: 3 }}>
              <button type="button" className="retro-btn small" onClick={() => { soundManager.play('click'); setConfirmReset(false); onAutoDistribute(); }}>
                推荐布线
              </button>
              <button
                type="button"
                className={`retro-btn small ${confirmReset ? 'danger' : ''}`}
                title="一键撤回全部常设工作线的骨干、党员与帮手至机动池（需二次确认防误触）"
                onClick={() => {
                  if (!confirmReset) {
                    soundManager.play('alert');
                    setConfirmReset(true);
                    return;
                  }
                  soundManager.play('click');
                  setConfirmReset(false);
                  onResetAllocations();
                }}
              >
                {confirmReset ? '确认收回全部？' : '收回全部'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 下方独立滚动工作区 */}
      <div className="win-scroll-area">
        {view.stage === 'act3b' && view.climaxView && (
          <div className="climax-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5, flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 13, color: '#fecaca' }}>
                🔥 起义之夜 · 第 {view.climaxView.round} / 5 轮（每 6 小时）
              </strong>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, padding: '1px 6px', background: '#450a0a', border: '1px solid #f87171', color: '#fef2f2' }}>
                势头：{view.climaxView.momentumLabel}
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#fca5a5', marginBottom: 7, lineHeight: 1.45 }}>
              已选 <strong>{(orders.climaxOrders ?? []).length}</strong> 项主攻（建议选 1–2 项保满额效率，连守 3–5 轮稳住四项职能即完成移交）。
              <span style={{ color: '#fde68a' }}> 本阶段按六小时完成值班与应急事项，结算保留实际时间。</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {view.climaxView.domains.map((dom) => {
                const activeFocus = climaxMap.get(dom.id) ?? null;
                return (
                  <div
                    key={dom.id}
                    className="inset-panel"
                    style={{
                      background: activeFocus ? '#261419' : '#120d0f',
                      borderColor: activeFocus ? '#f87171' : '#4a252a',
                      padding: '6px 7px',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 12, color: '#fef2f2' }}>{dom.name}</div>
                    <div style={{ fontSize: 10.5, color: '#cbd5e1', margin: '2px 0 3px' }}>{dom.report}</div>
                    {dom.handoverTier && (
                      <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 4, fontFamily: 'var(--font-mono)' }}>
                        授权:<span style={{ color: dom.handoverTier === '告急' ? '#f87171' : dom.handoverTier === '吃紧' ? '#fbbf24' : '#4ade80' }}>{dom.handoverTier}</span>
                        {' · '}续接:<span style={{ color: dom.continuityTier === '告急' ? '#f87171' : dom.continuityTier === '吃紧' ? '#fbbf24' : '#4ade80' }}>{dom.continuityTier}</span>
                        {' · '}信心:<span style={{ color: dom.confidenceTier === '告急' ? '#f87171' : dom.confidenceTier === '吃紧' ? '#fbbf24' : '#4ade80' }}>{dom.confidenceTier}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                      {(['handover', 'continuity', 'confidence'] as ClimaxOrder['focus'][]).map((f) => {
                        const isRecommended = dom.weakestFocus === f;
                        return (
                          <button
                            key={f}
                            type="button"
                            className={`retro-btn small ${activeFocus === f ? 'danger' : isRecommended ? 'amber' : ''}`}
                            onClick={() => setDomainFocus(dom.id, activeFocus === f ? null : f)}
                          >
                            {isRecommended ? '★' : ''}{FOCUS_LABELS[f]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'worklines' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 11, color: '#94a3b8', flexWrap: 'wrap' }}>
              <span>{view.phase===2?'各服务线按工作需求排班、独立监督；合并或退役的旧线不会重复占用人手。':'每条线可派驻多名对口职业革命家组成核心小组；排班每期自动沿用。'}</span>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                {onConfirmDeploymentAndNext && (
                  <button
                    type="button"
                    className={`retro-btn small ${step2Highlighted ? 'primary' : 'amber'}`}
                    onClick={() => {
                      soundManager.play('confirm');
                      onConfirmDeploymentAndNext();
                    }}
                  >
                    ✓ 核定并审{masthead.replace(/[《》]/g, '')} ▶
                  </button>
                )}
                {dormantLines.length > 0 && (
                  <button
                    type="button"
                    className="retro-btn small"
                    onClick={() => {
                      soundManager.play('click');
                      setShowAllDormant((v) => !v);
                    }}
                  >
                    {showAllDormant ? '收起空闲线' : `展开空闲 (${dormantLines.length})`}
                  </button>
                )}
              </div>
            </div>

            {activeLines.map(renderWorklineCard)}

            {!showAllDormant && dormantLines.length > 0 && (
              <div style={{ marginTop: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 11, color: '#748596', marginBottom: 4 }}>
                  其他未启用工作线（点击「+ 派人」立刻展开配置）
                </div>
                {dormantLines.map((id) => (
                  <div key={id} className="workline-dormant-row">
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ color: '#cbd5e1' }}>{phaseWorklineMeta(id,view.phase).name}</strong>
                      <span style={{ color: '#748596', marginLeft: 6, fontSize: 10.5 }}>
                        {phaseWorklineMeta(id,view.phase).shortDesc.slice(0, 26)}…
                      </span>
                    </div>
                    <button
                      type="button"
                      className="retro-btn small"
                      onClick={() => quickActivateWorkline(id)}
                    >
                      + 派人
                    </button>
                  </div>
                ))}
              </div>
            )}

            {legacyActiveCampaigns.length > 0 && (
              <div className="inset-panel" style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 11.5, color: '#fde68a', marginBottom: 5 }}>
                  历史遗留地方项目（推进中 {legacyActiveCampaigns.length} 项）
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {legacyActiveCampaigns.map((c) => {
                    const remainDays = Math.max(0, Math.ceil((c.startedAtHour + c.plannedDurationHours - currentHour) / DAY));
                    return (
                      <div key={c.id} style={{ background: '#0e141a', border: '1px solid #2a3745', padding: '5px 7px', fontSize: 11 }}>
                        <strong style={{ color: '#e2e8f0' }}>
                          {REGION_ROLE_LABELS[c.regionId]} · {c.serviceId ? LIFELINE_META[c.serviceId].name : '全域'}
                        </strong>
                        <span style={{ color: '#fbbf24', marginLeft: 8 }}>
                          按日历工期推进中（尚余约 {remainDays} 日）
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'stances_finance' && (
          <div>
            <div className="inset-panel" style={{ marginBottom: 9 }}>
              <section className="stance-board">
                <header>
                  <strong>{view.phase===2?'自动形成执政方略（实付工作摘要）':'当前自动形成斗争姿态'} · {enabledStanceCount} 项</strong>
                  <button type="button" className="retro-btn small" onClick={() => setTab('worklines')}>
                    {view.stage === 'act3b' ? '返回起义之夜' : '调整工作线部署'} ↗
                  </button>
                </header>
                {stances.map(item => (
                  <article key={item.id} data-active={item.active}>
                    <header>
                      <strong>{phaseStanceMeta(item.id,view.phase).name}</strong>
                      <span>{item.active ? '已展开 · ' + item.intensity + ' 档' : '尚未展开'}</span>
                    </header>
                    <p>{item.triggerBasis}</p>
                    <p className="stance-next">{item.nextCondition}</p>
                    {item.dependencyWarning && <p style={{ color: '#fbbf24', fontSize: 11, margin: '2px 0' }}>⚠ {item.dependencyWarning}</p>}
                    <div className="stance-notes">
                      <span>{item.active ? '实效' : '展开后'}　{item.effectNote}</span>
                      <span>代价　{item.riskNote}</span>
                    </div>
                  </article>
                ))}
              </section>

              {view.phase === 1 && view.stage !== 'act3b' && (() => {
                const missingChecks = readinessChecklist.filter((i) => !i.ok);
                const allReady = readinessChecklist.length > 0 && missingChecks.length === 0;
                const isArmed = orders.transitionRequest === 'begin_climax';
                return (
                  <div style={{ marginTop: 8, paddingTop: 7, borderTop: '1px solid #24303d' }}>
                    <div style={{ fontSize: 11, color: '#fde68a', fontWeight: 700, marginBottom: 4 }}>
                      全国起义决断条件自检（情报定性评估，齐备 {readinessChecklist.length - missingChecks.length}/{readinessChecklist.length}）：
                    </div>
                    <div className="uprising-check-grid">
                      {readinessChecklist.map((item) => (
                        <div key={item.key} className={`uprising-check-item ${item.ok ? 'ok' : ''}`} title={item.hint}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <span style={{ color: '#cbd5e1' }}>{item.label}</span>
                            {!item.ok && item.hint && (
                              <span style={{ fontSize: 9.5, color: '#94a3b8' }}>{item.hint}</span>
                            )}
                          </div>
                          <span style={{ fontWeight: 700, color: item.ok ? '#4ade80' : '#fbbf24', whiteSpace: 'nowrap' }}>
                            {item.ok ? '✓ 已具备' : '· 待补强'}
                          </span>
                        </div>
                      ))}
                    </div>
                    {confirmUnreadyClimax && !isArmed && !allReady && (
                      <div style={{ fontSize: 11, color: '#fecaca', background: 'rgba(153, 27, 27, 0.4)', border: '1px solid #ef4444', padding: '5px 7px', marginBottom: 5 }}>
                        ⚠ 尚有 {missingChecks.length} 项核心条件未具备（{missingChecks.slice(0, 3).map((x) => x.label).join('、')}），仓促推进极易导致全线溃败！确认仍要强行下达起义令？
                      </div>
                    )}
                    <button
                      type="button"
                      className={`retro-btn ${isArmed || confirmUnreadyClimax ? 'danger' : allReady ? 'primary' : ''}`}
                      style={{ width: '100%', padding: '6px 10px' }}
                      onClick={() => {
                        if (isArmed) {
                          soundManager.play('click');
                          setConfirmUnreadyClimax(false);
                          onToggleBeginClimax();
                          return;
                        }
                        if (!allReady && !confirmUnreadyClimax) {
                          soundManager.play('alert');
                          setConfirmUnreadyClimax(true);
                          return;
                        }
                        soundManager.play('alert');
                        setConfirmUnreadyClimax(false);
                        onToggleBeginClimax();
                      }}
                    >
                      {isArmed
                        ? '⚠ 已挂起起义令（点击撤销）'
                        : confirmUnreadyClimax
                          ? '确认强行挂起起义决断令（高危盲动！）'
                          : allReady
                            ? '★ 条件已齐备！发起全国起义决断'
                            : '★ 发起全国起义决断（当前未齐备，仓促发动将致败亡）'}
                    </button>
                  </div>
                );
              })()}
            </div>

            <div className="inset-panel">
              <div style={{ fontWeight: 700, fontSize: 12, color: '#86efac', marginBottom: 6 }}>
                二、本期收支账簿明细
              </div>
              {budget && (() => {
                const exp = budget.expenses;
                const meta = budget.meta;
                const quarterlyPreview = view.phase===2 && view.timeStepLabel==='按季推进';
                const periodLabel = quarterlyPreview ? '首月30日预估' : meta ? (meta.periodDays > 0 ? `${meta.periodDays}日` : '6小时') : '本期';
                const activeWorklineEntries = (Object.entries(exp.worklines) as Array<[WorklineId, number]>)
                  .filter(([, v]) => v > 0)
                  .sort((a, b) => b[1] - a[1]);
                const worklineSum = activeWorklineEntries.reduce((acc, [, v]) => acc + v, 0);
                const incomeRows: Array<{ label: string; value: number; color: string; note?: string }> = [
                  ...(view.phase === 2 || (budget.income.publicAppropriation ?? 0) > 0
                    ? [{ label: '公有财政保供拨款', value: budget.income.publicAppropriation ?? 0, color: '#38bdf8', note: '按在岗脱产专职定额拨付' }]
                    : []),
                  { label: '党员党费', value: budget.income.dues, color: '#4ade80' },
                  { label: '群众捐款与报费', value: budget.income.helperDonations ?? 0, color: '#86efac' },
                  {
                    label: '事件与信托常驻进项',
                    value: budget.income.eventGrants ?? 0,
                    color: '#34d399',
                    note: meta?.activeGrantLabels.length ? meta.activeGrantLabels.join('、') : undefined,
                  },
                  { label: '公开书社与刊物回款', value: budget.income.legalBusiness, color: '#60a5fa', note: budget.income.legalBusiness > 0 ? '期末到账' : undefined },
                  { label: '各界同情者捐助', value: budget.income.sympathizers, color: '#fbbf24' },
                  { label: '专项应急筹款', value: budget.income.emergency, color: '#f87171' },
                ];
                const staffNote = meta
                  ? `${meta.staffCount}人(中${meta.centralCount}+地${meta.localCount}) × ${periodLabel} · 约 ${fmtYuan(meta.monthlyStipendPerStaff)}/人/月 · ${meta.priceTierLabel}`
                  : undefined;
                const trainNote = meta && (meta.profTrainees > 0 || meta.branchTrainees > 0)
                  ? `脱产班 ${meta.profTrainees}人 · 支部班 ${meta.branchTrainees}人`
                  : undefined;
                const reliefNote = meta && meta.obligatoryReliefHeads > 0
                  ? `含罢工强制救济 ${meta.obligatoryReliefHeads} 户`
                  : undefined;
                const expenseRows: Array<{ label: string; value: number; note?: string }> = [
                  { label: '脱产人员生活费', value: exp.professionalStaff, note: staffNote },
                  { label: view.phase===2?'未在岗人员及家属保障':'被捕与潜伏家属补助', value: exp.supportedStaff ?? 0 },
                  { label: '一线出勤食宿与路费', value: exp.fieldAllowance ?? 0 },
                  {
                    label: '各线器材、印务与物料',
                    value: exp.worklineMaterials ?? 0,
                    note: view.phase === 2 ? '含留用专家酬金与保供抢修备件' : undefined,
                  },
                  { label: view.phase===2?'公共服务设施与通联维护':'秘密据点与通联维护', value: exp.infrastructure },
                  { label: '骨干与支部轮训费', value: exp.training, note: trainNote },
                  { label: view.phase===2?'生活保障与困难家庭救济':'罢工与困难家庭救济', value: exp.relief, note: reliefNote },
                  { label: '急件专项处置费', value: exp.emergencyResponses },
                  ...(exp.campaigns > 0 ? [{ label: '地方专项项目支出', value: exp.campaigns }] : []),
                  { label: '到期凭单与欠账兑付', value: exp.debtService },
                ];
                const lastB = view.lastBudgetSummary;
                const t=meta?.treasury,r=meta?.registerAccounting;
                return (
                  <>
                    <div className="ledger-section" style={{ marginBottom: 9 }}>
                      {r&&<div className="ledger-row"><span>轮班登记 · 党员 / 帮手</span><strong>{r.serviceMembers} / {r.serviceHelpers}</strong></div>}
                      {r&&<div className="ledger-row"><span>核实缴费 · 党员 / 帮手</span><strong>{r.contributionMembers} / {r.contributionHelpers}</strong></div>}
                      {t&&<details>
                        <summary>
                          国家保供建设财政 · {periodLabel} · 经常差额 {fmtYuan(t.income-t.expenses)}
                          {meta?.publicTreasuryStatus === 'unverified' ? '（公有拨款待核）' : ''}
                        </summary>
                        {Object.entries({期初国库:t.opening,公企上缴:t.receipts.dividend,粮税售款:t.receipts.grainSales,工商税:t.receipts.businessTax,外贸结余:t.receipts.trade,
                          财政收入:t.income,命脉运维:t.spending.maintenance,建设投资:t.spending.construction,国防:t.spending.defense,社保:t.spending.welfare,
                          专家薪资:t.spending.experts,亏损补贴:t.spending.subsidy,利息:t.spending.interest,错付:t.spending.errors,拨付党务:t.spending.party,财政支出:t.expenses,
                          经常差额:t.income-t.expenses,存款净动用:t.opening-t.cash,发债融资:t.bonds,偿还本金:t.principal,未偿公债:t.debt,期末国库:t.cash}).map(([k,n])=><div className="ledger-row" key={k}><span>{k}</span><strong>{fmtYuan(n)}</strong></div>)}
                        <small>拨付党务与下方保供拨款相抵。经常差额、动用上期存款与发债融资分列，发债和还本不计入收支。</small>
                      </details>}
                      <div className="ledger-row"><span>党务账面现金</span><strong>{fmtYuan(budget.openingCash)}</strong></div>
                      <div className="ledger-row"><span>受限专款</span><span>{fmtYuan(budget.openingRestricted)}</span></div>
                      <div className="ledger-row"><span>自由运营金</span><strong>{fmtYuan(budget.spendableCash ?? 0)}</strong></div>
                      <div className="ledger-row"><span>预计经营净现金流（剔除应急筹资与还本）</span><strong style={{color:budget.operatingNet<0?'#fca5a5':'#86efac'}}>{fmtYuan(budget.operatingNet)}</strong></div>
                      <div className="ledger-row"><span>停收必付底座跑道</span><strong>{budget.runwayMonths.toFixed(2)} 个月</strong></div>
                      {(()=>{
                        const months=meta?.periodDays?meta.periodDays/30:1/120;
                        const net=(budget.operatingNet-(budget.payableTotal-budget.plannedPayment))/months;
                        return <div className="ledger-row"><span>按当前排班月净额 {fmtYuan(net)}</span>
                          <strong style={{color:net<0?'#fdba74':'#86efac'}}>{net<0?'约 '+((budget.spendableCash??0)/-net).toFixed(2)+' 个月见底':'按此计划暂不耗用储备'}</strong></div>;
                      })()}
                      <small>预留未来三十天到期款后，按生活费、抚恤、救济、轮训与通联每月 {fmtYuan(budget.monthlyCommitments)} 估算。急件另计。</small>
                    </div>
                    <div className="ledger-grid" style={{ marginBottom: 9 }}>
                      <div className="ledger-section">
                        <div className="ledger-section-title" style={{ color: '#86efac' }}>
                          <span>进项明细（{periodLabel}{quarterlyPreview?'，后两月滚动重算':''}）</span>
                          <span>+{fmtYuan(totalIncome)}</span>
                        </div>
                        {incomeRows.map((row) => (
                          <div key={row.label} className={`ledger-row ${row.value === 0 ? 'muted' : ''}`}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                              <span>{row.label}</span>
                              {row.note && <span style={{ fontSize: 10, color: '#94a3b8' }}>({row.note})</span>}
                            </span>
                            <span className="ledger-amt" style={{ color: row.value > 0 ? row.color : '#64748b' }}>
                              {row.value > 0 ? `+${fmtYuan(row.value)}` : '0 元'}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="ledger-section">
                        <div className="ledger-section-title" style={{ color: '#fbbf24' }}>
                          <span>出项明细（{periodLabel} · 共 {expenseRows.length} 项）</span>
                          <span>-{fmtYuan(budget.payableTotal)}</span>
                        </div>
                        {expenseRows.map((row) => (
                          <div key={row.label} className={`ledger-row ${row.value === 0 ? 'muted' : ''}`}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                              <span>{row.label}</span>
                              {row.note && <span style={{ fontSize: 10, color: '#94a3b8' }}>({row.note})</span>}
                            </span>
                            <span className="ledger-amt" style={{ color: row.value > 0 ? '#fde68a' : '#64748b' }}>
                              {row.value > 0 ? `-${fmtYuan(row.value)}` : '0 元'}
                            </span>
                          </div>
                        ))}
                        {activeWorklineEntries.length > 0 && (
                          <div style={{ marginTop: 4, paddingTop: 4, borderTop: '1px dashed #24303d' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, color: '#94a3b8' }}>
                              <span>工作线食宿+物料按线核对（合计 -{fmtYuan(worklineSum)}）</span>
                              <button
                                type="button"
                                className="retro-btn small"
                                style={{ padding: '0 6px', height: 18, fontSize: 9.5 }}
                                onClick={() => {
                                  soundManager.play('tick');
                                  setShowLineBreakdown((v) => !v);
                                }}
                              >
                                {showLineBreakdown ? '收起各线' : '按线查看'}
                              </button>
                            </div>
                            {showLineBreakdown && (
                              <div className="ledger-sublist">
                                {activeWorklineEntries.map(([wid, amt]) => (
                                  <div key={wid} className="ledger-subrow">
                                    <span>{phaseWorklineMeta(wid,view.phase).name}（含食宿路费与物料）</span>
                                    <span>-{fmtYuan(amt)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {lastB && (
                      <div className="ledger-section" style={{ marginBottom: 9, borderColor: '#2d4b3e', background: '#0c1512' }}>
                        <div className="ledger-section-title" style={{ color: '#93c5fd' }}>
                          <span>上次实际决策回执（{lastB.periodDays||0} 日；不足一日为短班）与资金流水</span>
                          <span style={{ color: '#86efac' }}>期末 {fmtYuan(lastB.closingCash)}</span>
                        </div>
                        <div style={{ fontSize: 10.5, color: '#cbd5e1', fontFamily: 'var(--font-mono)', lineHeight: 1.6, marginBottom: 4 }}>
                          期初 {fmtYuan(lastB.openingCash)} ＋ 进项 {fmtYuan(lastB.totalIncome)} － 实付 {fmtYuan(lastB.plannedPayment)}
                          {lastB.eventAdjustment !== 0 && (
                            <span style={{ color: lastB.eventAdjustment > 0 ? '#4ade80' : '#fca5a5', fontWeight: 700 }}>
                              {' '}{lastB.eventAdjustment > 0 ? '＋' : '－'} 事件及期内跨月账务调整 {fmtYuan(Math.abs(lastB.eventAdjustment))}
                            </span>
                          )}
                          {' ＝ '}结余 {fmtYuan(lastB.closingCash)}
                          <div>受限 {fmtYuan(lastB.restrictedCash)} · 自由运营金 {fmtYuan(lastB.spendableCash)} · 可维持 {lastB.runwayMonths.toFixed(1)} 个月</div>
                          <div>经营净现金流 {fmtYuan(lastB.operatingNet)} · 另还本金 {fmtYuan(lastB.principalRepaid)}</div>
                        </div>
                        {lastB.eventCashLogs.length === 0 && lastB.tagCashLogs.length === 0 ? (
                          <div style={{ fontSize: 10.5, color: '#748596' }}>上期急件无额外现款收支。</div>
                        ) : (
                          <div className="ledger-sublist" style={{ marginTop: 2 }}>
                            {[...lastB.tagCashLogs, ...lastB.eventCashLogs].map((entry, idx) => (
                              <div key={idx} className="ledger-subrow" style={{ color: entry.amount > 0 ? '#86efac' : '#fca5a5' }}>
                                <span>
                                  {entry.source === 'seizure' ? '⚡ ' : entry.source === 'tag' ? '⏳ ' : '✉ '}
                                  {entry.title}
                                </span>
                                <span style={{ fontWeight: 700 }}>
                                  {entry.amount > 0 ? `+${fmtYuan(entry.amount)}` : `-${fmtYuan(Math.abs(entry.amount))}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              <div style={{ fontWeight: 700, fontSize: 11.5, color: '#fca5a5', marginBottom: 5 }}>
                专项应急筹款（紧要关头酌情启用，各有政治与安全代价）
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {(['crisis_donation', 'armed_expropriation', 'foreign_covert_aid', 'wartime_voucher'] as EmergencyFundingKind[]).map((kind) => {
                  const meta = EMERGENCY_FUNDING_META[kind];
                  const activeItem = (orders.emergencyFunding ?? []).find((x) => x.kind === kind);
                  const coolUntil = nextFundingHour[kind] ?? 0;
                  const onCooldown = currentHour < coolUntil;
                  const voucherLocked = kind === 'wartime_voucher' && !['act3b', 'act4'].includes(view.stage ?? 'act1');
                  const advLocked = kind === 'crisis_donation' && donationAdvance > 0;
                  const authMax = budget?.fundingLimits?.[kind] ?? 0;
                  const disabled = !activeItem && (authMax <= 0 || onCooldown || voucherLocked || advLocked);

                  return (
                    <button
                      key={kind}
                      type="button"
                      disabled={disabled}
                      className={`choice-btn ${activeItem ? 'selected' : ''}`}
                      style={{
                        marginBottom: 0,
                        padding: '5px 8px',
                        opacity: disabled ? 0.45 : 1,
                        borderColor: activeItem ? '#f87171' : undefined,
                        background: activeItem ? '#38171b' : undefined,
                      }}
                      onClick={() => toggleEmergencyFunding(kind)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 11.5, color: '#fecaca' }}>{meta.name}</span>
                        <span style={{ fontSize: 10.5, fontFamily: 'var(--font-mono)', color: activeItem ? '#f87171' : '#94a3b8' }}>
                          {activeItem ? `[已批 +${fmtYuan(activeItem.amount)}]` : voucherLocked ? '限起义/巩固期' : advLocked ? `尚欠预支 ${fmtYuan(donationAdvance)}` : onCooldown ? `冷却 ${Math.ceil((coolUntil - currentHour) / DAY)}日` : authMax <= 0 ? '当前无可用额度' : `上限 ${fmtYuan(authMax)} · 点击动用`}
                        </span>
                      </div>
                      <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 1 }}>{meta.riskHint}</div>
                    </button>
                  );
                })}
              </div>

              <div style={{ marginTop: 7, fontSize: 11, color: '#94a3b8' }}>
                {(orders.reliefRecipients ?? 0) > 0 ? (
                  <>历史续转救济登记：<strong style={{ color: '#cbd5e1' }}>{orders.reliefRecipients}</strong> 户 · </>
                ) : null}
                困难家庭与罢工救济现由服务网络与财务总账自动统筹核算
                {budget && budget.expenses.relief > 0 ? (
                  <>（本期应付 <strong style={{ color: '#fde68a' }}>{fmtYuan(budget.expenses.relief)}</strong>）</>
                ) : null}
                。
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
