import React, { useEffect, useRef, useState } from 'react';
import type {
  ActiveEventCardView,
  DispatchTrack,
  EventResponsePlan,
  WorkforceAvailability,
  WorkforceBreakdownView,
} from '@data/schema/data_contract';
import { soundManager } from '@client/audio/soundManager';

interface UrgentInboxWindowProps {
  turn?: number;
  resetFilterNonce?: number;
  events: ActiveEventCardView[];
  eventResponses: Record<string, EventResponsePlan>;
  availableMobile: WorkforceAvailability;
  eventLocked: WorkforceAvailability;
  workforceBreakdown?: WorkforceBreakdownView;
  emergencyCost: number;
  fundingWarning?:string;
  onToggleChoice: (instanceId: string, eventId: string, choiceId: string, exclusionGroups: string[]) => void;
  onToggleDecline: (instanceId: string, eventId: string) => void;
  onDeclineAllRemaining?: () => void;
  onGoToTasks?: () => void;
  onGoToPress?: () => void;
}

type TrackFilter = 'all' | DispatchTrack;

const TRACK_SHORT_LABELS: Record<DispatchTrack, string> = {
  parliament: '议会法案',
  crackdown: '专政反扑',
  crisis: '社会危机',
  policy: '党内决策',
};

const fmtYuan = (n: number) => `${Math.round(n).toLocaleString('zh-CN')} 元`;

