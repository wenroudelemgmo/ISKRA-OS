import React, { useState } from 'react';
import type { CountryArchetypeId, CountryTemplate } from '@data/schema/data_contract';
import { TerminalIcon, LockIcon } from '@client/components/RetroIcons';
import { soundManager } from '@client/audio/soundManager';

interface BootAndBriefingProps {
  countries: CountryTemplate[];
  hasSavedGame: boolean;
  onStartGame: (countryId: CountryArchetypeId, seed: number) => void;
  onResumeSaved: () => void;
}

export const BootAndBriefing: React.FC<BootAndBriefingProps> = ({
  countries,
  hasSavedGame,
  onStartGame,
  onResumeSaved,
}) => {
  const defaultCountry = countries.find((c) => c.mvpRecommended)?.id ?? countries[0]?.id ?? 'middle_income_semi_periphery';
  const [selectedId, setSelectedId] = useState<CountryArchetypeId>(defaultCountry);
  const [seedInput, setSeedInput] = useState<string>('19172026');

  const selected = countries.find((c) => c.id === selectedId) ?? countries[0];

  const handleLaunch = () => {
    soundManager.play('confirm');
    const parsed = parseInt(seedInput, 10);
    const finalSeed = Number.isFinite(parsed) ? parsed : Math.floor(Date.now() % 10000000);
    onStartGame(selectedId, finalSeed);
  };

  return (
    <div className="boot-screen">
      <div className="boot-container">
        <div className="boot-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
              <TerminalIcon size={22} />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 19, fontWeight: 700, color: '#4ade80' }}>
                火种终端 // ISKRA-OS
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  padding: '2px 7px',
                  background: '#1e293b',
                  border: '1px solid #475569',
                  color: '#cbd5e1',
                }}
              >
                现代多变量政治推演终端
              </span>
            </div>
            <p style={{ margin: 0, color: '#a8b7c7', maxWidth: 760, lineHeight: 1.65 }}>
              你坐镇政党中枢，面对真假参半的基层密报、自动核算的财务账本、议会法案博弈与统治阶级主动反扑。工作线排班自动沿用、底层态势精密联动——你的操作极其简洁：<strong>批急件 → 核定工作线 → 签发党报头版 → 推进局势</strong>。推翻旧内阁只是中场，打赢交接之夜并熬过 24 个月保供巩固才算稳住新天。
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
            {hasSavedGame && (
              <button
                type="button"
                className="retro-btn amber"
                onClick={() => {
                  soundManager.play('confirm');
                  onResumeSaved();
                }}
              >
                <LockIcon size={13} /> 恢复上次加密存档
              </button>
            )}
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#748596' }}>
              四幕变速：按季 → 按月 → 3日 → 6小时攻坚 → 按月巩固
            </div>
          </div>
        </div>

        <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 700, color: '#e2e8f0', fontSize: 14 }}>
            选择国家情报档案（不同现代国情决定主力阶层、经济危机路径与核心陷阱）
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 12 }}>
            <span style={{ color: '#94a3b8' }}>卷宗编号:</span>
            <input
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              style={{
                width: 110,
                padding: '3px 6px',
                background: '#0d1216',
                border: '1px solid #475569',
                color: '#e2e8f0',
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
              }}
            />
            <button
              type="button"
              className="retro-btn small"
              onClick={() => {
                soundManager.play('tick');
                setSeedInput(String(Math.floor(100000 + Math.random() * 9000000)));
              }}
            >
              重编号
            </button>
          </div>
        </div>

        <div className="country-grid">
          {countries.map((c) => {
            const isSel = c.id === selectedId;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                className={`country-card ${isSel ? 'selected' : ''}`}
                onClick={() => {
                  soundManager.play('select');
                  setSelectedId(c.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    soundManager.play('select');
                    setSelectedId(c.id);
                  }
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: isSel ? '#4ade80' : '#f1f5f9' }}>
                    {c.codeName}
                  </span>
                  {c.mvpRecommended && (
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10.5,
                        padding: '1px 6px',
                        background: 'rgba(74, 222, 128, 0.18)',
                        border: '1px solid #4ade80',
                        color: '#86efac',
                      }}
                    >
                      新手推荐
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: '#f59e0b', marginBottom: 6 }}>{c.archetypeLabel}</div>
                <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.55 }}>{c.difficultyNote}</div>
              </div>
            );
          })}
        </div>

        {selected && (
          <div className="inset-panel" style={{ padding: '14px 16px', marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 280 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginBottom: 6 }}>
                  机密国情简报 —— {selected.codeName}（{selected.archetypeLabel}）
                </div>
                <p style={{ margin: '0 0 10px 0', color: '#cbd5e1', lineHeight: 1.7 }}>{selected.briefing}</p>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontFamily: 'var(--font-mono)', fontSize: 12, color: '#94a3b8' }}>
                  {(() => {
                    const startCentral = Math.max(4, Math.min(6, selected.initialResources.cadres));
                    return (
                      <span>
                        脱产骨干:{' '}
                        <strong style={{ color: '#4ade80' }}>
                          {startCentral + selected.initialOrg.localStaff}
                        </strong>
                        （中央 {startCentral} + 地方 {selected.initialOrg.localStaff}）
                      </span>
                    );
                  })()}
                  <span>
                    在册党员: <strong style={{ color: '#60a5fa' }}>{selected.initialOrg.members}</strong>
                  </span>
                  <span>
                    外围帮手: <strong style={{ color: '#e2e8f0' }}>{selected.initialOrg.helpers}</strong>
                  </span>
                  <span>
                    启动现款: <strong style={{ color: '#f59e0b' }}>{selected.initialOrg.startingCash.toLocaleString('zh-CN')} 元</strong>
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, justifyContent: 'center' }}>
                <button
                  type="button"
                  className="retro-btn primary"
                  style={{ padding: '10px 24px', fontSize: 14 }}
                  onClick={handleLaunch}
                >
                  ▶ 接入加密终端 · 启动推演
                </button>
                <span style={{ fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
                  简洁四步：批急件 → 核定工作线 → 签发报刊 → 推进局势
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
