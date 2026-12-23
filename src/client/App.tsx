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
  deserializeState,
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

const SAVE_STORAGE_KEY = 'iskra_os_saved_state_v4';
const LEGACY_SAVE_KEY = 'iskra_os_saved_state_v2';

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
  act1: '进入第一幕 · 地下筑网与国情摸底（按季推进）',
  act2: '⚡ 局势升温：进入第二幕 · 危机发酵与多方角逐（按月推进）',
  act3a: '★ 决战窗口逼近：进入第三幕A（节奏收紧为每 3 日一次，时刻盯紧军警与保密红线）',
  act3b: '🔥 全党转入第三幕B · 交接之夜（每 6 小时攻坚一班，共 3–5 轮昼夜决断！）',
  act4: '🚩 权力移交完成：进入第四幕 · 24 个月保供巩固与新秩序建设（按月推进）',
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
  const [stageBanner, setStageBanner] = useState<string | null>(null);
  const [pressConfirmedSig, setPressConfirmedSig] = useState<string>('');

  useEffect(() => {
    try {
      setHasSavedGame(Boolean(localStorage.getItem(SAVE_STORAGE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY)));
    } catch {
      setHasSavedGame(false);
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

  const handleResumeSaved = () => {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY);
      if (!raw) return;
      const loaded = deserializeState(raw);
      const defaults = createDefaultOrders(loaded);
      const stage: EditorialStage = loaded.phase === 2 ? 'p2' : loaded.clock.stage === 'act3b' ? 'uprising' : 'p1';
      if (
        !defaults.editorialTopic ||
        TOPIC_PROFILE[defaults.editorialTopic]?.stage !== stage ||
        !isEditorialTopicEligible(loaded, defaults.editorialTopic)
      ) {
        defaults.editorialTopic = pressAgenda(loaded).recommendedEditorialTopics[0];
      }
      defaults.editorialChannel = loaded.lastEditorialChannel ?? 'encrypted_mirror';
      defaults.reserveMembers = 0;
      defaults.reserveHelpers = 0;
      setSimState(loaded);
      setOrders(syncNamedCadreOrders(loaded, defaults));
      setStageBanner(null);
      setPressConfirmedSig('');
    } catch {
      try {
        localStorage.removeItem(SAVE_STORAGE_KEY);
        localStorage.removeItem(LEGACY_SAVE_KEY);
      } catch {
        // ignore
      }
      setHasSavedGame(false);
    }
  };

  const handleSaveGame = () => {
    if (!simState) return;
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, serializeState(simState));
      setHasSavedGame(true);
    } catch {
      // 忽略存储配额异常
    }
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
    if (!simState || !orders) return { ok: false, error: '当前没有进行中的推演档案。' };
    try {
      const prevStage = simState.clock.stage;
      const sanitized = syncNamedCadreOrders(simState, orders);
      const nextState = stepTurn(simState, sanitized);
      setSimState(nextState);

      if (nextState.clock.stage !== prevStage && !nextState.ending) {
        const bannerText = STAGE_TRANSITION_NOTICE[nextState.clock.stage];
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
      try {
        localStorage.setItem(SAVE_STORAGE_KEY, serializeState(nextState));
        setHasSavedGame(true);
      } catch {
        // ignore storage quota
      }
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
      onBackToMenu={() => {
        setSimState(null);
        setOrders(null);
        setStageBanner(null);
        setPressConfirmedSig('');
      }}
      onRestartSame={() =>
        handleStartGame(simState.countryId, Math.floor(100000 + Math.random() * 9000000))
      }
    />
    </ClientErrorBoundary>
  );
};
