import balance from '../../../data/balance/v4_balance.json';
import React, { useState } from 'react';
import type {
  CadreDirective,
  ClientViewModel,
  ExternalFactionId,
  PartyRuleMode,
  PurgeAction,
  QualitativeStatusLamp,
  TurnOrders,
  WorklineId,
} from '@data/schema/data_contract';
import { FACTION_META, phaseWorklineMeta, PHASE2_WORKLINE_IDS } from '@engine/index';
import { soundManager } from '@client/audio/soundManager';

interface CadreRosterWindowProps {
  view: ClientViewModel;
  orders: TurnOrders;
  onAssignCadre: (cadreId: string, worklineId: WorklineId | null) => void;
  onToggleDirective: (cadreId: string, action: CadreDirective['action']) => void;
  onChangePartyRuleMode: (mode: PartyRuleMode) => void;
  onChangePurge: (purge: PurgeAction) => void;
  onBreakMerger?: (factionId: ExternalFactionId) => void;
  onOpenUrgentInbox: () => void;
}

type PartyTab = 'organization' | 'cadres' | 'factions';

const PHASE1_LINES: WorklineId[] = [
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


const PURGE_OPTIONS: Array<{ id: PurgeAction; label: string; desc: string }> = [
  { id: 'none', label: '常规运转', desc: '不额外整顿，扩张期纯洁度随新血入党自然稀释。' },
  { id: 'frontline_probation', label: '一线考验筛选', desc: '在工厂、农区与互助硬活中淘汰投机者，稳步提纯不伤团结。' },
  { id: 'grassroots_review', label: '群众公开评议', desc: '请外围工农当面评议干部作风，最精准清除官僚与蛀虫。' },
  { id: 'top_down_cleanse', label: '紧急自上清洗', desc: '见效快但高危：情报失真时极易误伤实干骨干、重创团结。' },
];

function renderTrend(trend?: QualitativeStatusLamp['trend']) {
  if (!trend) return null;
  const glyph = trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→';
  return (
    <span className={`trend-tag ${trend}`} title={trend === 'up' ? '较上期上升' : trend === 'down' ? '较上期回落' : '较上期持平'}>
      {glyph}
    </span>
  );
}

export const CadreRosterWindow: React.FC<CadreRosterWindowProps> = ({
  view,
  orders,
  onAssignCadre,
  onToggleDirective,
  onChangePartyRuleMode,
  onChangePurge,
  onBreakMerger,
  onOpenUrgentInbox,
}) => {
  const [tab, setTab] = useState<PartyTab>('organization');
  const [confirmExpelId, setConfirmExpelId] = useState<string | null>(null);

  const roster = view.cadreRoster ?? [];
  const cadreDirectives = orders.cadreDirectives ?? [];
  const availableWorklines =
    view.phase === 2 ? PHASE2_WORKLINE_IDS : PHASE1_LINES;

  const findAssignedWorkline = (cadreId: string): WorklineId | '' => {
    for (const [wl, list] of Object.entries(orders.cadreTeamAssignments ?? {})) {
      if ((list ?? []).includes(cadreId)) return wl as WorklineId;
    }
    for (const [wl, cid] of Object.entries(orders.cadreAssignments ?? {})) {
      if (cid === cadreId) return wl as WorklineId;
    }
    return '';
  };

  const getDirective = (cadreId: string): CadreDirective['action'] | null => {
    const found = cadreDirectives.find((d) => d.cadreId === cadreId);
    return found ? found.action : null;
  };

  const activeCentral = roster.filter((c) => c.status === 'active').length;
  const retiringIds = new Set(
    cadreDirectives
      .filter((d) => d.action === 'protect_hide' || d.action === 'expel_cadre')
      .map((d) => d.cadreId),
  );
  const deployableCentral = roster.filter((c) => c.status === 'active' && !retiringIds.has(c.id)).length;
  const assignedCentral = roster.filter((c) => c.status === 'active' && Boolean(findAssignedWorkline(c.id))).length;

  const org = view.orgSummary;
  const localStaff = org?.localActive ?? Math.max(0, (org?.professionalStaff ?? view.resources.cadres) - activeCentral);
  const branchLeaders = org?.branchLeaders ?? 0;
  const formalMembers = org?.formalMembers ?? view.resources.members;
  const helpers = org?.helpers ?? view.resources.helpers;
  const cellSubjectMembers = org?.cellSubjectMembers ?? Math.max(0, formalMembers - activeCentral - localStaff - branchLeaders);
  const cellCapacity = org?.cellCapacityMembers ?? branchLeaders * balance.organization.membersPerCell;
  const vettingCap = org?.vettingCapacityPerPeriod ?? 0;
  const promotablePool = org?.promotableLeaderPool ?? 0;
  const openPromotionSeats = org?.availablePromotionSeats ?? promotablePool;
  const trainingBranch = org?.trainingBranch ?? 0;
  const trainingProf = org?.trainingProfessional ?? 0;
  const trainingCount = org?.training ?? trainingBranch + trainingProf;
  const cellOverloaded = cellSubjectMembers > cellCapacity;

  const partyLamps = (view.stageLamps ?? []).filter((l) => l.group === 'party');
  const parliamentEvents = view.activeEvents.filter((ev) => ev.track === 'parliament');
  const factionOverview = view.factionOverview;

  return (
    <div className="win-pane-shell">
      <div className="win-pinned-header">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: 5,
            marginBottom: 6,
            fontFamily: 'var(--font-mono)',
          }}
        >
          <div className="compact-vault-cell">
            <div className="lbl">职业革命家</div>
            <div className="val" style={{ color: '#4ade80' }}>{activeCentral}</div>
          </div>
          <div className="compact-vault-cell">
            <div className="lbl">地方专职</div>
            <div className="val" style={{ color: '#60a5fa' }}>{localStaff}</div>
          </div>
          <div className="compact-vault-cell">
            <div className="lbl">基层支部书记</div>
            <div className="val" style={{ color: '#fbbf24' }}>{branchLeaders}</div>
          </div>
          <div className="compact-vault-cell">
            <div className="lbl">正式党员</div>
            <div className="val" style={{ color: '#e2e8f0' }}>{formalMembers}</div>
          </div>
          <div className="compact-vault-cell">
            <div className="lbl">外围群众</div>
            <div className="val" style={{ color: '#c084fc' }}>{helpers}</div>
          </div>
        </div>

        <div className="tab-bar" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 'none' }}>
          <button
            type="button"
            className={`tab-btn ${tab === 'organization' ? 'active' : ''}`}
            onClick={() => { soundManager.play('tick'); setTab('organization'); }}
          >
            党务与组织
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'cadres' ? 'active' : ''}`}
            onClick={() => { soundManager.play('tick'); setTab('cadres'); }}
          >
            职业革命家 ({activeCentral}在岗)
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'factions' ? 'active' : ''}`}
            onClick={() => { soundManager.play('tick'); setTab('factions'); }}
          >
            各党关系{parliamentEvents.length > 0 ? ` (${parliamentEvents.length}议案)` : ''}
          </button>
        </div>
      </div>

      <div className="win-scroll-area">
        {tab === 'organization' && (
          <div>
            {/* 秘密核心专业化评估（列宁《怎么办？》核心组织张力） */}
            {org?.craftRiskLabel && (
              <div
                className="inset-panel"
                style={{
                  marginBottom: 9,
                  borderColor:
                    org.craftRiskTone === 'danger'
                      ? '#ef4444'
                      : org.craftRiskTone === 'amber'
                        ? '#f59e0b'
                        : '#22c55e',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 12, color: '#f8fafc' }}>秘密核心与外围边界评估</strong>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      padding: '1px 7px',
                      color:
                        org.craftRiskTone === 'danger'
                          ? '#fecaca'
                          : org.craftRiskTone === 'amber'
                            ? '#fde68a'
                            : '#bbf7d0',
                      background:
                        org.craftRiskTone === 'danger'
                          ? 'rgba(153, 27, 27, 0.45)'
                          : org.craftRiskTone === 'amber'
                            ? 'rgba(146, 64, 14, 0.4)'
                            : 'rgba(20, 83, 45, 0.4)',
                      border: `1px solid ${org.craftRiskTone === 'danger' ? '#ef4444' : org.craftRiskTone === 'amber' ? '#f59e0b' : '#22c55e'}`,
                    }}
                  >
                    {org.craftRiskLabel} · 核心线 {org.secretCoreLinesCovered ?? 0}/{org.secretCoreLinesTotal ?? 4}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.55 }}>{org.craftRiskNote}</div>
              </div>
            )}

            {/* 基层支部承载、审查与干训概览 */}
            <div className="inset-panel" style={{ marginBottom: 9, borderColor: cellOverloaded ? '#f59e0b' : '#2d4054' }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#fde68a', marginBottom: 4 }}>
                基层支部编组与干训梯队
              </div>
              <div className="org-pipeline-grid">
                <div className="org-pipeline-cell">
                  <div style={{ color: '#fbbf24', fontWeight: 700, marginBottom: 2 }}>支部编组承载力</div>
                  <div style={{ color: '#e2e8f0' }}>
                    可稳固编组 <strong style={{ color: cellOverloaded ? '#f87171' : '#4ade80' }}>{cellCapacity}</strong> 名基层党员
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                    待编组党员 {cellSubjectMembers} 人{cellOverloaded ? '（支部超载，出勤与协调折损）' : '（编组宽裕，出勤顺畅）'}
                  </div>
                </div>
                <div className="org-pipeline-cell">
                  <div style={{ color: '#60a5fa', fontWeight: 700, marginBottom: 2 }}>入党审查吞吐</div>
                  <div style={{ color: '#e2e8f0' }}>
                    本期常规转正上限 <strong style={{ color: '#60a5fa' }}>{vettingCap}</strong> 人
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                    保持「情报核实与党内审查」运转可把控转正质量并推进干训结业
                  </div>
                </div>
                <div className="org-pipeline-cell">
                  <div style={{ color: '#4ade80', fontWeight: 700, marginBottom: 2 }}>在训后备梯队 ({trainingCount})</div>
                  <div style={{ color: '#e2e8f0' }}>
                    本期可开班提拔 <strong style={{ color: '#4ade80' }}>{openPromotionSeats}</strong> 席（后备池 {promotablePool}）
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>
                    支部培训班 {trainingBranch} 人 · 脱产提拔班 {trainingProf} 人
                  </div>
                </div>
              </div>
            </div>

            {/* 党内规矩与审查整顿 */}
            <div className="inset-panel" style={{ marginBottom: 9 }}>
              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6, color: '#f1f5f9' }}>党内规矩与整顿清党</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 7, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`retro-btn small ${orders.partyRuleMode === 'formal_centralism' ? 'primary' : ''}`}
                  onClick={() => { soundManager.play('switch'); onChangePartyRuleMode('formal_centralism'); }}
                >
                  民主集中制（整体管局部）
                </button>
                <button
                  type="button"
                  className={`retro-btn small ${orders.partyRuleMode === 'factional_autonomy' ? 'amber' : ''}`}
                  onClick={() => { soundManager.play('switch'); onChangePartyRuleMode('factional_autonomy'); }}
                >
                  山头人情自治（易泄密扯皮）
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                {PURGE_OPTIONS.filter(p => view.phase === 1 || p.id !== 'top_down_cleanse').map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`choice-btn ${orders.purgeAction === p.id ? 'selected' : ''}`}
                    style={{ marginBottom: 0, padding: '5px 7px' }}
                    onClick={() => { soundManager.play(p.id === 'top_down_cleanse' ? 'alert' : 'click'); onChangePurge(p.id); }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 11.5 }}>{p.label}</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 1 }}>{p.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 党内核心态势（从外部情报迁归「政党情况」） */}
            {partyLamps.length > 0 && (
              <div>
                <div className="lamp-group-title party">党内纯洁、团结与秘密纪律态势</div>
                {partyLamps.map((lamp) => (
                  <div key={lamp.key} className="lamp-card">
                    <div className="lamp-header">
                      <span style={{ fontWeight: 700, fontSize: 12.5 }}>
                        <span className={`lamp-dot ${lamp.tone}`} />
                        {lamp.label}
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>
                        {lamp.tierText}
                        {renderTrend(lamp.trend)}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#b5c4d4', lineHeight: 1.45 }}>{lamp.briefNote}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'cadres' && (
          <div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 8, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <span>
                在岗可派 <strong style={{ color: '#4ade80' }}>{deployableCentral}</strong> · 已坐镇工作线{' '}
                <strong style={{ color: '#60a5fa' }}>{assignedCentral}</strong> · 机动待命{' '}
                <strong style={{ color: '#fbbf24' }}>{Math.max(0, deployableCentral - assignedCentral)}</strong>
              </span>
              <span>{view.phase===2?'多人同线可协作，请明确主责、避免重复审批并保持复核独立。':'单条工作线可同时派驻多名专长对口骨干协作，但同线满 3 人以上会抬高交叉暴露风险。'}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {roster.map((c) => {
                const assignedWl = findAssignedWorkline(c.id);
                const pendingAction = getDirective(c.id);
                const isActive = c.status === 'active';
                const isHiding = c.status === 'hiding';
                const isGone = c.status === 'arrested' || c.status === 'expelled' || c.status === 'defected';
                const isMatched = Boolean(assignedWl && (c.specialty === assignedWl || c.secondarySpecialty === assignedWl));

                return (
                  <div
                    key={c.id}
                    className="inset-panel"
                    style={{
                      borderColor:
                        c.heatTone === 'danger'
                          ? '#ef4444'
                          : isActive
                            ? '#334155'
                            : '#242d37',
                      opacity: isGone ? 0.62 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13.5, color: '#f8fafc' }}>{c.codename}</strong>
                        <span style={{ fontSize: 11.5, color: '#fbbf24' }}>{c.title}</span>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10.5,
                            padding: '1px 6px',
                            background: isActive ? 'rgba(74, 222, 128, 0.14)' : isHiding ? 'rgba(96, 165, 250, 0.14)' : 'rgba(248, 113, 113, 0.18)',
                            color: isActive ? '#4ade80' : isHiding ? '#93c5fd' : '#fca5a5',
                            border: `1px solid ${isActive ? '#22c55e' : isHiding ? '#3b82f6' : '#ef4444'}`,
                          }}
                        >
                          {c.statusLabel}
                        </span>
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            background: 'rgba(30, 64, 175, 0.28)',
                            border: '1px solid #3b82f6',
                            color: '#bfdbfe',
                          }}
                        >
                          {c.leanLabel} · 专长：{c.specialtyLabel}
                          {c.secondarySpecialtyLabel ? ` · 兼通 ${c.secondarySpecialtyLabel}` : ''}
                        </span>
                      </div>
                      <span style={{ fontSize: 11, color: isMatched ? '#86efac' : '#94a3b8' }}>
                        {assignedWl ? `坐镇：${phaseWorklineMeta(assignedWl,view.phase).name}${isMatched ? ' (对口)' : ''}` : '机动待命'}
                      </span>
                    </div>

                    <div style={{ fontSize: 11.5, color: '#cbd5e1', marginBottom: 6, lineHeight: 1.55 }}>
                      {c.background} — {c.bioNote}
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: view.phase===2&&!c.corruptionTier?'repeat(2, 1fr)':'repeat(3, 1fr)',
                        gap: 6,
                        background: '#0b0f13',
                        padding: '5px 7px',
                        border: '1px solid #1e2833',
                        marginBottom: 7,
                        fontSize: 11,
                      }}
                    >
                      <div>
                        <div style={{ color: '#748596', fontSize: 10 }}>综合胜任</div>
                        <div style={{ color: '#e2e8f0', fontWeight: 600 }}>{c.competenceTier}</div>
                      </div>
                      <div>
                        <div style={{ color: '#748596', fontSize: 10 }}>原则立场</div>
                        <div style={{ color: '#4ade80', fontWeight: 600 }}>{c.loyaltyTier}</div>
                      </div>
                      {view.phase===1 && <div>
                        <div style={{ color: '#748596', fontSize: 10 }}>暴露热度</div>
                        <div
                          style={{
                            color: c.heatTone === 'danger' ? '#f87171' : c.heatTone === 'amber' ? '#fbbf24' : '#93c5fd',
                            fontWeight: 600,
                          }}
                        >
                          {c.heatTier}
                        </div>
                      </div>}
                      {view.phase === 2 && c.corruptionTier && (
                        <div>
                          <div style={{ color: '#748596', fontSize: 10 }}>特权苗头</div>
                          <div style={{ color: '#fca5a5', fontWeight: 600 }}>{c.corruptionTier}</div>
                        </div>
                      )}
                    </div>

                    {!isGone && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {c.isReserve ? (
                          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                            外地后备梯队成员，待脱产提拔班结业后自动编入中央核心。
                          </span>
                        ) : isActive ? (
                          pendingAction === 'protect_hide' || pendingAction === 'expel_cadre' ? (
                            <span style={{ fontSize: 11.5, color: '#fbbf24' }}>
                              已下达{pendingAction==='protect_hide'?(view.phase===2?'暂离岗位':'转入潜伏'):'撤销任职'}令，本周期已自动撤离工作线
                            </span>
                          ) : (
                            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#cbd5e1' }}>
                              <span>派驻工作线:</span>
                              <select
                                value={assignedWl}
                                onChange={(e) => {
                                  soundManager.play('switch');
                                  onAssignCadre(c.id, (e.target.value || null) as WorklineId | null);
                                }}
                                style={{
                                  background: '#0c1116',
                                  color: '#f1f5f9',
                                  border: '1px solid #475569',
                                  padding: '3px 6px',
                                  fontSize: 11.5,
                                }}
                              >
                                <option value="">（撤回机动待命）</option>
                                {availableWorklines.map((wl) => {
                                  const match = c.specialty === wl ? ' ★对口' : c.secondarySpecialty === wl ? ' ·兼通' : '';
                                  return (
                                    <option key={wl} value={wl}>
                                      {phaseWorklineMeta(wl,view.phase).name}{match}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>
                          )
                        ) : (
                          <span style={{ fontSize: 11.5, color: '#93c5fd' }}>{view.phase===2?'暂离岗位，可按程序恢复工作':'当前潜伏待命中，召回后可重新派驻工作线'}</span>
                        )}

                        {!c.isReserve && (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {isActive && (
                              <button
                                type="button"
                                className={`retro-btn small ${pendingAction === 'protect_hide' ? 'active-toggle' : ''}`}
                                onClick={() => {
                                  soundManager.play('click');
                                  setConfirmExpelId(null);
                                  onToggleDirective(c.id, 'protect_hide');
                                }}
                              >
                                {view.phase===2?(pendingAction==='protect_hide'?'✓ 已安排暂离':'暂离岗位'):(pendingAction==='protect_hide'?'✓ 已下令转潜伏':'转入潜伏降温')}
                              </button>
                            )}
                            {isHiding && (
                              <button
                                type="button"
                                className={`retro-btn small ${pendingAction === 'return_duty' ? 'primary' : ''}`}
                                onClick={() => {
                                  soundManager.play('click');
                                  setConfirmExpelId(null);
                                  onToggleDirective(c.id, 'return_duty');
                                }}
                              >
                                {pendingAction === 'return_duty' ? '✓ 下周期归队' : '召回坐镇'}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`retro-btn small ${pendingAction === 'internal_audit' ? 'amber' : ''}`}
                              onClick={() => {
                                soundManager.play('click');
                                setConfirmExpelId(null);
                                onToggleDirective(c.id, 'internal_audit');
                              }}
                            >
                              {view.phase===2?(pendingAction==='internal_audit'?'✓ 已安排复核':'安排账务复核'):(pendingAction==='internal_audit'?'✓ 已排定审查':'党内谈话审查')}
                            </button>
                            {view.phase===1 && <button
                              type="button"
                              className={`retro-btn small ${pendingAction === 'expel_cadre' || confirmExpelId === c.id ? 'danger' : ''}`}
                              onClick={() => {
                                if (pendingAction === 'expel_cadre') {
                                  soundManager.play('click');
                                  setConfirmExpelId(null);
                                  onToggleDirective(c.id, 'expel_cadre');
                                  return;
                                }
                                if (confirmExpelId !== c.id) {
                                  soundManager.play('alert');
                                  setConfirmExpelId(c.id);
                                  return;
                                }
                                soundManager.play('alert');
                                setConfirmExpelId(null);
                                onToggleDirective(c.id, 'expel_cadre');
                              }}
                            >
                              {pendingAction === 'expel_cadre'
                                ? '⚠ 已拟定除名（点此撤销）'
                                : confirmExpelId === c.id
                                  ? '再次点击确认除名'
                                  : '火线除名'}
                            </button>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'factions' && (
          <div>
            <div className="inset-panel" style={{ marginBottom: 9, borderColor: '#b45309' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 12, color: '#fde68a' }}>
                  {view.phase===2?'苏维埃协商与旧势力动向':'多党双向关系档案'}
                </span>
                <button
                  type="button"
                  className="retro-btn small amber"
                  onClick={() => {
                    soundManager.play('click');
                    onOpenUrgentInbox();
                  }}
                >
                  前往紧急待办表态 ▶
                </button>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                {view.phase===2?'保供履约影响盟党对建设拨款的支持。外部封锁下，失约会加剧旧势力的经济阻挠。':'议会和危机中的历史抉择会改变各党关系。'}
              </div>
            </div>

            {factionOverview?.recentNotices && factionOverview.recentNotices.length > 0 && (
              <div className="inset-panel" style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 11.5, color: '#93c5fd' }}>近期议场质询与他党裂变纪要</span>
                  <span className="press-kind-pill exposure">议场：{factionOverview.arenaLabel}</span>
                </div>
                {factionOverview.recentNotices.map((n, i) => (
                  <div key={i} style={{ fontSize: 11, color: '#cbd5e1', padding: '2px 0', borderBottom: '1px dashed #23303d' }}>
                    · {n}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {(factionOverview?.factions ?? []).map((f) => {
                const isTarget = view.phase===1&&orders.diplomacyTargetFaction === f.id;
                const attTone = f.theirAttitudeTone ?? 'amber';
                const currentRel = orders.factionRelations?.[f.id] ?? view.factionBriefs.find((b) => b.id === f.id)?.relation;
                const isMerged = currentRel === 'unprincipled_merger';
                return (
                  <div key={f.id} className="inset-panel" style={{ borderColor: isMerged ? '#ef4444' : isTarget ? '#f59e0b' : '#263544' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 12.5, color: '#f8fafc' }}>{FACTION_META[f.id].name}</strong>
                        {isTarget && (
                          <span className="press-kind-pill exposure">统战主攻瓦解目标</span>
                        )}
                        {isMerged && onBreakMerger && (
                          <button
                            type="button"
                            className="retro-btn small danger"
                            style={{ height: 20, fontSize: 10.5 }}
                            onClick={() => {
                              soundManager.play('switch');
                              onBreakMerger(f.id);
                            }}
                          >
                            公开声明划清界限
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        <span className="demand-tag" style={{ color: '#93c5fd', borderColor: '#2563eb' }}>
                          我方路线：{f.ourStanceLabel ?? '独立周旋'}
                        </span>
                        <span
                          className={`demand-tag ${attTone === 'danger' ? 'warn' : ''}`}
                          style={attTone === 'bright' ? { color: '#86efac', borderColor: '#22c55e' } : undefined}
                        >
                          对方态度：{f.theirAttitudeLabel ?? '戒备观望'}
                        </span>
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 3 }}>
                      内部状态：<span style={{ color: '#fbbf24' }}>{f.split}</span> · 群众信誉：<span style={{ color: '#cbd5e1' }}>{f.credibility}</span>
                    </div>
                    {f.recentInteraction && (
                      <div style={{ fontSize: 11, color: '#e2e8f0', marginBottom: 3 }}>
                        近期交锋：{f.recentInteraction}
                      </div>
                    )}
                    <div style={{ fontSize: 10.5, color: '#93c5fd' }}>{f.relationEffectNote}</div>
                    {f.commitments.length > 0 && (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                        {f.commitments.slice(-2).map((st, idx) => (
                          <span key={idx} className={`demand-tag ${st.includes('未兑现') ? 'warn' : ''}`}>议案：{st}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
