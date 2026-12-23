import React from 'react';
import type { PostGameDebrief, TurnHistoryPoint } from '@data/schema/data_contract';
import { soundManager } from '@client/audio/soundManager';

interface PostGameDebriefModalProps {
  debrief: PostGameDebrief;
  countryName: string;
  onRestartSame: () => void;
  onBackToMenu: () => void;
}

const CHART_SERIES: Array<{ key: keyof TurnHistoryPoint; label: string; color: string }> = [
  { key: 'economicCrisis', label: '经济危机', color: '#f59e0b' },
  { key: 'spontaneity', label: '群众自发', color: '#fb923c' },
  { key: 'consciousness', label: '群众自觉', color: '#4ade80' },
  { key: 'fatigue', label: '群众疲惫', color: '#94a3b8' },
  { key: 'partyPurity', label: '党内纯洁', color: '#60a5fa' },
  { key: 'effectiveOrgPower', label: '有效组织力', color: '#c084fc' },
  { key: 'enemyPanicUnity', label: '敌方抱团', color: '#f87171' },
];

const CAUSAL_CATEGORY_LABELS: Record<string, string> = {
  event: '急件',
  finance: '财务',
  security: '敌情',
  climax: '交接',
  cadre: '骨干',
  faction: '政党',
  stage: '阶段',
  uprising: '决断',
};

const VERDICT_META: Record<
  PostGameDebrief['causalAutopsy'][number]['verdict'],
  { label: string; color: string; bg: string }
