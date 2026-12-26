import React, { useState } from 'react';
import type { CountryArchetypeId, CountryTemplate } from '@data/schema/data_contract';
import { TerminalIcon } from '@client/components/RetroIcons';
import { RecordFiles } from '../saveRecords';
import { soundManager } from '@client/audio/soundManager';

interface BootAndBriefingProps {
  countries: CountryTemplate[];
  hasSavedGame: boolean;
  onStartGame: (countryId: CountryArchetypeId, seed: number) => void;
  onResumeSaved: () => void;
  onImport: (file: File) => void;
  onExportOriginal?: () => void;
  recordError: string;
}

export const BootAndBriefing: React.FC<BootAndBriefingProps> = ({
  countries,
  hasSavedGame,
  onStartGame,
  onResumeSaved,
  onImport,
  onExportOriginal,
  recordError,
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
                火种值班终端
              </span>
            </div>
            <p style={{ margin: 0, color: '#a8b7c7', maxWidth: 760, lineHeight: 1.65 }}>
              待签急件与态势简报已送达。请先核对基层来信和收支总账，再按以下顺序交班。
              <strong>批急件 → 核定工作线 → 签发党报头版 → 推进局势</strong>。武装起义夺权之后，仍须守住二十四个月的无产阶级专政巩固期。
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
            {hasSavedGame && (
              <button
                type="button"
                className="retro-btn amber"
                data-sfx="none"
                onClick={onResumeSaved}
              >
                载入上次值班记录
              </button>
            )}
            <RecordFiles onImport={onImport} onExport={onExportOriginal} original={!!recordError} />
            {recordError && <div role="alert" className="record-error">{recordError}</div>}
          </div>
        </div>

        <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 700, color: '#e2e8f0', fontSize: 14 }}>
            调阅国家情报档案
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
                      首次值班建议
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
                  ▶ 打开卷宗 · 开始值班
                </button>
                <span style={{ fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
                  每次交班后尝试在本机保存，请定期导出副本。
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
