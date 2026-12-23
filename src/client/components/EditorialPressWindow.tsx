import React, { useMemo, useState } from 'react';
import type {
  ClientViewModel,
  EditorialKind,
  EditorialStage,
  EditorialTopicId,
  PressChannelId,
  SimulationStage,
} from '@data/schema/data_contract';
import { EDITORIAL_KIND_LABELS, TOPIC_PROFILE } from '@engine/index';
import editorialData from '@data/narrative/editorial_issues.json';
import { soundManager } from '@client/audio/soundManager';

interface EditorialDraftLike {
  id: EditorialTopicId;
  stage: EditorialStage;
  kind: EditorialKind;
  eraLabel: string;
  situationTag: string;
  name: string;
  targetCounter: string;
  dynamicHint: string;
  headline: string;
  subhead: string;
  leadBody: string;
  regimeCounterSpin: string;
  recommended: boolean;
  recentlyPublished: boolean;
  inPrimarySlate: boolean;
}

interface EditorialPressWindowProps {
  view: ClientViewModel;
  selectedTopic: EditorialTopicId;
  selectedChannel: PressChannelId;
  pressConfirmedThisTurn: boolean;
  onChangeTopic: (topic: EditorialTopicId) => void;
  onChangeChannel: (ch: PressChannelId) => void;
  onConfirmPress: () => void;
  onConfirmAndClose?: () => void;
}

type RawTopicRow = {
  id: EditorialTopicId;
  stage?: EditorialStage;
  kind?: EditorialKind;
  windowActs?: SimulationStage[];
  name: string;
  targetCounter: string;
  dynamicHint?: string;
  headline: string;
  subhead: string;
  leadBody: string;
  regimeCounterSpin: string;
  variants?: Array<{ headline: string; subhead: string; leadBody: string; regimeCounterSpin?: string }>;
};

const ALL_TOPICS = Object.values(editorialData.topics) as RawTopicRow[];

const CHANNELS: Array<{
  id: PressChannelId;
  label: string;
  desc: string;
}> = [
  { id: 'encrypted_mirror', label: '加密暗网镜像站', desc: '依赖地下加密网分发，防查封、保骨干，扩散稳健。' },
  { id: 'factory_pamphlet', label: '蓝牙离线包 / 厂区内网', desc: '依托枢纽工厂与班组离线转发，穿透厂区与营区，拉动工人组织最强。' },
  { id: 'legal_tech_shell', label: '合法科普 / 财报拆解壳号', desc: '借合法公域阵地快速扩外围与流量，但会额外累积合法包袱且易遭封禁。' },
];

const STAGE_ERA_LABEL: Record<SimulationStage, string> = {
  act1: '第一幕 · 建网启蒙',
  act2: '第二幕 · 议会与危机交锋',
  act3a: '第三幕A · 决断前夜',
  act3b: '第三幕B · 交接号外',
  act4: '第四幕 · 建设与监督',
};