> = {
  decisive_asset: { label: '决定性优势', color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)' },
  fatal_drag: { label: '重大损失', color: '#f87171', bg: 'rgba(248, 113, 113, 0.14)' },
  turning_point: { label: '关键转折', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
};

const levels = ['低', '较低', '中等', '较高', '高'];
const band = (n: number) => Math.min(4, Math.max(0, Math.floor(n / 20)));
const reading = (n: number) => levels[band(n)];

const HistoryCurveChart: React.FC<{ history: TurnHistoryPoint[] }> = ({ history }) => {
  if (history.length < 2) {
    return (
      <div className="inset-panel" style={{ color: '#94a3b8', fontSize: 12 }}>
        尚无连续两期的记录。
      </div>
    );
  }

  const width = 920;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const maxIdx = Math.max(1, history.length - 1);

  const toX = (idx: number) => padL + (idx / maxIdx) * innerW;
  const toY = (level: number) => padT + innerH - (level / 4) * innerH;

  return (
    <div className="inset-panel" style={{ padding: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <span style={{ fontWeight: 700, fontSize: 12.5, color: '#e2e8f0' }}>
          历期形势对照（共 {history.length} 期）
        </span>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11 }}>
          {CHART_SERIES.map((s) => (
            <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#cbd5e1' }}>
              <span style={{ width: 10, height: 3, background: s.color, display: 'inline-block' }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {levels.map((label, v) => {
          const y = toY(v);
          return (
            <g key={v}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#23303d" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b" fontFamily="monospace">
                {label}
              </text>
            </g>
          );
        })}

        {CHART_SERIES.map((s) => {
          const pts = history
            .map((h, i) => `${toX(i).toFixed(1)},${toY(band(Number(h[s.key] ?? 0))).toFixed(1)}`)
            .join(' ');
          return (
            <polyline
              key={s.key}
              fill="none"
              stroke={s.color}
              strokeWidth="1.9"
              strokeLinejoin="round"
              points={pts}
            />
          );
        })}

        {history.map((h, i) => {
          const step = Math.max(1, Math.ceil(history.length / 16));
          if (i % step !== 0 && i !== history.length - 1) return null;
          return (
            <text
              key={`${h.turn}-${i}`}
              x={toX(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize="10"
              fill="#64748b"
              fontFamily="monospace"
            >
              {h.turn}期
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export const PostGameDebriefModal: React.FC<PostGameDebriefModalProps> = ({
  debrief,
  countryName,
  onRestartSame,
  onBackToMenu,
}) => {
  const isWin = debrief.endingId === 'total_victory';
  const m = debrief.declassifiedMetrics;
  const totalDays = debrief.elapsedHours !== undefined ? Math.round(debrief.elapsedHours / 24) : null;
  const causalList = debrief.causalRecords ?? debrief.causalHistory ?? [];

  return (
    <div className="modal-backdrop">
      <div className="debrief-modal">
        <header
          className="os-window-titlebar"
          style={{
            cursor: 'default',
            background: isWin
              ? 'linear-gradient(90deg, #14532d, #0f291c)'
              : 'linear-gradient(90deg, #6b1f26, #311014)',
          }}
        >
          <div className="os-window-title">
            <span>党史档案馆 · 值班总账</span>
            <span className="os-window-subtitle">
              {countryName} · 共历 {debrief.turnsPlayed} 期
              {totalDays !== null ? `（约 ${totalDays} 日）` : ''} · {isWin ? '巩固期届满' : '值班结束'}
            </span>
          </div>
        </header>

        <div className="debrief-body scroll-pane">
          <div
            style={{
              padding: '12px 14px',
              background: isWin ? '#0f1f18' : '#1f1315',
              border: `1px solid ${isWin ? '#22c55e' : '#ef4444'}`,
              marginBottom: 14,
            }}
          >
            <h2 style={{ margin: '0 0 4px 0', fontSize: 19, color: isWin ? '#4ade80' : '#fca5a5' }}>
              {debrief.title}
            </h2>
            <div style={{ fontSize: 13, color: '#fbbf24', marginBottom: 8 }}>{debrief.subtitle}</div>
            <p style={{ margin: 0, color: '#e2e8f0', lineHeight: 1.72, fontSize: 13.5 }}>{debrief.epilogue}</p>
          </div>

          <h3 style={{ margin: '0 0 8px 0', fontSize: 14, color: '#f1f5f9' }}>
            一、转折前后的三份记录
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
            {debrief.causalAutopsy.map((item, idx) => {
              const vm = VERDICT_META[item.verdict];
              return (
                <div
                  key={idx}
                  style={{
                    background: vm.bg,
                    border: `1px solid ${vm.color}`,
                    padding: '8px 11px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                    <strong style={{ color: '#f8fafc', fontSize: 13 }}>{item.factor}</strong>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: vm.color }}>{vm.label}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#dbe4ee', lineHeight: 1.6 }}>{item.explanation}</div>
                </div>
              );
            })}
          </div>

          <h3 style={{ margin: '0 0 6px 0', fontSize: 14, color: '#f1f5f9' }}>
            二、归档时的形势判断
          </h3>
          <div className="metric-chip-grid">
            {[
              { k: '经济危机', v: reading(m.economicCrisis) },
              { k: '资本利润', v: m.profitRate < 0.1 ? '低迷' : m.profitRate < 0.2 ? '平稳' : '丰厚' },
              { k: '群众自发性', v: reading(m.spontaneity) },
              { k: '群众自觉性', v: reading(m.consciousness) },
              { k: '群众疲惫', v: reading(m.fatigue) },
              { k: '党内纯洁', v: reading(m.partyPurity) },
              { k: '党内团结', v: reading(m.partyUnity) },
              { k: '组织动员', v: reading(m.effectiveOrgPower) },
              { k: '街头失控风险', v: reading(m.undisciplinedRiotRisk) },
              { k: '内部泄密风险', v: reading(m.leakBetrayalRisk) },
              { k: '国际工人声援', v: reading(m.internationalProletariatSupport) },
              ...(m.cityMaintenance !== null
                ? [
                    { k: '接管后·城市维持', v: reading(m.cityMaintenance) },
                    { k: '接管后·专家可用', v: reading(m.specialistUsability ?? 0) },
                    { k: '接管后·干部腐化', v: reading(m.cadreCorruption ?? 0) },
                  ]
                : []),
            ].map((chip) => (
              <div key={chip.k} className="metric-chip">
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{chip.k}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>
                  {chip.v}
                </div>
              </div>
            ))}
          </div>

          <h3 style={{ margin: '14px 0 8px 0', fontSize: 14, color: '#f1f5f9' }}>三、形势变迁</h3>
          <HistoryCurveChart history={debrief.history} />
          {debrief.history.some(h => h.cash != null || h.members != null) && (
            <details className="inset-panel" style={{ marginTop: 8 }}>
              <summary>各期结余与人手（旧卷缺项以横线标明）</summary>
              <div className="scroll-pane" style={{ maxHeight: 185, overflow: 'auto' }}>
                <table style={{ width: '100%', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                  <thead><tr><th>期数</th><th>现金（元）</th><th>中央在岗</th><th>在册党员</th><th>帮手</th></tr></thead>
                  <tbody>{debrief.history.map(h => <tr key={h.turn}>
                    <td>{h.turn}</td><td>{h.cash?.toLocaleString('zh-CN') ?? '—'}</td>
                    <td>{h.centralActive ?? '—'}</td><td>{h.members ?? '—'}</td><td>{h.helpers ?? '—'}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </details>
          )}

          {debrief.chronicle && debrief.chronicle.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: 14, color: '#f1f5f9' }}>四、历期大事记</h3>
              <div className="inset-panel" style={{ maxHeight: 180, overflowY: 'auto' }}>
                {debrief.chronicle.map((entry, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      gap: 10,
                      padding: '4px 0',
                      borderBottom: '1px solid #1d2630',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24', whiteSpace: 'nowrap' }}>
                      [第{entry.turn}期]
                    </span>
                    <span style={{ color: '#dbe4ee' }}>{entry.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {causalList.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: 14, color: '#f1f5f9' }}>五、值班摘录（最近 {Math.min(25, causalList.length)} 条）</h3>
              <div className="inset-panel" style={{ maxHeight: 180, overflowY: 'auto' }}>
                {causalList.slice(-25).reverse().map((rec) => (
                  <div
                    key={rec.id}
                    style={{
                      display: 'flex',
                      gap: 10,
                      padding: '4px 0',
                      borderBottom: '1px solid #1d2630',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-mono)', color: '#93c5fd', whiteSpace: 'nowrap' }}>
                      [第{Math.floor(rec.occurredAtHour / 24) + 1}日 · {CAUSAL_CATEGORY_LABELS[rec.category] ?? rec.category}]
                    </span>
                    <span style={{ color: '#cbd5e1' }}>{rec.summary}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="retro-btn"
              onClick={() => {
                soundManager.play('click');
                onBackToMenu();
              }}
            >
              返回选卷处
            </button>
            <button
              type="button"
              className="retro-btn primary"
              onClick={() => {
                soundManager.play('confirm');
                onRestartSame();
              }}
            >
              ↺ 另开新卷
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
