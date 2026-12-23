import React, { useEffect, useMemo, useState } from 'react';
import type {
  CadreDirective,
  CountryArchetypeId,
  EditorialStage,
  SimulationStage,
  SimulationState,
  TurnOrders,
  WorklineAllocation,
  WorklineId,
} from '@data/schema/data_contract';
import {
  TOPIC_PROFILE,
  WORKLINE_META,
  buildClientView,
  compressAllocations,
  createDefaultOrders,
  createInitialState,
  formatTimeStep,
  isEditorialTopicEligible,
  listCountries,
  pressAgenda,
  serializeState,
  stepTurn,
} from '@engine/index';
import type { ClientViewModel, V4State } from '@data/schema/data_contract';
import { BootAndBriefing } from '@client/components/BootAndBriefing';
import { DesktopShell } from '@client/components/DesktopShell';
import { soundManager } from '@client/audio/soundManager';

import { confirmImport, exportRecord, inspectRecord, readRecord, saveRecord, type SaveResult } from './saveRecords';

const ALL_WORKLINES: WorklineId[] = [
  'political_exposure',
  'economic_agitation',
  'underground_network',
  'legal_platform',
  'hub_factory_cells',
  'rural_outreach',
  'military_infiltration',
  'peripheral_mutual_aid',
  'intel_audit_discipline',
  'interparty_diplomacy',
  'specialist_oversight',
  'city_supply_defense',
];

const STAGE_TRANSITION_NOTICE: Record<SimulationStage, string> = {
  act1: '地下筑网与国情摸底',
  act2: '局势升温 · 危机发酵，多方角逐',
  act3a: '决断在即 · 留意军警与联络安全',
  act3b: '交接之夜 · 逐班核对回报',
  act4: '权力移交完成 · 进入二十四个月保供巩固期',
};

function emptyAllocations(): Record<WorklineId, WorklineAllocation> {
  const out = {} as Record<WorklineId, WorklineAllocation>;
  for (const id of ALL_WORKLINES) {
    out[id] = { cadreAssigned: false, members: 0, helpers: 0, localStaff: 0 };
  }
  return out;
}

// 统一单一数据源：支持单条工作线派驻多名具名职业革命家，严保一人不同时兼占两条工作线。
function syncNamedCadreOrders(state: SimulationState, raw: TurnOrders): TurnOrders {
  const retiringIds = new Set(
    (raw.cadreDirectives ?? [])
      .filter((d) => d.action === 'protect_hide' || d.action === 'expel_cadre')
      .map((d) => d.cadreId),
  );
  const eligible = (state.cadreRoster ?? []).filter(
    (c) => c.status === 'active' && !retiringIds.has(c.id),
  );
  const eligibleIds = new Set(eligible.map((c) => c.id));
  const usedCadres = new Set<string>();
  const finalTeams: Partial<Record<WorklineId, string[]>> = {};
  const finalAssignments: Partial<Record<WorklineId, string | null>> = {};
  const nextAllocations = { ...raw.allocations };

  for (const wl of ALL_WORKLINES) {
    if (WORKLINE_META[wl].phase > state.phase) {
      nextAllocations[wl] = { cadreAssigned: false, members: 0, helpers: 0, localStaff: 0 };
      finalTeams[wl] = [];
      finalAssignments[wl] = null;
      continue;
    }
    const rawList = raw.cadreTeamAssignments?.[wl];
    const seedList = Array.isArray(rawList)
      ? rawList
      : raw.cadreAssignments?.[wl]
        ? [raw.cadreAssignments[wl]!]
        : [];
    const cleanTeam: string[] = [];
    for (const cid of seedList) {
      if (cid && eligibleIds.has(cid) && !usedCadres.has(cid)) {
        cleanTeam.push(cid);
        usedCadres.add(cid);
      }
    }
    finalTeams[wl] = cleanTeam;
    if (cleanTeam.length > 0) finalAssignments[wl] = cleanTeam[0];
  }

  const pendingSlots = ALL_WORKLINES.filter(
    (wl) =>
      WORKLINE_META[wl].phase <= state.phase &&
      nextAllocations[wl]?.cadreAssigned &&
      (finalTeams[wl]?.length ?? 0) === 0,
  );
  for (const wl of pendingSlots) {
    const pick = [...eligible]
      .filter((c) => !usedCadres.has(c.id))
      .sort(
        (a, b) =>
          Number(b.specialty === wl) - Number(a.specialty === wl) ||
          Number(b.secondarySpecialty === wl) - Number(a.secondarySpecialty === wl) ||
          b.competence - a.competence ||
          a.exposureHeat - b.exposureHeat,
      )[0];
    if (pick) {
      finalTeams[wl] = [pick.id];
      finalAssignments[wl] = pick.id;
      usedCadres.add(pick.id);
    }
  }

  for (const wl of ALL_WORKLINES) {
    if (WORKLINE_META[wl].phase > state.phase) continue;
    const team = finalTeams[wl] ?? [];
    nextAllocations[wl] = {
      ...nextAllocations[wl],
      cadreAssigned: team.length > 0,
      localStaff: Math.max(0, nextAllocations[wl]?.localStaff ?? 0),
    };
    finalAssignments[wl] = team[0] ?? null;
  }

  return {
    ...raw,
    allocations: nextAllocations,
    cadreAssignments: finalAssignments,
    cadreTeamAssignments: finalTeams,
  };
}