export const EditorialPressWindow: React.FC<EditorialPressWindowProps> = ({
  view,
  selectedTopic,
  selectedChannel,
  pressConfirmedThisTurn,
  onChangeTopic,
  onChangeChannel,
  onConfirmPress,
  onConfirmAndClose,
}) => {
  const [showArchive, setShowArchive] = useState(false);
  const [showAllBacklog, setShowAllBacklog] = useState(false);

  const currentStage: EditorialStage =
    view.phase === 2 ? 'p2' : view.stage === 'act3b' ? 'uprising' : 'p1';
  const simStage: SimulationStage =
    view.stage ?? (view.phase === 2 ? 'act4' : view.act === 3 ? 'act3a' : view.act === 2 ? 'act2' : 'act1');
  const masthead =
    view.pressMasthead ??
    (currentStage === 'p2' ? '《新火种报》' : currentStage === 'uprising' ? '《火种号外》' : '《火种快报》');
  const recommended = view.recommendedEditorialTopics ?? [];
  const latest = view.latestEditorial ?? null;
  const archive = view.editorialArchive ?? [];
  const channelStatuses = view.pressChannelStatus ?? [];

  const sealedChannels = channelStatuses.filter((c) => c.sealed);
  const selectedChannelStatus = channelStatuses.find((c) => c.channel === selectedChannel);
  const canPublish = view.canPublishEditorial !== false;

  // 优先读取引擎动态生成的本期形势选题单（含阶段门控、冷却轮换与随期演进的多版标题）
  const drafts: EditorialDraftLike[] = useMemo(() => {
    const fromEngine = (view as ClientViewModel & { editorialDrafts?: EditorialDraftLike[] }).editorialDrafts;
    if (fromEngine && fromEngine.length > 0) return fromEngine;

    const recentIds = new Set(archive.slice(-4).map((a) => a.topicId));
    const countMap = new Map<string, number>();
    for (const item of archive) countMap.set(item.topicId, (countMap.get(item.topicId) ?? 0) + 1);

    const eligible = ALL_TOPICS.filter((t) => {
      if (TOPIC_PROFILE[t.id]?.stage !== currentStage) return false;
      if (t.windowActs && t.windowActs.length > 0) return t.windowActs.includes(simStage);
      return true;
    });

    const sorted = [...eligible].sort((a, b) => {
      const aRec = recommended.indexOf(a.id);
      const bRec = recommended.indexOf(b.id);
      const aScore = (aRec >= 0 ? 100 - aRec * 10 : 0) - (recentIds.has(a.id) ? 60 : 0);
      const bScore = (bRec >= 0 ? 100 - bRec * 10 : 0) - (recentIds.has(b.id) ? 60 : 0);
      return bScore - aScore;
    });

    const primaryCount = currentStage === 'uprising' ? 4 : 6;
    return sorted.map((t, idx) => {
      const times = countMap.get(t.id) ?? 0;
      const variant = times > 0 && t.variants && t.variants.length > 0
        ? t.variants[(times - 1) % t.variants.length]
        : null;
      return {
        id: t.id,
        stage: currentStage,
        kind: TOPIC_PROFILE[t.id]?.kind ?? t.kind ?? 'exposure',
        eraLabel: STAGE_ERA_LABEL[simStage],
        situationTag: recommended.includes(t.id)
          ? '紧扣本期主矛盾'
          : recentIds.has(t.id)
            ? '近期已刊·建议换题'
            : '本阶段形势备选',
        name: t.name,
        targetCounter: t.targetCounter,
        dynamicHint: t.dynamicHint ?? t.targetCounter,
        headline: variant?.headline ?? t.headline,
        subhead: variant?.subhead ?? t.subhead,
        leadBody: variant?.leadBody ?? t.leadBody,
        regimeCounterSpin: variant?.regimeCounterSpin ?? t.regimeCounterSpin,
        recommended: recommended.includes(t.id),
        recentlyPublished: recentIds.has(t.id),
        inPrimarySlate: idx < primaryCount || recommended.includes(t.id),
      };
    });
  }, [view, archive, currentStage, simStage, recommended]);

  const primaryDrafts = drafts.filter((d) => d.inPrimarySlate);
  const backlogDrafts = drafts.filter((d) => !d.inPrimarySlate);
  const displayedDrafts = showAllBacklog ? drafts : primaryDrafts;

  const activeTopicId = drafts.some((d) => d.id === selectedTopic)
    ? selectedTopic
    : primaryDrafts[0]?.id ?? drafts[0]?.id ?? selectedTopic;
  const preview = drafts.find((d) => d.id === activeTopicId) ?? drafts[0];

  const motto =
    currentStage === 'p2'
      ? '“少谈些空头政治，多报道新生活建设与全民公开核算”'
      : currentStage === 'uprising'
        ? '“全城轮值保供、击穿谣言，把一切实权交到代表委员会手里”'
        : '“报纸不仅是集体的宣传员和集体的鼓动员，而且是集体的组织者”';

  return (
    <div className="win-pane-shell">
      {/* 顶部固定报头、阶段标识、一键签发与导航栏 */}
      <div className="win-pinned-header">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <strong
              style={{
                fontSize: 14,
                color: currentStage === 'uprising' ? '#fca5a5' : currentStage === 'p2' ? '#86efac' : '#fde68a',
              }}
            >
              {masthead} 编辑部
            </strong>
            <span className="press-kind-pill">{STAGE_ERA_LABEL[simStage]}</span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>本期形势池 {primaryDrafts.length} 题</span>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={!canPublish}
              className={`retro-btn small ${pressConfirmedThisTurn ? 'active-toggle' : selectedChannelStatus?.sealed ? 'amber' : 'primary'}`}
              style={!canPublish ? { opacity: 0.45 } : undefined}
              title={!canPublish ? '编辑工作线缺少有效人力/预算或尚在刊期间隔内，本期无法付印' : selectedChannelStatus?.sealed ? '当前所选渠道已遭查封，建议先改走加密暗网镜像站再签发' : '签发本期头版稿件；不会自动推进周期，推进请点击主栏推进局势按钮'}
              onClick={() => {
                soundManager.play('pressPublish');
                if (onConfirmAndClose) onConfirmAndClose();
                else onConfirmPress();
              }}
            >
              {!canPublish
                ? '本期暂不可付印'
                : selectedChannelStatus?.sealed
                  ? '⚠ 渠道遭查封·仍要签发'
                  : pressConfirmedThisTurn
                    ? '✓ 本期已签发·关闭返回'
                    : '✓ 签发头版并返回 ▶'}
            </button>
          </div>
        </div>

        <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 5 }}>{motto}</div>

        <div className="tab-bar" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 'none' }}>
          <button
            type="button"
            className={`tab-btn ${!showArchive ? 'active' : ''}`}
            onClick={() => {
              soundManager.play('tick');
              setShowArchive(false);
            }}
          >
            本期动态头版选题与发行
          </button>
          <button
            type="button"
            className={`tab-btn ${showArchive ? 'active' : ''}`}
            onClick={() => {
              soundManager.play('tick');
              setShowArchive(true);
            }}
          >
            已刊发合订本 ({archive.length})
          </button>
        </div>
      </div>

      {/* 下方独立滚动内容 */}
      <div className="win-scroll-area">
        {!showArchive ? (
          <div>
            {!canPublish && (
              <div className="press-seal-banner" style={{ borderColor: '#f59e0b', color: '#fde68a', background: 'rgba(120, 53, 15, 0.35)' }}>
                ⚠ 本期无法付印：请确认「{currentStage === 'p2' ? '技术专家监督 / 情报核实' : '全面政治揭露'}」工作线已配足实付人手，或等待当前刊期间隔到期。
              </div>
            )}

            {sealedChannels.length > 0 && (
              <div className="press-seal-banner">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>
                    <strong>⚠ 统治阶级查封警报：</strong>
                    {sealedChannels
                      .map((sc) => {
                        const label = CHANNELS.find((x) => x.id === sc.channel)?.label ?? sc.channel;
                        return `${label}（${sc.sealNote}）`;
                      })
                      .join('；')}
                  </span>
                  {selectedChannelStatus?.sealed && (
                    <button
                      type="button"
                      className="retro-btn small amber"
                      onClick={() => {
                        soundManager.play('switch');
                        onChangeChannel('encrypted_mirror');
                      }}
                    >
                      立刻改走加密暗网镜像站
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 首屏直览：本期拟刊头版样稿（无需滚动到底即可直接拍板） */}
            {preview && (
              <div className="inset-panel" style={{ marginBottom: 10, background: '#0e1216', borderColor: pressConfirmedThisTurn ? '#4ade80' : '#f59e0b' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: '#fde68a', fontFamily: 'var(--font-mono)' }}>
                    本期头版样稿 // {preview.eraLabel} · {preview.situationTag}
                  </span>
                  <span style={{ fontSize: 10.5, color: selectedChannelStatus?.sealed ? '#fca5a5' : '#93c5fd' }}>
                    当前渠道：{CHANNELS.find((c) => c.id === selectedChannel)?.label ?? selectedChannel}
                    {selectedChannelStatus?.sealed ? '（已查封！）' : ''}
                  </span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#fef3c7', marginBottom: 3 }}>
                  {preview.headline}
                </div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{preview.subhead}</div>
                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.6, marginBottom: 6 }}>{preview.leadBody}</div>
                <div style={{ fontSize: 11, color: '#fca5a5', borderLeft: '2px solid #991b1b', paddingLeft: 7 }}>
                  预计敌方反宣传：{preview.regimeCounterSpin}
                </div>
              </div>
            )}

            <div className="inset-panel" style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#f1f5f9' }}>
                  一、切换本期形势选题（随阶段推进、敌情反扑与议会交锋动态轮换）
                </div>
                {backlogDrafts.length > 0 && (
                  <button
                    type="button"
                    className="retro-btn small"
                    onClick={() => {
                      soundManager.play('click');
                      setShowAllBacklog((v) => !v);
                    }}
                  >
                    {showAllBacklog ? '仅看本期形势推荐单' : `展开本阶段备选题库 (+${backlogDrafts.length})`}
                  </button>
                )}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                每期会自动切出契合现阶段形势的新标题；重复刊发近期旧题将导致传播折损。请同时保证「{currentStage === 'p2' ? '技术专家监督 / 情报核实' : '全面政治揭露'}」工作线有人手。
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))', gap: 6 }}>
                {displayedDrafts.map((t) => {
                  const isSel = t.id === activeTopicId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`choice-btn ${isSel ? 'selected' : ''}`}
                      style={{ marginBottom: 0, padding: '6px 8px', opacity: t.recentlyPublished && !isSel ? 0.72 : 1 }}
                      onClick={() => {
                        soundManager.play('select');
                        onChangeTopic(t.id);
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                        <span style={{ fontWeight: 700, fontSize: 12, color: isSel ? '#86efac' : '#f1f5f9' }}>
                          {t.recommended ? '★ ' : ''}
                          {t.name}
                        </span>
                        <span className={`press-kind-pill ${t.kind}`}>
                          {EDITORIAL_KIND_LABELS[t.kind]}
                        </span>
                      </div>
                      {(() => {
                        const isBackToBack = latest?.topicId === t.id;
                        return (
                          <div style={{ fontSize: 10.5, color: isBackToBack ? '#fca5a5' : t.recommended ? '#fde68a' : '#93c5fd', marginBottom: 2 }}>
                            {isBackToBack ? '[连续同题·传播折损] ' : t.recentlyPublished ? '[近期已刊] ' : t.recommended ? '[本期热点推荐] ' : ''}
                            {t.dynamicHint || t.situationTag}
                          </div>
                        );
                      })()}
                      <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
                        {t.targetCounter}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="inset-panel" style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 12, color: '#f1f5f9', marginBottom: 6 }}>
                二、发行与地方读报回执渠道
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {CHANNELS.map((ch) => {
                  const status = channelStatuses.find((x) => x.channel === ch.id);
                  const isSealed = Boolean(status?.sealed);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className={`choice-btn ${selectedChannel === ch.id ? 'selected' : ''}`}
                      style={{
                        marginBottom: 0,
                        padding: '6px 8px',
                        borderColor: isSealed ? '#ef4444' : undefined,
                      }}
                      onClick={() => {
                        soundManager.play('switch');
                        onChangeChannel(ch.id);
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontWeight: 700, fontSize: 12 }}>{ch.label}</span>
                        {isSealed && (
                          <span style={{ fontSize: 10, color: '#fca5a5', fontFamily: 'var(--font-mono)' }}>已查封</span>
                        )}
                      </div>
                      <div style={{ fontSize: 10.5, color: isSealed ? '#fca5a5' : '#94a3b8', marginTop: 2 }}>
                        {isSealed ? status?.sealNote : ch.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {latest && (
              <div
                className="inset-panel"
                style={{
                  background: '#141210',
                  borderColor: '#78350f',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: '#fbbf24', marginBottom: 3 }}>
                  <span>上期已刊 · 第 {latest.issueNumber} 期（第 {latest.turn} 周期）</span>
                  <span style={{ color: '#86efac' }}>实际反响：{latest.impactNote}</span>
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fef3c7' }}>
                  {latest.headline}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            {archive.length === 0 ? (
              <div className="inset-panel" style={{ textAlign: 'center', color: '#748596', padding: 20 }}>
                尚未刊发首期 {masthead}，为编辑部对应工作线安排人手并签发后，推进周期将自动收录于此。
              </div>
            ) : (
              [...archive].reverse().map((item) => (
                <div key={item.issueNumber} className="report-card sev-info" style={{ borderLeftColor: '#f59e0b' }}>
                  <div className="report-meta">
                    <span>第 {item.issueNumber} 期 · 第 {item.turn} 周期</span>
                    {item.kind && (
                      <span className={`press-kind-pill ${item.kind}`}>{EDITORIAL_KIND_LABELS[item.kind]}</span>
                    )}
                  </div>
                  <div className="report-title">{item.headline}</div>
                  <div className="report-body">{item.leadBody}</div>
                  <div style={{ fontSize: 11.5, color: '#86efac', marginTop: 5 }}>{item.impactNote}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