export const UrgentInboxWindow: React.FC<UrgentInboxWindowProps> = ({
  turn = 1,
  resetFilterNonce = 0,
  events,
  eventResponses,
  availableMobile,
  eventLocked,
  workforceBreakdown,
  emergencyCost,
  fundingWarning,
  onToggleChoice,
  onToggleDecline,
  onDeclineAllRemaining,
  onGoToTasks,
  onGoToPress,
}) => {
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [expandedDecidedIds, setExpandedDecidedIds] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTrackFilter('all');
    setExpandedDecidedIds(new Set());
    scrollRef.current?.scrollTo({ top: 0 });
  }, [turn, resetFilterNonce]);

  const isEventDecided = (instKey: string) => {
    const resp = eventResponses[instKey];
    return Boolean(resp && (resp.choiceIds.length > 0 || resp.declined));
  };

  const toggleExpandDecided = (instKey: string) => {
    setExpandedDecidedIds((prev) => {
      const next = new Set(prev);
      if (next.has(instKey)) next.delete(instKey);
      else next.add(instKey);
      return next;
    });
  };

  const decidedCount = events.filter((ev) => isEventDecided(ev.instanceId ?? ev.id)).length;

  const trackCounts: Record<DispatchTrack, number> = {
    parliament: 0,
    crackdown: 0,
    crisis: 0,
    policy: 0,
  };
  for (const ev of events) {
    const t = ev.track ?? 'crisis';
    trackCounts[t] = (trackCounts[t] ?? 0) + 1;
  }

  const shownEvents =
    trackFilter === 'all'
      ? events
      : events.filter((ev) => (ev.track ?? 'crisis') === trackFilter);

  const allDecided = events.length > 0 && decidedCount === events.length;

  return (
    <div className="win-pane-shell">
      {/* 顶部紧凑状态与轨道筛选栏 */}
      <div className="win-pinned-header">
        <div
          className="summary-pill-row"
          style={{ marginBottom: 4, justifyContent: 'space-between' }}
          title="急件派出的兵力仅占本周期，任务完成后下期自动全额归队；常设工作线按旧排班续派。前期力量尚弱时可择低消耗方案或勾选「暂不介入」。"
        >
          <span className="summary-stat">
            <span className="k">急件</span>
            <span className="v" style={{ color: decidedCount < events.length ? '#fca5a5' : '#86efac' }}>
              已批 {decidedCount}/{events.length}
            </span>
          </span>
          <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="summary-stat" title="本期已选急件临时锁定的兵力与全部预估处置费（含器材费与脱岗补助），任务结束后下期自动归队">
              <span className="k">本期急件</span>
              <span className="v" style={{ color: '#fbbf24' }}>
                骨{eventLocked.professionalStaff}·党{eventLocked.members}·帮{eventLocked.helpers}
                {emergencyCost > 0 ? ` · -${fmtYuan(emergencyCost)}` : ''}
              </span>
            </span>
            <span className="summary-stat" title="全党扣除常设工作线与本期急件后的纯机动余量">
              <span className="k">空闲机动</span>
              <span className="v" style={{ color: '#60a5fa' }}>
                骨{availableMobile.professionalStaff}·党{availableMobile.members}·帮{availableMobile.helpers}
              </span>
            </span>
          </div>
        </div>
        {workforceBreakdown && (
          <div
            style={{
              fontSize: 10.5,
              color: '#94a3b8',
              marginBottom: 5,
              fontFamily: 'var(--font-mono)',
              display: 'flex',
              justifyContent: 'space-between',
              gap: 6,
              flexWrap: 'wrap',
            }}
            title="全党党员受出勤率与支部编组影响折算为本期可出勤人数；急件兵力下期自动归队，常设工作线自动沿用（可随时在左侧调整）"
          >
            <span>
              党员账：在册 {workforceBreakdown.rosterMembers} → 本期出勤 {workforceBreakdown.availableMembers}（常设 {workforceBreakdown.standingDeployedMembers} ＋ 急件 {workforceBreakdown.eventLockedMembers} ＋ 空闲 {workforceBreakdown.mobileMembers}）
            </span>
            <span style={{ color: '#86efac' }}>急件兵力下期自动归队</span>
          </div>
        )}

        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`retro-btn small ${trackFilter === 'all' ? 'active-toggle' : ''}`}
              onClick={() => { soundManager.play('tick'); setTrackFilter('all'); }}
            >
              全部 ({events.length})
            </button>
            {(['parliament', 'crackdown', 'crisis', 'policy'] as DispatchTrack[]).map((tr) => (
              <button
                key={tr}
                type="button"
                className={`retro-btn small ${trackFilter === tr ? 'active-toggle' : ''}`}
                style={trackCounts[tr] === 0 ? { opacity: 0.5 } : undefined}
                onClick={() => { soundManager.play('tick'); setTrackFilter(tr); }}
              >
                {TRACK_SHORT_LABELS[tr]} ({trackCounts[tr]})
              </button>
            ))}
          </div>
          {onDeclineAllRemaining && decidedCount < events.length && (
            <button
              type="button"
              className="retro-btn small"
              style={{ fontSize: 10.5, color: '#fde68a' }}
              title="将其余尚未批示的急件一键设为「暂不介入 / 观望」（0 兵力 · 0 元）"
              onClick={() => {
                soundManager.play('switch');
                onDeclineAllRemaining();
              }}
            >
              其余暂不介入 ({events.length - decidedCount})
            </button>
          )}
        </div>
      </div>

      {/* 下方独立滚动急件列表 */}
      <div className="win-scroll-area" ref={scrollRef}>
        {fundingWarning && (
          <div role="status" style={{ color: '#fdba74', background: 'rgba(180, 83, 9, 0.22)', border: '1px solid #d97706', fontSize: 11.5, lineHeight: 1.5, padding: '6px 9px', marginBottom: 7 }}>
            {fundingWarning}
          </div>
        )}
        {shownEvents.length === 0 ? (
          <div className="inset-panel" style={{ padding: 20, textAlign: 'center', color: '#94a3b8' }}>
            {events.length === 0
              ? '本周期暂无突发急件，核对工作线与报刊头版后即可推进局势。'
              : '当前轨道筛选下暂无待办急件，请切换回「全部」查看。'}
          </div>
        ) : (
          shownEvents.map((ev) => {
            const instKey = ev.instanceId ?? ev.id;
            const resp = eventResponses[instKey];
            const pickedIds = resp?.choiceIds ?? [];
            const isDeclined = Boolean(resp?.declined);
            const isDecided = pickedIds.length > 0 || isDeclined;
            const isCollapsed = isDecided && !expandedDecidedIds.has(instKey);
            const track: DispatchTrack = ev.track ?? 'crisis';
            const reqMap = new Map(
              (ev.responseRequirements ?? []).map((r) => [r.choiceId, r]),
            );

            const reqs = ev.responseRequirements ?? [];
            const canParallel = reqs.some((a, i) =>
              reqs.slice(i + 1).some((b) => !a.exclusionGroups.some((g) => b.exclusionGroups.includes(g))),
            );
            const chosenSummaryText = isDeclined
              ? '暂不介入 / 观望（0 兵力 · 0 元）'
              : pickedIds
                  .map((cid) => {
                    const ch = ev.choices.find((c) => c.id === cid);
                    return ch ? `[${ch.id}] ${ch.label}` : `[${cid}]`;
                  })
                  .join(' ＋ ');
            const declinePreview = ev.declinePreview ?? {
              severity: 'moderate' as const,
              riskLabel: '中危 · 战略保存实力',
              riskNote: '零兵力零经费观望，让出该议题主动权。',
            };

            return (
              <article key={instKey} className={`event-card ${isDecided ? (isDeclined ? 'decided declined' : 'decided') : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span className={`track-badge ${track}`}>
                      {ev.trackLabel ?? TRACK_SHORT_LABELS[track]}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        padding: '1px 5px',
                        background: '#22181d',
                        color: '#cbd5e1',
                        border: '1px solid #475569',
                      }}
                    >
                      {ev.engineLabel}
                    </span>
                    {ev.deadlineLabel && (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10,
                          padding: '1px 5px',
                          background: '#2a1f10',
                          color: '#fcd34d',
                          border: '1px solid #92400e',
                        }}
                      >
                        {ev.deadlineLabel}
                      </span>
                    )}
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        padding: '1px 5px',
                        background: canParallel ? '#132a22' : '#1a222c',
                        color: canParallel ? '#6ee7b7' : '#94a3b8',
                        border: `1px solid ${canParallel ? '#15803d' : '#334155'}`,
                      }}
                    >
                      {canParallel ? '可并行多选' : '择一拍板'}
                    </span>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#94a3b8' }}>
                    {ev.sender}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 13.5, color: '#f8fafc' }}>{ev.title}</h3>
                  {isDecided && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10,
                          padding: '1px 6px',
                          background: isDeclined ? 'rgba(245, 158, 11, 0.16)' : 'rgba(74, 222, 128, 0.16)',
                          border: `1px solid ${isDeclined ? '#f59e0b' : '#4ade80'}`,
                          color: isDeclined ? '#fde68a' : '#86efac',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isDeclined ? '已定：暂不介入' : `已批 [${pickedIds.join('+')}]`}
                      </span>
                      <button
                        type="button"
                        className="retro-btn small"
                        style={{ padding: '0 6px', height: 19, fontSize: 10 }}
                        onClick={() => {
                          soundManager.play('click');
                          toggleExpandDecided(instKey);
                        }}
                      >
                        {isCollapsed ? '展开改批' : '收起'}
                      </button>
                    </div>
                  )}
                </div>

                {isCollapsed ? (
                  <div className="event-collapsed-summary">
                    <span style={{ color: isDeclined ? '#fde68a' : '#86efac', fontWeight: 600 }}>
                      {chosenSummaryText}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="event-summary">{ev.summary}</div>

                    <div>
                      {ev.choices.map((ch) => {
                        const isSelected = pickedIds.includes(ch.id);
                        const req = reqMap.get(ch.id);
                        const demand = req?.demand;
                        const excl = req?.exclusionGroups ?? [`${ev.id}:route`];
                        const looksReady = ch.prepAssessment.includes('已有基础') || ch.prepAssessment.includes('扎实');
                        const hardShort = req?.canFulfill === false;
                        const needsWorklineShift =
                          !isSelected &&
                          !hardShort &&
                          Boolean(
                            demand &&
                              (demand.members > availableMobile.members ||
                                demand.helpers > availableMobile.helpers ||
                                demand.professionalStaff > availableMobile.professionalStaff),
                          );
                        const shortM = Boolean(req?.shortMembers ?? (hardShort && demand && demand.members > 0));
                        const shortH = Boolean(req?.shortHelpers ?? (hardShort && demand && demand.helpers > 0));
                        const shortK = Boolean(req?.shortStaff ?? (hardShort && demand && demand.professionalStaff > 0));
                        const shortCash = Boolean(req?.shortCash);
                        const fullCost = req?.estimatedCost ?? demand?.fixedCost ?? 0;

                        return (
                          <button
                            key={ch.id}
                            type="button"
                            className={`choice-btn ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              soundManager.play('select');
                              setExpandedDecidedIds((prev) => {
                                const next = new Set(prev);
                                // 可并行多选事件不自动折叠，方便玩家继续勾选第二条兼容方案
                                if (canParallel) next.add(instKey);
                                else next.delete(instKey);
                                return next;
                              });
                              onToggleChoice(instKey, ev.id, ch.id, excl);
                            }}
                          >
                            <div className="choice-label">
                              {isSelected ? '☑ ' : '☐ '}[{ch.id}] {ch.label}
                            </div>
                            <div className="choice-meta">
                              <span>{ch.stanceHint}</span>
                              <span
                                className={`prep-pill ${looksReady ? 'ready' : ''}`}
                                title={ch.prepSourceLabel ? `此方案成败主要看「${ch.prepSourceLabel}」的积累与实效` : undefined}
                              >
                                {ch.prepAssessment}
                                {ch.prepSourceLabel ? ` · ${ch.prepSourceLabel}` : ''}
                              </span>
                            </div>
                            {demand && (
                              <div className="demand-tag-row">
                                {req?.isPoliticalStance && (
                                  <span className="demand-tag" style={{ color: '#93c5fd', borderColor: '#2563eb' }}>
                                    议场与政治表态
                                  </span>
                                )}
                                {ch.hasCashReward && (
                                  <span className="demand-tag" style={{ color: '#86efac', borderColor: '#16a34a' }}>
                                    可获经费进项
                                  </span>
                                )}
                                {ch.hasCashPenalty && (
                                  <span className="demand-tag" style={{ color: '#fde68a', borderColor: '#d97706' }}>
                                    含额外资金拨付
                                  </span>
                                )}
                                {demand.professionalStaff > 0 && (
                                  <span className={`demand-tag ${shortK ? 'warn' : ''}`}>骨干 {demand.professionalStaff}</span>
                                )}
                                {demand.members > 0 && (
                                  <span className={`demand-tag ${shortM ? 'warn' : ''}`}>党员 {demand.members}</span>
                                )}
                                {demand.helpers > 0 && (
                                  <span className={`demand-tag ${shortH ? 'warn' : ''}`}>帮手 {demand.helpers}</span>
                                )}
                                <span
                                  className={`demand-tag ${shortCash ? 'warn' : ''}`}
                                  title={`总预估处置费 ${fmtYuan(fullCost)}（其中器材物料 ${fmtYuan(demand.fixedCost)} + 短期脱岗补助 ${fmtYuan(Math.max(0, fullCost - demand.fixedCost))}）`}
                                >
                                  预估总经费 {fmtYuan(fullCost)}
                                </span>
                                <span className="demand-tag">{demand.durationHours}h</span>
                                {hardShort ? (
                                  <span className="demand-tag warn">
                                    {[shortK ? '骨干' : '', shortM ? '党员' : '', shortH ? '帮手' : '', shortCash ? '现款' : '']
                                      .filter(Boolean)
                                      .join('/') || '兵力/现款'}不足将折损
                                  </span>
                                ) : needsWorklineShift ? (
                                  <span className="demand-tag" style={{ color: '#fde68a', borderColor: '#b45309' }}>选后临时借调常设线（下期归还）</span>
                                ) : null}
                              </div>
                            )}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        className={`choice-btn decline-choice-btn sev-${declinePreview.severity} ${isDeclined ? 'selected' : ''}`}
                        onClick={() => {
                          soundManager.play('select');
                          setExpandedDecidedIds((prev) => {
                            const next = new Set(prev);
                            next.delete(instKey);
                            return next;
                          });
                          onToggleDecline(instKey, ev.id);
                        }}
                      >
                        <div className="choice-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span>{isDeclined ? '☑ ' : '☐ '}暂不介入 / 观望</span>
                          <span className={`decline-risk-pill sev-${declinePreview.severity}`}>
                            {declinePreview.riskLabel}
                          </span>
                        </div>
                        <div className="choice-meta" style={{ marginBottom: 4 }}>
                          <span>{declinePreview.riskNote}</span>
                        </div>
                        <div className="demand-tag-row">
                          <span className="demand-tag">0骨干 · 0党员 · 0帮手 · 0 元</span>
                        </div>
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}

        {allDecided && (
          <div
            className="inset-panel"
            style={{
              marginTop: 8,
              background: 'rgba(22, 101, 52, 0.25)',
              borderColor: '#4ade80',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: '#bbf7d0' }}>
              ✓ 本期急件已全部批示完毕
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {onGoToTasks && (
                <button
                  type="button"
                  className="retro-btn small primary"
                  onClick={() => {
                    soundManager.play('click');
                    onGoToTasks();
                  }}
                >
                  下一步：核定工作线部署 ▶
                </button>
              )}
              {onGoToPress && (
                <button
                  type="button"
                  className="retro-btn small amber"
                  onClick={() => {
                    soundManager.play('click');
                    onGoToPress();
                  }}
                >
                  签发本期报刊头版 ▶
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