function clearedFocusRegions(): Partial<Record<WorklineId, null>> {
  const out: Partial<Record<WorklineId, null>> = {};
  for (const id of ALL_WORKLINES) out[id] = null;
  return out;
}

class ClientErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { error: string | null }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? err.message : '终端界面出现意外中断' };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="boot-screen">
          <div className="boot-container">
            <div className="inset-panel" style={{ borderColor: '#ef4444', padding: 18 }}>
              <h2 style={{ margin: '0 0 8px', color: '#fecaca' }}>终端视图保护拦截</h2>
              <p style={{ color: '#cbd5e1', fontSize: 13 }}>{this.state.error}</p>
              <button
                type="button"
                className="retro-btn primary"
                onClick={() => {
                  soundManager.play('click');
                  this.setState({ error: null });
                  this.props.onReset();
                }}
              >
                返回安全案卷界面
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const countries = useMemo(() => listCountries(), []);
  const [simState, setSimState] = useState<V4State | null>(null);
  const [orders, setOrders] = useState<TurnOrders | null>(null);
  const [hasSavedGame, setHasSavedGame] = useState<boolean>(false);
  const [recordError, setRecordError] = useState('');
  const [protectedRaw, setProtectedRaw] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  const [stageBanner, setStageBanner] = useState<string | null>(null);
  const [pressConfirmedSig, setPressConfirmedSig] = useState<string>('');

  useEffect(() => {
    try {
      const raw = readRecord(localStorage);
      setHasSavedGame(raw !== null);
      if (raw !== null) {
        try { inspectRecord(raw); }
        catch (err) {
          setProtectedRaw(raw);
          setRecordError('读取失败，原件已保留。' + recordReason(err));
        }
      }
    } catch {
      setRecordError('浏览器未开放本地存储，值班期间请导出本地备份。');
    }
  }, []);

  // 实时把当前未提交指令喂给 buildClientView，异常安全兜底绝不因草稿越界拖垮 React 渲染树
  const view = useMemo<ClientViewModel | null>(() => {
    if (!simState) return null;
    try {
      return buildClientView(simState, orders ?? undefined);
    } catch {
      return buildClientView(simState);
    }
  }, [simState, orders]);

  const handleStartGame = (countryId: CountryArchetypeId, seed: number) => {
    const initial = createInitialState(countryId, seed);
    const defaults = createDefaultOrders(initial);
    defaults.editorialTopic = pressAgenda(initial).recommendedEditorialTopics[0];
    defaults.editorialChannel = initial.lastEditorialChannel ?? 'encrypted_mirror';
    defaults.reserveMembers = 0;
    defaults.reserveHelpers = 0;
    setSimState(initial);
    setOrders(syncNamedCadreOrders(initial, defaults));
    setStageBanner(null);
    setPressConfirmedSig('');
  };

  function recordReason(err: unknown) {
    return err instanceof Error && /[\u4e00-\u9fff]/.test(err.message)
      ? err.message : '记录结构不完整或浏览器拒绝访问。';
  }

  const openRecord = (raw: string, importing: boolean) => {
    const record = inspectRecord(raw);
    const { state: loaded, orders: defaults } = record;
    const stage: EditorialStage = loaded.phase === 2 ? 'p2' : loaded.clock.stage === 'act3b' ? 'uprising' : 'p1';
    if (!defaults.editorialTopic || TOPIC_PROFILE[defaults.editorialTopic]?.stage !== stage ||
      !isEditorialTopicEligible(loaded, defaults.editorialTopic)) {
      defaults.editorialTopic = pressAgenda(loaded).recommendedEditorialTopics[0];
    }
    defaults.editorialChannel = loaded.lastEditorialChannel ?? 'encrypted_mirror';
    defaults.reserveMembers = 0;
    defaults.reserveHelpers = 0;
    const ready = syncNamedCadreOrders(loaded, defaults);
    if (importing) {
      const result = confirmImport(record, prompt => window.confirm(prompt));
      if (!result) return;
      if (!result.ok) {
        setRecordError(result.error!);
        return;
      }
    }
    setSession(v => v + 1);
    setHasSavedGame(true);
    setProtectedRaw(null);
    setRecordError('');
    setSimState(loaded);
    setOrders(ready);
    setStageBanner(null);
    setPressConfirmedSig('');
  };

  const handleResumeSaved = () => {
    let raw: string | null = null;
    try {
      raw = readRecord(localStorage);
      if (raw === null) throw new Error('未找到值班记录。');
      openRecord(raw, false);
    } catch (err) {
      if (raw !== null) setProtectedRaw(raw);
      setRecordError('读取失败，未改动原件。' + recordReason(err));
    }
  };

  const handleImport = async (file: File) => {
    try {
      openRecord(await file.text(), true);
    } catch (err) {
      setRecordError('导入失败，未改动原件。' + recordReason(err));
    }
  };

  const exportOriginal = () => {
    try {
      const raw = protectedRaw ?? readRecord(localStorage);
      if (raw === null) throw new Error('未找到值班记录。');
      exportRecord(raw, '火种原始存档副本');
    } catch (err) { setRecordError('导出失败。' + recordReason(err)); }
  };

  const exportCurrent = () => {
    if (!simState) return;
    try { exportRecord(serializeState(simState)); }
    catch (err) { setRecordError('未能导出本地副本。' + recordReason(err)); }
  };

  const persist = (state: V4State, automatic: boolean): SaveResult => {
    if (protectedRaw !== null && (automatic || !window.confirm('原记录未能读取。请先导出原始副本。仍要覆盖原记录吗？'))) {
      const error = '原记录未能读取，自动保存已暂停。请导出备份。';
      setRecordError(error);
      return { ok: false, error };
    }
    const result = saveRecord(state);
    if (result.ok) {
      setProtectedRaw(null);
      setHasSavedGame(true);
    }
    setRecordError(result.error ?? '');
    return result;
  };

  const handleSaveGame = (): SaveResult => simState
    ? persist(simState, false) : { ok: false, error: '尚无值班记录。' };

  const returnToMenu = () => {
    setSimState(null);
    setOrders(null);
    setStageBanner(null);
    setPressConfirmedSig('');
  };

  // 将某名职业革命家加入目标工作线核心小组（不踢掉同线已有其他骨干；worklineId=null 表示撤回机动待命）
  const handleAssignNamedCadre = (cadreId: string, worklineId: WorklineId | null) => {
    if (!simState) return;
    setOrders((prev) => {
      if (!prev) return prev;
      const nextTeams: Partial<Record<WorklineId, string[]>> = {};
      const nextAssignments: Partial<Record<WorklineId, string | null>> = {};
      const nextAllocations = { ...prev.allocations };
      for (const wl of ALL_WORKLINES) {
        const curTeam = (prev.cadreTeamAssignments?.[wl] ?? (prev.cadreAssignments?.[wl] ? [prev.cadreAssignments[wl]!] : []))
          .filter((id) => id !== cadreId);
        if (worklineId === wl) curTeam.push(cadreId);
        nextTeams[wl] = curTeam;
        nextAssignments[wl] = curTeam[0] ?? null;
        nextAllocations[wl] = { ...nextAllocations[wl], cadreAssigned: curTeam.length > 0 };
      }
      return syncNamedCadreOrders(simState, {
        ...prev,
        cadreTeamAssignments: nextTeams,
        cadreAssignments: nextAssignments,
        allocations: nextAllocations,
      });
    });
  };

  const handleRemoveCadreFromWorkline = (worklineId: WorklineId, cadreId: string) => {
    if (!simState) return;
    setOrders((prev) => {
      if (!prev) return prev;
      const curTeam = (prev.cadreTeamAssignments?.[worklineId] ?? (prev.cadreAssignments?.[worklineId] ? [prev.cadreAssignments[worklineId]!] : []))
        .filter((id) => id !== cadreId);
      const nextTeams: Partial<Record<WorklineId, string[]>> = {
        ...(prev.cadreTeamAssignments ?? {}),
        [worklineId]: curTeam,
      };
      const nextAssignments: Partial<Record<WorklineId, string | null>> = {
        ...(prev.cadreAssignments ?? {}),
        [worklineId]: curTeam[0] ?? null,
      };
      const nextAllocations = {
        ...prev.allocations,
        [worklineId]: { ...prev.allocations[worklineId], cadreAssigned: curTeam.length > 0 },
      };
      return syncNamedCadreOrders(simState, {
        ...prev,
        cadreTeamAssignments: nextTeams,
        cadreAssignments: nextAssignments,
        allocations: nextAllocations,
      });
    });
  };

  const handleCompressWorklinesToFit = () => {
    if (!simState || !orders || !view) return;
    const over = view.worklineOverbooked ?? { professionalStaff: 0, members: 0, helpers: 0 };
    setOrders((prev) => {
      if (!prev) return prev;
      const rawM = {} as Record<WorklineId, number>;
      const rawH = {} as Record<WorklineId, number>;
      const rawL = {} as Record<WorklineId, number>;
      let sumM = 0;
      let sumH = 0;
      let sumL = 0;
      for (const wl of ALL_WORKLINES) {
        rawM[wl] = prev.allocations[wl]?.members ?? 0;
        rawH[wl] = prev.allocations[wl]?.helpers ?? 0;
        rawL[wl] = prev.allocations[wl]?.localStaff ?? 0;
        sumM += rawM[wl];
        sumH += rawH[wl];
        sumL += rawL[wl];
      }
      const capM = Math.max(0, sumM - over.members);
      const capH = Math.max(0, sumH - over.helpers);
      const capL = Math.max(0, sumL - over.professionalStaff);
      const nextM = compressAllocations(rawM, capM);
      const nextH = compressAllocations(rawH, capH);
      const nextL = compressAllocations(rawL, capL);
      const nextAllocations = { ...prev.allocations };
      for (const wl of ALL_WORKLINES) {
        nextAllocations[wl] = {
          ...nextAllocations[wl],
          members: nextM[wl],
          helpers: nextH[wl],
          localStaff: nextL[wl],
        };
      }
      return syncNamedCadreOrders(simState, {
        ...prev,
        reserveMembers: 0,
        reserveHelpers: 0,
        allocations: nextAllocations,
      });
    });
  };

  const handleToggleCadreDirective = (cadreId: string, action: CadreDirective['action']) => {
    if (!simState) return;
    setOrders((prev) => {
      if (!prev) return prev;
      const existing = prev.cadreDirectives ?? [];
      const same = existing.find((d) => d.cadreId === cadreId && d.action === action);
      const filtered = existing.filter((d) => d.cadreId !== cadreId);
      const nextDirectives = same ? filtered : [...filtered, { cadreId, action }];
      return syncNamedCadreOrders(simState, {
        ...prev,
        cadreDirectives: nextDirectives,
      });
    });
  };

  const handleEndTurn = (): { ok: true } | { ok: false; error: string } => {
    if (!simState || !orders) return { ok: false, error: '当前没有进行中的值班记录。' };
    try {
      const prevStage = simState.clock.stage;
      const sanitized = syncNamedCadreOrders(simState, orders);
      const nextState = stepTurn(simState, sanitized);
      setSimState(nextState);

      if (nextState.clock.stage !== prevStage && !nextState.ending) {
        const bannerText = STAGE_TRANSITION_NOTICE[nextState.clock.stage] + ' · ' + formatTimeStep(nextState.clock.stage);
        setStageBanner(bannerText);
        window.setTimeout(() => {
          setStageBanner((cur) => (cur === bannerText ? null : cur));
        }, 5200);
      }

      // 沿用站立工作线配置；若刚由一阶段转入二阶段（巩固期），自动切入二阶段保供+专家监督主力排班，避免新线默认 0 人导致崩盘
      const enteredPhase2 = simState.phase === 1 && nextState.phase === 2;
      const nextDefaults = createDefaultOrders(
        enteredPhase2 ? { ...nextState, standingOrders: undefined } : nextState,
      );
      // 每期自动轮换到当前阶段与形势排第一的新鲜推荐头版，不再死粘上一期旧题目
      const nextAgenda = pressAgenda(nextState);
      const freshTopic = nextAgenda.recommendedEditorialTopics[0] ?? nextDefaults.editorialTopic;
      const mergedNext: TurnOrders = {
        ...nextDefaults,
        reserveMembers: 0,
        reserveHelpers: 0,
        worklineFocusRegions: {
          ...(nextDefaults.worklineFocusRegions ?? {}),
          ...(sanitized.worklineFocusRegions ?? {}),
        },
        diplomacyTargetFaction: sanitized.diplomacyTargetFaction ?? nextDefaults.diplomacyTargetFaction ?? null,
        emergencyFunding: [],
        partyRuleMode: sanitized.partyRuleMode,
        factionRelations: { ...nextState.p1.factionRelations },
        editorialTopic: freshTopic,
        editorialChannel: sanitized.editorialChannel ?? nextDefaults.editorialChannel,
        cadreDirectives: [],
        purgeAction: 'none',
        transitionRequest: 'none',
        reliefRecipients: 0,
        campaignOrders: [],
      };
      setOrders(syncNamedCadreOrders(nextState, mergedNext));
      setPressConfirmedSig('');
      persist(nextState, true);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : '指令校验未通过，请检查筹款额度或人手分配。';
      return { ok: false, error: message };
    }
  };

  if (!simState || !orders || !view) {
    return (
      <BootAndBriefing
        countries={countries}
        hasSavedGame={hasSavedGame}
        onStartGame={handleStartGame}
        onResumeSaved={handleResumeSaved}
        recordError={recordError}
        onImport={handleImport}
        onExportOriginal={hasSavedGame ? exportOriginal : undefined}
      />
    );
  }

  const activePressTopic = orders.editorialTopic ?? view.recommendedEditorialTopics?.[0] ?? 'offshore_debt_parasites';
  const activePressChannel = orders.editorialChannel ?? simState.lastEditorialChannel ?? 'encrypted_mirror';
  const currentPressSig = `${simState.turn}:${activePressTopic}:${activePressChannel}`;

  return (
    <ClientErrorBoundary
      onReset={() => {
        setOrders((prev) => (prev ? { ...prev, emergencyFunding: [] } : prev));
      }}
    >
    <DesktopShell
      key={session}
      simState={simState}
      view={view}
      orders={orders}
      stageBanner={stageBanner}
      pressConfirmedThisTurn={Boolean(view.canPublishEditorial) && pressConfirmedSig === currentPressSig}
      onConfirmPress={() => {
        if (view.canPublishEditorial) setPressConfirmedSig(currentPressSig);
      }}
      onUpdateOrders={(updater) =>
        setOrders((prev) => (prev ? syncNamedCadreOrders(simState, updater(prev)) : prev))
      }
      onAssignNamedCadre={handleAssignNamedCadre}
      onRemoveCadreFromWorkline={handleRemoveCadreFromWorkline}
      onCompressWorklinesToFit={handleCompressWorklinesToFit}
      onToggleCadreDirective={handleToggleCadreDirective}
      onResetAllocations={() =>
        setOrders((prev) =>
          prev
            ? syncNamedCadreOrders(simState, {
                ...prev,
                reserveMembers: 0,
                reserveHelpers: 0,
                allocations: emptyAllocations(),
                cadreAssignments: {},
                cadreTeamAssignments: {},
                worklineFocusRegions: clearedFocusRegions(),
                diplomacyTargetFaction: null,
                campaignOrders: [],
              })
            : prev,
        )
      }
      onAutoDistribute={() =>
        setOrders((prev) => {
          if (!prev) return prev;
          const freshState: V4State = { ...simState, standingOrders: undefined };
          const defaults = createDefaultOrders(freshState);
          return syncNamedCadreOrders(simState, {
            ...prev,
            allocations: defaults.allocations,
            cadreAssignments: defaults.cadreAssignments,
            cadreTeamAssignments: defaults.cadreTeamAssignments,
            reserveMembers: 0,
            reserveHelpers: 0,
          });
        })
      }
      onEndTurn={handleEndTurn}
      onSaveGame={handleSaveGame}
      onImport={handleImport}
      onExport={exportCurrent}
      onBackToMenu={returnToMenu}
      onRestartSame={() =>
        handleStartGame(simState.countryId, Math.floor(100000 + Math.random() * 9000000))
      }
    />
    {recordError && <div role="alert" className="record-alert">
      {recordError}
      <button className="retro-btn small" data-sfx="none" onClick={exportCurrent}>导出存档（JSON）</button>
      {protectedRaw !== null && <button className="retro-btn small" data-sfx="none" onClick={exportOriginal}>导出原始存档副本</button>}
      <button className="retro-btn small" data-sfx="none" onClick={() => {
        if (window.confirm('尚未保存的进度将丢失，确定返回选卷处？')) returnToMenu();
      }}>不保存并返回</button>
      <button className="retro-btn small" data-sfx="none" onClick={() => setRecordError('')}>关闭</button>
    </div>}
    </ClientErrorBoundary>
  );
};
