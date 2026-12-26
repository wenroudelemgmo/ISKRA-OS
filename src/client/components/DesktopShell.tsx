import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CadreDirective,
  ClientViewModel,
  ClimaxOrder,
  EditorialTopicId,
  EmergencyFundingOrder,
  ExternalFactionId,
  PartyRuleMode,
  PressChannelId,
  PurgeAction,
  RegionRoleTag,
  TurnOrders,
  V4State,
  WorklineAllocation,
  WorklineId,
} from '@data/schema/data_contract';
import { availableWorkforce, nationalOrgReadiness, uprisingChecks } from '@engine/index';
import { WindowFrame, prefersReducedMotion, type WindowId as WinKey, type WindowLayout, type WindowMotion } from '@client/components/WindowFrame';
import { EncryptedChannelWindow } from '@client/components/EncryptedChannelWindow';
import { TaskBoardWindow, type QualitativeReadinessItem } from '@client/components/TaskBoardWindow';
import { UrgentInboxWindow } from '@client/components/UrgentInboxWindow';
import { CadreRosterWindow } from '@client/components/CadreRosterWindow';
import { EditorialPressWindow } from '@client/components/EditorialPressWindow';
import { PostGameDebriefModal } from '@client/components/PostGameDebriefModal';
import { RecordFiles, type SaveResult } from '../saveRecords';
import {
  CadreRosterIcon,
  PressDeskIcon,
  SpeakerIcon,
  TaskBoardIcon,
  TerminalIcon,
  UrgentMailIcon,
} from '@client/components/RetroIcons';
import { soundManager } from '@client/audio/soundManager';
import type { SimulationStage } from '@data/schema/data_contract';
import { PHASE_THEME_CONFIG, themeStyle, type Archive } from '../phaseThemes';
import { PhaseTransitionOverlay } from './PhaseTransitionOverlay';
import { DesktopTooltip } from './DesktopFeedback';

type LayoutPreset = 'focus' | 'triple';

interface DesktopShellProps {
  simState: V4State;
  view: ClientViewModel;
  orders: TurnOrders;
  pressConfirmedThisTurn: boolean;
  onConfirmPress: () => void;
  onUpdateOrders: (updater: (prev: TurnOrders) => TurnOrders) => void;
  onAssignNamedCadre: (cadreId: string, worklineId: WorklineId | null) => void;
  onRemoveCadreFromWorkline: (worklineId: WorklineId, cadreId: string) => void;
  onCompressWorklinesToFit: () => void;
  onToggleCadreDirective: (cadreId: string, action: CadreDirective['action']) => void;
  onResetAllocations: () => void;
  onAutoDistribute: () => void;
  onEndTurn: () => { ok: true; nextStage: SimulationStage; ended: boolean } | { ok: false; error: string };
  onSaveGame: () => SaveResult;
  onImport: (file: File) => void;
  onExport: () => void;
  onBackToMenu: () => void;
  onRestartSame: () => void;
}

const ICON_RAIL_WIDTH = 104;

function buildPresetLayouts(vw: number, vh: number, preset: LayoutPreset): Record<WinKey, WindowLayout> {
  const safeW = Math.max(980, vw);
  // 留足顶部状态栏 + 指引条 + 上期回执条 + 任务栏空间，避免打开回执条时裁切窗口底边
  const safeH = Math.max(480, vh - 156);
  const gap = 10;
  const workX = ICON_RAIL_WIDTH;
  const usableW = safeW - workX - gap * 3;

  const floatW = Math.min(840, Math.round(usableW * 0.76));
  const floatH = Math.min(580, Math.round(safeH * 0.9));
  const floatX = workX + Math.max(18, Math.round((usableW - floatW) / 2));
  const floatY = Math.max(12, Math.round((safeH - floatH) / 2));

  if (preset === 'triple') {
    const uW = safeW - workX - gap * 4;
    const uH = safeH - gap * 2;
    const c1 = Math.round(uW * 0.31);
    const c2 = Math.round(uW * 0.39);
    const c3 = uW - c1 - c2;
    return {
      channel: { x: workX + gap, y: gap, w: c1, h: uH, open: true, minimized: false, maximized: false, zIndex: 10 },
      tasks: { x: workX + gap * 2 + c1, y: gap, w: c2, h: uH, open: true, minimized: false, maximized: false, zIndex: 11 },
      inbox: { x: workX + gap * 3 + c1 + c2, y: gap, w: c3, h: uH, open: true, minimized: false, maximized: false, zIndex: 12 },
      cadres: { x: floatX, y: floatY, w: floatW, h: floatH, open: false, minimized: false, maximized: false, zIndex: 16 },
      press: { x: floatX + 20, y: floatY + 14, w: floatW, h: floatH, open: false, minimized: false, maximized: false, zIndex: 17 },
      guide: { x: floatX + 36, y: floatY + 22, w: Math.min(640, floatW), h: Math.min(460, floatH), open: false, minimized: false, maximized: false, zIndex: 18 },
    };
  }

  const tasksW = Math.min(630, Math.round(usableW * 0.51));
  const tasksH = Math.min(640, Math.round(safeH * 0.92));
  const inboxW = Math.min(490, Math.round(usableW * 0.43));
  const inboxH = Math.min(600, Math.round(safeH * 0.88));
  const startX = workX + Math.max(14, Math.round((usableW - tasksW - inboxW - 22) / 2));

  return {
    channel: { x: workX + 20, y: 14, w: Math.min(500, Math.round(usableW * 0.44)), h: tasksH, open: false, minimized: false, maximized: false, zIndex: 14 },
    tasks: { x: startX, y: 12, w: tasksW, h: tasksH, open: true, minimized: false, maximized: false, zIndex: 11 },
    inbox: { x: startX + tasksW + 20, y: 16, w: inboxW, h: inboxH, open: true, minimized: false, maximized: false, zIndex: 12 },
    cadres: { x: floatX, y: floatY, w: floatW, h: floatH, open: false, minimized: false, maximized: false, zIndex: 16 },
    press: { x: floatX + 20, y: floatY + 14, w: floatW, h: floatH, open: false, minimized: false, maximized: false, zIndex: 17 },
    guide: { x: floatX + 36, y: floatY + 22, w: Math.min(640, floatW), h: Math.min(460, floatH), open: false, minimized: false, maximized: false, zIndex: 18 },
  };
}

export const DesktopShell: React.FC<DesktopShellProps> = ({
  simState,
  view,
  orders,
  pressConfirmedThisTurn,
  onConfirmPress,
  onUpdateOrders,
  onAssignNamedCadre,
  onRemoveCadreFromWorkline,
  onCompressWorklinesToFit,
  onToggleCadreDirective,
  onResetAllocations,
  onAutoDistribute,
  onEndTurn,
  onSaveGame,
  onImport,
  onExport,
  onBackToMenu,
  onRestartSame,
}) => {
  const [layouts, setLayouts] = useState<Record<WinKey, WindowLayout>>(() =>
    buildPresetLayouts(
      typeof window !== 'undefined' ? window.innerWidth : 1440,
      typeof window !== 'undefined' ? window.innerHeight : 900,
      'focus',
    ),
  );
  const [focusedWin, setFocusedWin] = useState<WinKey | null>('inbox');
  const [keyboardWin, setKeyboardWin] = useState<WinKey | null>(null);
  const activeWindowId = keyboardWin ?? focusedWin;
  // Opening a different window takes precedence over the previous control's focus.
  React.useLayoutEffect(() => setKeyboardWin(null), [focusedWin]);
  const [archive, setArchive] = useState<Archive | null>(null);
  const [preview, setPreview] = useState<SimulationStage>();
  const [revealing, setRevealing] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [handover, setHandover] = useState(0);
  const stage = simState.clock.stage;
  const phase = archive && !revealing ? archive.from : preview ?? stage;
  const theme = PHASE_THEME_CONFIG[phase];
  const scan = () => setRefresh(n => n + 1);
  const snapshot = useCallback((from: SimulationStage, to: SimulationStage, preview = false): Archive => ({
    from, to, preview, turn: view.turn, date: view.dateLabel, funds: view.resources.funds,
    members: view.resources.members, helpers: view.resources.helpers,
  }), [view]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__previewPhaseTransition = (from, to) => {
      if (![from, to].every(id => Object.hasOwn(PHASE_THEME_CONFIG, id))) throw Error('未知时期 ID');
      setRevealing(false);
      setPreview(from);
      setArchive(snapshot(from, to, true));
    };
    window.__previewPhaseTheme = id => {
      if (id !== undefined && !Object.hasOwn(PHASE_THEME_CONFIG, id)) throw Error('未知时期 ID');
      setArchive(null);
      setRevealing(false);
      setPreview(id);
    };
    return () => {
      delete window.__previewPhaseTransition;
      delete window.__previewPhaseTheme;
    };
  }, [snapshot]);
  const [selectedIcon, setSelectedIcon] = useState<WinKey | null>(null);
  const [startMenuOpen, setStartMenuOpen] = useState<boolean>(false);
  const [volumeLevel, setVolumeLevel] = useState<number>(soundManager.getVolumeLevel());
  const [muted, setMuted] = useState<boolean>(soundManager.isMuted());
  const [toast, setToast] = useState<string | null>(null);

  // 动态四步指引跟踪状态（按周期自动刷新）
  const [tasksCheckedTurn, setTasksCheckedTurn] = useState<number>(1);
  const [pressRemindBypassTurn, setPressRemindBypassTurn] = useState<number>(0);
  const [dismissedSummaryTurn, setDismissedSummaryTurn] = useState<number>(0);
  const [summaryExpanded, setSummaryExpanded] = useState<boolean>(false);
  const [confirmBackToMenu, setConfirmBackToMenu] = useState<boolean>(false);
  const [inboxResetNonce, setInboxResetNonce] = useState<number>(0);
  const [tasksTabReq, setTasksTabReq] = useState<{ tab: 'worklines' | 'stances_finance'; nonce: number }>({ tab: 'worklines', nonce: 0 });
  const prevTurnRef = useRef<number>(view.turn);
  const prevEndingRef = useRef<string | null>(view.ending?.endingId ?? null);

  const toastTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const showToast = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    const onResize = () => {
      setLayouts((prev) => {
        const maxW = Math.max(320, window.innerWidth - 16);
        const maxH = Math.max(240, window.innerHeight - 108);
        const clamped = {} as Record<WinKey, WindowLayout>;
        for (const k of Object.keys(prev) as WinKey[]) {
          const cur = prev[k];
          const w = Math.min(cur.w, maxW);
          const h = Math.min(cur.h, maxH);
          const x = Math.min(Math.max(0, cur.x), Math.max(0, window.innerWidth - 120));
          const y = Math.min(Math.max(0, cur.y), Math.max(0, window.innerHeight - 120));
          clamped[k] = { ...cur, x, y, w, h };
        }
        return clamped;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (view.stage === 'act3b') {
      setFocusedWin('tasks');
      setLayouts((prev) => {
        const maxZ = Math.max(...Object.values(prev).map((l) => l.zIndex));
        return {
          ...prev,
          tasks: { ...prev.tasks, open: true, minimized: false, motion: prev.tasks.minimized ? 'taskbar' : undefined, zIndex: maxZ + 1 },
        };
      });
    }
  }, [view.stage]);

  // 推进新周期时播放明确语义提示音（若发生统治阶级反扑则警报音）
  useEffect(() => {
    if (view.turn !== prevTurnRef.current) {
      prevTurnRef.current = view.turn;
      window.clearTimeout(toastTimer.current);
      setToast(null);
      setSummaryExpanded(false);
      setConfirmBackToMenu(false);
      if (view.lastTurnSummary && view.lastTurnSummary.enemyActionLines.length > 0) {
        soundManager.play('raidAlert');
      } else {
        soundManager.play('turnAdvance');
      }
    }
  }, [view.turn, view.lastTurnSummary]);

  // 触发终局结算（胜利或败亡）时也播放对应语义音效，修复结局静默缺陷
  useEffect(() => {
    const nextEnding = view.ending?.endingId ?? null;
    if (nextEnding && nextEnding !== prevEndingRef.current) {
      prevEndingRef.current = nextEnding;
      soundManager.play(nextEnding === 'total_victory' ? 'confirm' : 'raidAlert');
    } else if (!nextEnding) {
      prevEndingRef.current = null;
    }
  }, [view.ending?.endingId]);

  const OVERLAY_WINS: WinKey[] = ['press', 'cadres', 'channel', 'guide'];

  const openAndFocus = useCallback((key: WinKey, source?: 'desktop' | 'taskbar') => {
    setStartMenuOpen(false);
    setSelectedIcon(null);
    setFocusedWin(key);
    if (key === 'tasks') setTasksCheckedTurn(view.turn);
    setLayouts((prev) => {
      const maxZ = Math.max(...Object.values(prev).map((l) => l.zIndex));
      const next = { ...prev };
      // 防叠罗汉：打开专题窗口时自动最小化其他已开专题窗口（三窗平铺模式下保留左侧平铺的外部情报）
      if (OVERLAY_WINS.includes(key)) {
        for (const other of OVERLAY_WINS) {
          if (other !== key && next[other].open && !next[other].minimized && next[other].motion !== 'close' && !(other === 'channel' && prev.channel.x < prev.tasks.x)) {
            next[other] = { ...next[other], motion: 'minimize' };
          }
        }
      }
      const current = prev[key];
      const opening = !current.open || current.minimized || current.motion === 'minimize' || current.motion === 'close';
      const motion = opening ? source ?? (current.minimized ? 'taskbar' : 'desktop') : current.motion;
      next[key] = { ...current, motion, open: true, minimized: false, zIndex: maxZ + 1 };
      return next;
    });
  }, [view.turn]);

  const launchFromDesktop = (key: WinKey, icon: HTMLElement) => {
    if (!prefersReducedMotion()) {
      icon.querySelector('.desktop-icon-glyph')?.animate?.(
        [{ transform: 'scale(.90)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
        { duration: 250, easing: 'ease-out' },
      );
    }
    openAndFocus(key, 'desktop');
  };

  const finishMotion = useCallback((key: WinKey, motion: WindowMotion) => {
    setLayouts((prev) => {
      if (prev[key].motion !== motion) return prev;
      const next = { ...prev[key], motion: undefined };
      if (motion === 'minimize') next.minimized = true;
      if (motion === 'close') next.open = next.maximized = next.minimized = false;
      return { ...prev, [key]: next };
    });
  }, []);

  const toggleFromTaskbar = (key: WinKey) => {
    setStartMenuOpen(false);
    if (!layouts[key].open || layouts[key].minimized || focusedWin !== key) {
      openAndFocus(key, 'taskbar');
    } else {
      minimizeWindow(key);
    }
  };

  const minimizeWindow = (key: WinKey) => {
    setLayouts((prev) => ({ ...prev, [key]: { ...prev[key], motion: 'minimize' } }));
    if (focusedWin === key) setFocusedWin(null);
  };

  const minimizeAll = () => {
    setLayouts((prev) => {
      const next = {} as Record<WinKey, WindowLayout>;
      for (const k of Object.keys(prev) as WinKey[]) {
        next[k] = prev[k].open && !prev[k].minimized && prev[k].motion !== 'close' ? { ...prev[k], motion: 'minimize' } : prev[k];
      }
      return next;
    });
    setFocusedWin(null);
  };

  const closeWindow = (key: WinKey) => {
    setLayouts((prev) => ({ ...prev, [key]: { ...prev[key], motion: 'close' } }));
    if (focusedWin === key) setFocusedWin(null);
  };

  const toggleMaximize = (key: WinKey) => {
    setLayouts((prev) => ({ ...prev, [key]: { ...prev[key], motion: undefined, maximized: !prev[key].maximized } }));
  };

  const moveWindow = (key: WinKey, x: number, y: number) => {
    setLayouts((prev) => ({ ...prev, [key]: { ...prev[key], x, y } }));
  };

  const resizeWindow = (key: WinKey, x: number, y: number, w: number, h: number) => {
    setLayouts((prev) => ({ ...prev, [key]: { ...prev[key], x, y, w, h } }));
  };

  const retiringCadreIds = useMemo(
    () =>
      new Set(
        (orders.cadreDirectives ?? [])
          .filter((d) => d.action === 'protect_hide' || d.action === 'expel_cadre')
          .map((d) => d.cadreId),
      ),
    [orders.cadreDirectives],
  );

  const deployableCentral = useMemo(
    () => (view.cadreRoster ?? []).filter((c) => c.status === 'active' && !retiringCadreIds.has(c.id)).length,
    [view.cadreRoster, retiringCadreIds],
  );

  const availWorkforce = useMemo(() => view.orgSummary?.available ?? availableWorkforce(simState), [view.orgSummary, simState]);
  const totalLocalStaff = simState.organization.local.active;

  const { usedCentral, usedLocalStaff, usedMembers, usedHelpers } = useMemo(() => {
    let m = 0;
    let h = 0;
    let l = 0;
    for (const alloc of Object.values(orders.allocations)) {
      m += alloc.members;
      h += alloc.helpers;
      l += alloc.localStaff ?? 0;
    }
    const teamIds = new Set<string>();
    for (const arr of Object.values(orders.cadreTeamAssignments ?? {})) {
      for (const id of arr ?? []) if (id) teamIds.add(id);
    }
    if (teamIds.size === 0) {
      for (const id of Object.values(orders.cadreAssignments ?? {})) if (id) teamIds.add(id);
    }
    return { usedCentral: teamIds.size, usedLocalStaff: l, usedMembers: m, usedHelpers: h };
  }, [orders.allocations, orders.cadreAssignments, orders.cadreTeamAssignments]);

  const eventLocked = useMemo(
    () => view.eventLockedWorkforce ?? { professionalStaff: 0, members: 0, helpers: 0 },
    [view.eventLockedWorkforce],
  );
  const worklineOverbooked = useMemo(
    () => view.worklineOverbooked ?? { professionalStaff: 0, members: 0, helpers: 0 },
    [view.worklineOverbooked],
  );
  const hasOverbooked =
    worklineOverbooked.members > 0 ||
    worklineOverbooked.helpers > 0 ||
    worklineOverbooked.professionalStaff > 0;

  const availableMobile = useMemo(
    () =>
      view.mobileRemaining ?? {
        professionalStaff: Math.max(0, deployableCentral - usedCentral + Math.max(0, totalLocalStaff - usedLocalStaff) - eventLocked.professionalStaff),
        members: Math.max(0, availWorkforce.members - usedMembers - eventLocked.members),
        helpers: Math.max(0, availWorkforce.helpers - usedHelpers - eventLocked.helpers),
      },
    [view.mobileRemaining, deployableCentral, usedCentral, totalLocalStaff, usedLocalStaff, availWorkforce, usedMembers, usedHelpers, eventLocked],
  );

  const readinessChecklist = useMemo<QualitativeReadinessItem[]>(() => {
    if (view.phase !== 1) return [];
    const c = uprisingChecks(simState);
    const nr = nationalOrgReadiness(simState);
    const scaleGaps: string[] = [];
    if (nr.components.members < 1) scaleGaps.push('正式党员');
    if (nr.components.helpers < 1) scaleGaps.push('外围帮手');
    if (nr.components.staff < 1) scaleGaps.push('脱产骨干');
    if (nr.components.coverage < 1) scaleGaps.push('各地民生行业覆盖(补农区/公开民生线)');
    return [
      { key: 'window', label: '全国危机窗口', ok: c.window, hint: c.window ? undefined : '全国危机尚未成熟' },
      { key: 'scale', label: '全国党员与骨干规模', ok: c.scale, hint: c.scale ? undefined : `缺：${scaleGaps.join('、') || '持续壮大组织'}` },
      { key: 'organization', label: '跨区组织动员力', ok: c.organization, hint: c.organization ? undefined : '强化枢纽工厂、外围互助与地下网' },
      { key: 'awareness', label: '群众政治自觉', ok: c.awareness, hint: c.awareness ? undefined : '加强全面政治揭露与党报理论专刊' },
      { key: 'hubs', label: '枢纽工人控制', ok: c.hubs, hint: c.hubs ? undefined : '强攻首都/港口/能源等要地班组' },
      { key: 'soldiers', label: '基层军警分化', ok: c.soldiers, hint: c.soldiers ? undefined : '增派「基层军警瓦解」工作线' },
      { key: 'security', label: '地下保密安全', ok: c.security, hint: c.security ? undefined : '强化地下加密网与审查，压低泄密' },
    ];
  }, [simState, view.phase]);

  const eventResponses = orders.eventResponses ?? {};
  const undecidedCount = view.activeEvents.filter((ev) => {
    const key = ev.instanceId ?? ev.id;
    const resp = eventResponses[key];
    return !resp || (resp.choiceIds.length === 0 && !resp.declined);
  }).length;

  const urgentShortfallCount = useMemo(() => {
    let n = 0;
    for (const ev of view.activeEvents) {
      const key = ev.instanceId ?? ev.id;
      const picked = eventResponses[key]?.choiceIds ?? [];
      if (picked.length === 0) continue;
      const reqMap = new Map((ev.responseRequirements ?? []).map((r) => [r.choiceId, r]));
      for (const cid of picked) {
        if (reqMap.get(cid)?.canFulfill === false) n += 1;
      }
    }
    return n;
  }, [view.activeEvents, eventResponses]);

  const hotCadreCount = (view.cadreRoster ?? []).filter(
    (c) => c.status === 'active' && c.heatTone === 'danger',
  ).length;

  const sealedPressCount = (view.pressChannelStatus ?? []).filter((c) => c.sealed).length;
  const canPublishNow = view.canPublishEditorial !== false;

  const step1Done = undecidedCount === 0;
  const hasDeployAlert = hasOverbooked || urgentShortfallCount > 0 || (view.budgetPreview?.previewErrors?.length ?? 0) > 0;
  const step2Done = !hasDeployAlert || tasksCheckedTurn === view.turn;
  const step3Done = !canPublishNow || view.stage === 'act3b' || pressConfirmedThisTurn;
  const readyToAdvance = step1Done && step3Done;

  // 当前应执行的高亮步骤：自动随批件、核定工作线、签发报纸推进，齐备后直接点亮 ④ 推进
  const currentGuideStep: 1 | 2 | 3 | 4 = !step1Done
    ? 1
    : !step2Done
      ? 2
      : !step3Done
        ? 3
        : 4;

  const handleToggleEventChoice = (
    instanceId: string,
    eventId: string,
    choiceId: string,
    exclusionGroups: string[],
  ) => {
    const card = view.activeEvents.find((ev) => (ev.instanceId ?? ev.id) === instanceId);
    const reqMap = new Map((card?.responseRequirements ?? []).map((r) => [r.choiceId, r.exclusionGroups]));
    onUpdateOrders((prev) => {
      const curMap = { ...(prev.eventResponses ?? {}) };
      const curIds = curMap[instanceId]?.choiceIds ?? [];
      let nextIds: string[];
      if (curIds.includes(choiceId)) {
        nextIds = curIds.filter((id) => id !== choiceId);
      } else {
        const compatible = curIds.filter((id) => {
          const otherGroups = reqMap.get(id) ?? [`${eventId}:route`];
          return !otherGroups.some((g) => exclusionGroups.includes(g));
        });
        nextIds = [...compatible, choiceId];
      }
      if (nextIds.length > 0) {
        curMap[instanceId] = { choiceIds: nextIds, priority: 1, declined: false };
      } else {
        delete curMap[instanceId];
      }
      const nextLegacy = { ...prev.eventChoices };
      if (nextIds[0]) nextLegacy[eventId] = nextIds[0];
      else delete nextLegacy[eventId];
      return { ...prev, eventResponses: curMap, eventChoices: nextLegacy };
    });
  };

  const handleToggleEventDecline = (instanceId: string, eventId: string) => {
    onUpdateOrders((prev) => {
      const curMap = { ...(prev.eventResponses ?? {}) };
      const wasDeclined = Boolean(curMap[instanceId]?.declined);
      if (wasDeclined) {
        delete curMap[instanceId];
      } else {
        curMap[instanceId] = { choiceIds: [], priority: 0, declined: true };
      }
      const nextLegacy = { ...prev.eventChoices };
      delete nextLegacy[eventId];
      return { ...prev, eventResponses: curMap, eventChoices: nextLegacy };
    });
  };

  const handleDeclineAllRemaining = () => {
    onUpdateOrders((prev) => {
      const curMap = { ...(prev.eventResponses ?? {}) };
      const nextLegacy = { ...prev.eventChoices };
      for (const ev of view.activeEvents) {
        const instKey = ev.instanceId ?? ev.id;
        const resp = curMap[instKey];
        if (!resp || (resp.choiceIds.length === 0 && !resp.declined)) {
          curMap[instKey] = { choiceIds: [], priority: 0, declined: true };
          delete nextLegacy[ev.id];
        }
      }
      return { ...prev, eventResponses: curMap, eventChoices: nextLegacy };
    });
  };

  const masthead = view.pressMasthead ?? '《火种快报》';

  const handleTurnSubmit = () => {
    if (view.activeEvents.length > 0 && undecidedCount > 0) {
      soundManager.play('alert');
      setInboxResetNonce((n) => n + 1);
      openAndFocus('inbox');
      showToast(`尚有 ${undecidedCount} 封急件未批示，请选择方案或勾选「暂不介入」`);
      return;
    }

    const previewErrs = view.budgetPreview?.previewErrors ?? [];
    if (previewErrs.length > 0) {
      soundManager.play('alert');
      setTasksTabReq((cur) => ({ tab: 'stances_finance', nonce: cur.nonce + 1 }));
      openAndFocus('tasks');
      showToast(`草稿存在冲突：${previewErrs[0]}`);
      return;
    }

    // 防忘发报纸提醒：普通阶段首次未签发头版时弹开编辑部确认；起义之夜 6 小时快节奏直接按选定号外付印，不打断决战节奏
    if (
      canPublishNow &&
      view.stage !== 'act3b' &&
      !pressConfirmedThisTurn &&
      pressRemindBypassTurn !== view.turn
    ) {
      soundManager.play('switch');
      setPressRemindBypassTurn(view.turn);
      openAndFocus('press');
      showToast(`请先核对并签发本期 ${masthead} 头版（或再次点击推进，直接按当前选定头版付印）`);
      return;
    }

    const res = onEndTurn();
    if (res.ok) {
      setRevealing(false);
      setPreview(undefined);
      if (res.nextStage !== stage && !res.ended) setArchive(snapshot(stage, res.nextStage));
      else if (res.nextStage === stage) scan();
    }
    if (!res.ok) {
      soundManager.play('alert');
      setTasksTabReq((cur) => ({ tab: 'stances_finance', nonce: cur.nonce + 1 }));
      openAndFocus('tasks');
      showToast(`无法推进：${res.error}`);
      return;
    }
  };

  const saveAndNotify = () => {
    const result = onSaveGame();
    if (result.ok) showToast('值班记录已保存');
    else showToast(result.error ?? '保存失败，请导出本地备份。');
    return result.ok;
  };
  const assignCadre = (cid: string, wl: WorklineId | null) => {
    onAssignNamedCadre(cid, wl);
    showToast(wl ? '派驻安排已更新' : '已撤回骨干');
  };
  const fastStage = view.stage === 'act3a' || view.stage === 'act3b';

  const phaseHint =
    view.stage === 'act3b'
      ? `起义第 ${view.climaxView?.round ?? 0} 轮 · 集中主攻一至两项职能`
      : view.stage === 'act4'
        ? simState.p2.consolidationTurnsSurvived >= simState.p2.consolidationTargetTurns
          ? '巩固期已满 · 纯洁度不足，需开展评议与整顿'
          : `巩固 ${simState.p2.consolidationTurnsSurvived}/${simState.p2.consolidationTargetTurns} 月 · 保供、监督与整顿`
        : theme.directiveText;

  const desktopApps: Array<{
    key: WinKey;
    label: string;
    taskLabel: string;
    icon: React.ReactNode;
    smallIcon: React.ReactNode;
    badge?: number;
  }> = [
    { key: 'channel', label: '外部情报', taskLabel: '外部情报', icon: <TerminalIcon size={22} />, smallIcon: <TerminalIcon size={13} /> },
    { key: 'tasks', label: '部署与财务', taskLabel: '部署与财务', icon: <TaskBoardIcon size={22} />, smallIcon: <TaskBoardIcon size={13} />, badge: hasOverbooked ? 1 : undefined },
    {
      key: 'inbox',
      label: '紧急待办',
      taskLabel: `紧急待办 (${undecidedCount > 0 ? `${undecidedCount}待批` : '已批'})`,
      icon: <UrgentMailIcon size={22} />,
      smallIcon: <UrgentMailIcon size={13} />,
      badge: undecidedCount > 0 ? undecidedCount : undefined,
    },
    {
      key: 'cadres',
      label: '政党情况',
      taskLabel: `政党情况${hotCadreCount > 0 ? ` [${hotCadreCount}!]` : ''}`,
      icon: <CadreRosterIcon size={22} />,
      smallIcon: <CadreRosterIcon size={13} />,
      badge: hotCadreCount > 0 ? hotCadreCount : undefined,
    },
    {
      key: 'press',
      label: masthead.replace(/[《》]/g, ''),
      taskLabel: `${masthead}${!canPublishNow ? '' : !pressConfirmedThisTurn ? ' [待签发]' : ' ✓'}`,
      icon: <PressDeskIcon size={22} />,
      smallIcon: <PressDeskIcon size={13} />,
      badge: sealedPressCount > 0 ? sealedPressCount : canPublishNow && view.stage !== 'act3b' && !pressConfirmedThisTurn ? 1 : undefined,
    },
    {
      key: 'guide',
      label: '机要守则',
      taskLabel: '机要守则',
      icon: <span style={{ fontFamily: 'var(--font-mono)', fontSize: 16, fontWeight: 700, color: '#93c5fd' }}>TXT</span>,
      smallIcon: <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 700, color: '#93c5fd' }}>T</span>,
    },
  ];

  const openTaskbarApps = desktopApps.filter((app) => layouts[app.key].open);
  const showLastSummaryBanner = Boolean(view.lastTurnSummary && dismissedSummaryTurn !== view.turn);

  return (
    <div
      className="desktop-root"
      data-phase={phase}
      style={themeStyle(theme)}
      onPointerDownCapture={() => setKeyboardWin(null)}
      onFocusCapture={e => {
        const frame = e.target.closest<HTMLElement>('[data-window-id]');
        setKeyboardWin(frame ? frame.dataset.windowId as WinKey : null);
      }}
      onMouseDown={() => {
        setSelectedIcon(null);
        setStartMenuOpen(false);
      }}
    >
      <DesktopTooltip />
      {toast && <div className="floating-toast" role="status">
        <span>{toast}</span>
        <button className="win-ctrl-btn" aria-label="关闭提示" onClick={() => setToast(null)}>×</button>
      </div>}
      {refresh > 0 && <div key={refresh} className="os-refresh" aria-hidden="true" />}
      {archive && <PhaseTransitionOverlay key={archive.from + archive.to} archive={archive} date={view.dateLabel}
        onReveal={() => {
          setRevealing(true);
          if (archive.preview) setPreview(archive.to);
        }}
        onFinish={() => { setArchive(null); setHandover(n => n + 1); }} />}

      {/* 顶部精简状态栏 */}
      <header className="top-status-bar">
        <div className="status-bar-group">
          <div className="brand-chip">
            <TerminalIcon size={14} />
            <span>ISKRA-OS</span>
          </div>
          <span style={{ fontWeight: 700, color: '#f1f5f9', whiteSpace: 'nowrap' }}>{view.countryName}</span>
          <span key={'phase' + handover} className={handover ? 'act-pill os-flash' : 'act-pill'} title={theme.directiveText}>
            {theme.bannerTag}
          </span>
          {view.timeStepLabel && (
            <span className={`timestep-chip ${fastStage ? 'fast' : ''}`}>{view.timeStepLabel}</span>
          )}
          <span key={'date' + refresh} className={refresh ? 'date-chip os-flash' : 'date-chip'}>第 {view.turn} 期 · {view.dateLabel}</span>
        </div>

        <div className="status-bar-group">
          <button
            type="button"
            className="retro-btn small"
            title="清爽双窗布局（留出桌面壁纸空间）"
            onClick={() => {
              soundManager.play('switch');
              setLayouts(buildPresetLayouts(window.innerWidth, window.innerHeight, 'focus'));
              setFocusedWin('inbox');
            }}
          >
            双窗专注
          </button>
          <button
            type="button"
            className="retro-btn small"
            title="同时并排平铺密报、任务板与急件三个主窗"
            onClick={() => {
              soundManager.play('switch');
              setLayouts(buildPresetLayouts(window.innerWidth, window.innerHeight, 'triple'));
              setFocusedWin('tasks');
            }}
          >
            三窗平铺
          </button>
          <button type="button" data-sfx="none" className="retro-btn small" title="最小化所有窗口，查看桌面壁纸" onClick={minimizeAll}>
            显示桌面
          </button>
          <button
            type="button"
            className="retro-btn small"
            data-sfx="none"
            onClick={saveAndNotify}
          >
            保存
          </button>
          <button
            type="button"
            className={`retro-btn small ${confirmBackToMenu ? 'danger' : ''}`}
            data-sfx="none"
            title="保存值班记录后返回国家选择界面"
            onClick={() => {
              if (!confirmBackToMenu) {
                soundManager.play('alert');
                setConfirmBackToMenu(true);
                showToast('再次点击「确认换卷」将保存记录并返回选卷处');
                return;
              }
              soundManager.play('click');
              setConfirmBackToMenu(false);
              if (saveAndNotify()) onBackToMenu();
            }}
          >
            {confirmBackToMenu ? '确认换卷' : '换案卷'}
          </button>
        </div>
      </header>

      {/* 动态四步行动指引条：自动从 ① 跳到 ② → ③（签发报刊防漏发）→ ④ */}
      <div className="turn-guide-bar" onMouseDown={(e) => e.stopPropagation()}>
        <div className="turn-step-chips">
          <button
            type="button"
            data-sfx="none"
            className={`step-chip-btn ${currentGuideStep === 1 ? 'current' : step1Done ? 'done' : 'pending'}`}
            onClick={() => openAndFocus('inbox')}
          >
            ① 批急件 {undecidedCount > 0 ? `(${undecidedCount}待批)` : '✓'}
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            data-sfx="none"
            className={`step-chip-btn ${hasOverbooked ? 'pending' : currentGuideStep === 2 ? 'current' : step2Done ? 'done' : ''}`}
            onClick={() => openAndFocus('tasks')}
          >
            ② 核定部署 {hasOverbooked ? '(临时借调)' : step2Done ? '✓' : ''}
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            data-sfx="none"
            className={`step-chip-btn ${currentGuideStep === 3 ? 'current' : step3Done ? 'done' : 'pending'}`}
            onClick={() => openAndFocus('press')}
          >
            ③ 签发{masthead} {!canPublishNow ? '(休刊)' : step3Done ? '✓' : '(待签发)'}
          </button>
          <span aria-hidden="true">→</span>
          <button
            type="button"
            data-sfx="none"
            className={`step-chip-btn ${currentGuideStep === 4 ? 'ready-go' : ''}`}
            onClick={() => {
              if (!step1Done) {
                soundManager.play('alert');
                setInboxResetNonce((n) => n + 1);
                openAndFocus('inbox');
                showToast(`尚有 ${undecidedCount} 封急件未批示，请选择方案或勾选「暂不介入」`);
                return;
              }
              handleTurnSubmit();
            }}
          >
            {readyToAdvance ? '④ 推进局势 ▶' : '④ 推进局势'}
          </button>
        </div>
        <span className="phase-hint" title={theme.directiveText}>
          {preview ? theme.directiveText : phaseHint}
        </span>
      </div>

      {/* 非遮挡式上期回执条：置于桌面主工作区正上方，绝不盖住任何窗口标题栏，零点击即可继续决策 */}
      {showLastSummaryBanner && view.lastTurnSummary && (
        <div
          className={`turn-summary-dock ${view.lastTurnSummary.enemyActionLines.length > 0 ? 'has-raid' : ''}`}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="turn-summary-dock-main">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
              <strong style={{ color: view.lastTurnSummary.enemyActionLines.length > 0 ? '#fca5a5' : '#86efac', fontSize: 11.5, whiteSpace: 'nowrap' }}>
                {view.lastTurnSummary.enemyActionLines.length > 0
                  ? `⚠ 第 ${view.lastTurnSummary.turn} 期回执与敌情反扑`
                  : `✓ 第 ${view.lastTurnSummary.turn} 期回执`}
              </strong>
              <span style={{ color: '#e2e8f0', fontSize: 11.5 }}>{view.lastTurnSummary.resourceLine}</span>
              {view.lastTurnSummary.eventDigestLine && (
                <span style={{ color: '#fcd34d', fontSize: 11 }}>{view.lastTurnSummary.eventDigestLine}</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                className="retro-btn small"
                aria-expanded={summaryExpanded}
                onClick={() => {
                  soundManager.play('tick');
                  setSummaryExpanded((v) => !v);
                }}
              >
                {summaryExpanded ? '收起' : '展开'}
              </button>
              <button
                type="button"
                className="retro-btn small"
                title="隐藏上期回执"
                data-sfx="none"
                onClick={() => {
                  setDismissedSummaryTurn(view.turn);
                }}
              >
                ×
              </button>
            </div>
          </div>

          {view.lastTurnSummary.manpowerLine && (
            <div style={{ color: '#86efac', fontSize: 10.5, marginTop: 2 }}>
              归队：{view.lastTurnSummary.manpowerLine}
            </div>
          )}

          {view.lastTurnSummary.enemyActionLines.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
              {view.lastTurnSummary.enemyActionLines.map((line, i) => (
                <div key={i} className="enemy-strike-alert" style={{ marginTop: 0, padding: '3px 7px' }}>
                  ⚡ 敌方主动出击：{line}
                </div>
              ))}
            </div>
          )}

          <div className="summary-details" aria-hidden={!summaryExpanded}>
            <div>
              报刊：{view.lastTurnSummary.pressLine} ｜ 实效：{view.lastTurnSummary.worklineLine} ｜ 态势：{view.lastTurnSummary.shiftLine}
            </div>
          </div>
        </div>
      )}

      {/* Windows 桌面主工作区 */}
      <main className="desktop-workspace">

        <nav className="desktop-icons-column" aria-label="桌面图标">
          {desktopApps.map((app) => {
            const isSelected = selectedIcon === app.key;
            const isOpen = layouts[app.key].open;
            return (
              <button
                key={app.key}
                type="button"
                data-desktop-icon={app.key}
                data-sfx="none"
                aria-pressed={isSelected}
                className={`desktop-icon-tile ${isSelected ? 'selected' : ''}`}
                title={`${app.label}（单击选中，双击或按 Enter 打开）`}
                onMouseDown={(e) => { e.stopPropagation(); setStartMenuOpen(false); }}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedIcon(app.key);
                }}
                onDoubleClick={(e) => launchFromDesktop(app.key, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!e.repeat) launchFromDesktop(app.key, e.currentTarget);
                  }
                }}
              >
                <span className="desktop-icon-glyph">{app.icon}</span>
                <span className="desktop-icon-label">{app.label}</span>
                {app.badge !== undefined && <span className="desktop-icon-badge">{app.badge}</span>}
                {isOpen && <span className="desktop-icon-open-dot" title="窗口已打开" />}
              </button>
            );
          })}
        </nav>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="channel"
          title="外部情报与社会局势"
          icon={<TerminalIcon size={15} />}
          layout={layouts.channel}
          focused={focusedWin === 'channel'}
          active={activeWindowId === 'channel'}
          onFocus={() => openAndFocus('channel')}
          onMove={(x, y) => moveWindow('channel', x, y)}
          onResize={(x, y, w, h) => resizeWindow('channel', x, y, w, h)}
          onMinimize={() => minimizeWindow('channel')}
          onToggleMaximize={() => toggleMaximize('channel')}
          onClose={() => closeWindow('channel')}
        >
          <EncryptedChannelWindow view={view} />
        </WindowFrame>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="tasks"
          title={view.stage === 'act3b' ? '★ 起义之夜总指挥台' : '部署与财务'}
          icon={<TaskBoardIcon size={15} />}
          layout={layouts.tasks}
          focused={focusedWin === 'tasks'}
          active={activeWindowId === 'tasks'}
          urgent={view.stage === 'act3b' || hasOverbooked}
          minWidth={360}
          onFocus={() => openAndFocus('tasks')}
          onMove={(x, y) => moveWindow('tasks', x, y)}
          onResize={(x, y, w, h) => resizeWindow('tasks', x, y, w, h)}
          onMinimize={() => minimizeWindow('tasks')}
          onToggleMaximize={() => toggleMaximize('tasks')}
          onClose={() => closeWindow('tasks')}
        >
          <TaskBoardWindow
            view={view}
            orders={orders}
            requestedTab={tasksTabReq.tab}
            requestedTabNonce={tasksTabReq.nonce}
            deployableCentral={deployableCentral}
            usedCentral={usedCentral}
            totalLocalStaff={totalLocalStaff}
            usedLocalStaff={usedLocalStaff}
            availableWorkforce={availWorkforce}
            usedMembers={usedMembers}
            usedHelpers={usedHelpers}
            eventLocked={eventLocked}
            worklineOverbooked={worklineOverbooked}
            activeCampaigns={simState.strategicNetwork.campaigns}
            nextFundingHour={simState.finance.nextFundingHour}
            currentHour={simState.clock.elapsedHours}
            donationAdvance={simState.finance.donationAdvance}
            readinessChecklist={readinessChecklist}
            step2Highlighted={currentGuideStep === 2}
            urgentShortfallCount={urgentShortfallCount}
            masthead={masthead}
            onConfirmDeploymentAndNext={() => {
              showToast('部署已核定，请审阅本期头版');
              setTasksCheckedTurn(view.turn);
              openAndFocus('press');
            }}
            onCompressWorklinesToFit={() => {
              setTasksCheckedTurn(view.turn);
              onCompressWorklinesToFit();
              showToast('已按急件扣减后的剩余兵力按比例压缩各工作线。');
            }}
            onUpdateAllocation={(id: WorklineId, next: WorklineAllocation) => {
              if (!next.members && !next.helpers && !next.localStaff) showToast('该线人员已撤回机动池');
              setTasksCheckedTurn(view.turn);
              onUpdateOrders((prev) => ({
                ...prev,
                reserveMembers: 0,
                reserveHelpers: 0,
                allocations: { ...prev.allocations, [id]: next },
              }));
            }}
            onUpdateWorklineFocusRegion={(id: WorklineId, region: RegionRoleTag | null) => {
              setTasksCheckedTurn(view.turn);
              onUpdateOrders((prev) => ({
                ...prev,
                worklineFocusRegions: { ...(prev.worklineFocusRegions ?? {}), [id]: region },
              }));
            }}
            onUpdateDiplomacyTarget={(factionId: ExternalFactionId | null) => {
              setTasksCheckedTurn(view.turn);
              onUpdateOrders((prev) => ({
                ...prev,
                diplomacyTargetFaction: factionId,
              }));
            }}
            onAddCadreToWorkline={(wl, cid) => {
              setTasksCheckedTurn(view.turn);
              assignCadre(cid, wl);
            }}
            onRemoveCadreFromWorkline={(wl, cid) => {
              setTasksCheckedTurn(view.turn);
              onRemoveCadreFromWorkline(wl, cid);
              showToast('已撤回骨干');
            }}
            onResetAllocations={() => { setTasksCheckedTurn(view.turn); onResetAllocations(); }}
            onAutoDistribute={() => {
              setTasksCheckedTurn(view.turn);
              onAutoDistribute();
              showToast('已按目前局势重新排班。急件优先，请核对各线实际出勤。');
            }}
            onToggleBeginClimax={() => {
              setTasksCheckedTurn(view.turn);
              onUpdateOrders((prev) => {
                const nextReq = prev.transitionRequest === 'begin_climax' ? 'none' : 'begin_climax';
                return { ...prev, transitionRequest: nextReq };
              });
            }}
            onUpdateClimaxOrders={(next: ClimaxOrder[]) => { setTasksCheckedTurn(view.turn); onUpdateOrders((prev) => ({ ...prev, climaxOrders: next })); }}
            onUpdateEmergencyFunding={(next: EmergencyFundingOrder[]) => { setTasksCheckedTurn(view.turn); onUpdateOrders((prev) => ({ ...prev, emergencyFunding: next })); }}
          />
        </WindowFrame>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="inbox"
          title={`紧急待办 (${view.activeEvents.length})`}
          icon={<UrgentMailIcon size={15} />}
          layout={layouts.inbox}
          focused={focusedWin === 'inbox'}
          active={activeWindowId === 'inbox'}
          urgent={undecidedCount > 0}
          onFocus={() => openAndFocus('inbox')}
          onMove={(x, y) => moveWindow('inbox', x, y)}
          onResize={(x, y, w, h) => resizeWindow('inbox', x, y, w, h)}
          onMinimize={() => minimizeWindow('inbox')}
          onToggleMaximize={() => toggleMaximize('inbox')}
          onClose={() => closeWindow('inbox')}
        >
          <UrgentInboxWindow
            turn={view.turn}
            resetFilterNonce={inboxResetNonce}
            events={view.activeEvents}
            eventResponses={eventResponses}
            availableMobile={availableMobile}
            eventLocked={eventLocked}
            workforceBreakdown={view.workforceBreakdown}
            emergencyCost={view.budgetPreview?.expenses.emergencyResponses ?? 0}
            fundingWarning={view.budgetPreview?.warnings.find(w=>w.startsWith('急件签批提醒'))}
            onToggleChoice={handleToggleEventChoice}
            onToggleDecline={handleToggleEventDecline}
            onDeclineAllRemaining={handleDeclineAllRemaining}
            onGoToTasks={() => openAndFocus('tasks')}
            onGoToPress={() => openAndFocus('press')}
          />
        </WindowFrame>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="cadres"
          title="政党情况"
          icon={<CadreRosterIcon size={15} />}
          layout={layouts.cadres}
          focused={focusedWin === 'cadres'}
          active={activeWindowId === 'cadres'}
          urgent={hotCadreCount > 0}
          onFocus={() => openAndFocus('cadres')}
          onMove={(x, y) => moveWindow('cadres', x, y)}
          onResize={(x, y, w, h) => resizeWindow('cadres', x, y, w, h)}
          onMinimize={() => minimizeWindow('cadres')}
          onToggleMaximize={() => toggleMaximize('cadres')}
          onClose={() => closeWindow('cadres')}
        >
          <CadreRosterWindow
            view={view}
            orders={orders}
            onAssignCadre={assignCadre}
            onToggleDirective={onToggleCadreDirective}
            onChangePartyRuleMode={(mode: PartyRuleMode) => onUpdateOrders((prev) => ({ ...prev, partyRuleMode: mode }))}
            onChangePurge={(purge: PurgeAction) => onUpdateOrders((prev) => ({ ...prev, purgeAction: purge }))}
            onBreakMerger={(fid: ExternalFactionId) => {
              onUpdateOrders((prev) => ({
                ...prev,
                factionRelations: { ...prev.factionRelations, [fid]: 'independent' },
              }));
              showToast('已拟定公开声明与该党划清界限，推进后恢复独立周旋姿态。');
            }}
            onOpenUrgentInbox={() => openAndFocus('inbox')}
          />
        </WindowFrame>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="press"
          title={`${masthead} 编辑部`}
          icon={<PressDeskIcon size={15} />}
          layout={layouts.press}
          focused={focusedWin === 'press'}
          active={activeWindowId === 'press'}
          urgent={sealedPressCount > 0}
          onFocus={() => openAndFocus('press')}
          onMove={(x, y) => moveWindow('press', x, y)}
          onResize={(x, y, w, h) => resizeWindow('press', x, y, w, h)}
          onMinimize={() => minimizeWindow('press')}
          onToggleMaximize={() => toggleMaximize('press')}
          onClose={() => closeWindow('press')}
        >
          <EditorialPressWindow
            view={view}
            selectedTopic={orders.editorialTopic ?? view.recommendedEditorialTopics?.[0] ?? 'offshore_debt_parasites'}
            selectedChannel={orders.editorialChannel ?? view.lastEditorialChannel ?? 'encrypted_mirror'}
            pressConfirmedThisTurn={pressConfirmedThisTurn}
            onChangeTopic={(topic: EditorialTopicId) => onUpdateOrders((prev) => ({ ...prev, editorialTopic: topic }))}
            onChangeChannel={(ch: PressChannelId) => onUpdateOrders((prev) => ({ ...prev, editorialChannel: ch }))}
            onConfirmPress={() => {
              onConfirmPress();
              scan();
              showToast(`已签发本期 ${masthead} 头版，核对无误后点击「推进局势」即可进入下一周期。`);
            }}
            onConfirmAndClose={() => {
              onConfirmPress();
              scan();
              closeWindow('press');
              showToast(`已签发本期 ${masthead} 头版，点击「④ 推进局势」即可进入下一周期。`);
            }}
          />
        </WindowFrame>

        <WindowFrame
          onMotionEnd={finishMotion}
          id="guide"
          title="机要守则"
          icon={<TerminalIcon size={15} />}
          layout={layouts.guide}
          focused={focusedWin === 'guide'}
          active={activeWindowId === 'guide'}
          onFocus={() => openAndFocus('guide')}
          onMove={(x, y) => moveWindow('guide', x, y)}
          onResize={(x, y, w, h) => resizeWindow('guide', x, y, w, h)}
          onMinimize={() => minimizeWindow('guide')}
          onToggleMaximize={() => toggleMaximize('guide')}
          onClose={() => closeWindow('guide')}
        >
          <div className="win-pane-shell">
            <div className="win-pinned-header">
              <strong style={{ fontSize: 12.5, color: '#fde68a' }}>中枢工作要领</strong>
            </div>
            <div className="win-scroll-area" style={{ fontSize: 12.5, lineHeight: 1.72, color: '#cbd5e1' }}>
              <p style={{ marginTop: 0 }}>
                <strong>1. 先急件、再部署、后签报、终推进。</strong> 「紧急待办」中的方案会立即锁定人力与经费。兵力不足可先观望，但放任搜捕可能导致人员被捕。双击「部署与财务」调整工作线，查看局势与出勤共同形成的斗争姿态。在 {masthead} 签发本期头版后，点击「推进局势」。
              </p>
              <p>
                <strong>2. 工作线的职责与人员：</strong> {view.phase===2?'执政工作线按公共服务、行政协调和独立复核安排专长人员；同线多人不等于风险，需明确职责。':'每条工作线有不同人员和资源要求；按实际工作量安排对口专长并关注风险提示。'} 党内组织与政党信息均在「政党情况」查阅。
              </p>
              <p>
                <strong>3. 议会与政党双向互动：</strong> 你在「紧急待办」中的议会与政治表态直接塑造我方路线与各党对我方的态度；工作线「外部派别统战」可指定主攻目标党，放大揭露其失信与接纳离队基层的实效。
              </p>
              <p style={{ marginBottom: 0 }}>
                <strong>4. 变速决战与保供巩固。</strong> 筑网期按季推进，危机发酵后改为每 30 日一期，决战窗口每 3 日一期。起义之夜每 6 小时一班；掌权后保留 24 个自然月巩固期，前六个月按月，后十八个月按季呈现决策。
              </p>
            </div>
          </div>
        </WindowFrame>

        {startMenuOpen && (
          <div className="start-menu-popup" onMouseDown={(e) => e.stopPropagation()}>
            <div className="start-menu-header">ISKRA-OS // 值班目录</div>
            <div className="start-menu-list">
              {desktopApps.map((app) => (
                <button
                  key={app.key}
                  type="button"
                  className="start-menu-item"
                  data-sfx="none"
                  onClick={() => openAndFocus(app.key)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {app.smallIcon}
                    <span>{app.taskLabel}</span>
                  </span>
                  <span style={{ fontSize: 10, color: '#64748b', fontFamily: 'var(--font-mono)' }}>
                    {layouts[app.key].open ? '已开' : '打开'}
                  </span>
                </button>
              ))}
              <div className="start-menu-divider" />
              <button
                type="button"
                className="start-menu-item"
                onClick={() => {
                  soundManager.play('switch');
                  setStartMenuOpen(false);
                  setLayouts(buildPresetLayouts(window.innerWidth, window.innerHeight, 'focus'));
                }}
              >
                <span>切换双窗专注布局</span>
              </button>
              <button
                type="button"
                className="start-menu-item"
                onClick={() => {
                  soundManager.play('switch');
                  setStartMenuOpen(false);
                  setLayouts(buildPresetLayouts(window.innerWidth, window.innerHeight, 'triple'));
                }}
              >
                <span>切换三窗平铺布局</span>
              </button>
              <button type="button" data-sfx="none" className="start-menu-item"
                onClick={() => { setStartMenuOpen(false); saveAndNotify(); }}>
                <span>保存值班记录</span>
              </button>
              <RecordFiles onImport={onImport} onExport={onExport} />
            </div>
          </div>
        )}
      </main>

      {/* 底部标准任务栏（含 5 档音量条与试音键） */}
      <footer className="bottom-taskbar" onMouseDown={(e) => e.stopPropagation()}>
        <div className="taskbar-windows">
          <button
            type="button"
            className={`start-menu-btn ${startMenuOpen ? 'active' : ''}`}
            onClick={() => { soundManager.play('click'); setStartMenuOpen((v) => !v); }}
          >
            <span>⊞</span>
            <span>开始</span>
          </button>

          {openTaskbarApps.map((item) => {
            const isActive = !layouts[item.key].minimized && activeWindowId === item.key;
            const isMinimized = layouts[item.key].minimized;
            return (
              <button
                key={item.key}
                type="button"
                data-sfx="none"
                data-taskbar-key={item.key}
                className={`taskbar-btn ${isActive ? 'active' : ''} ${
                  (item.key === 'inbox' && undecidedCount > 0) ||
                  (item.key === 'cadres' && hotCadreCount > 0) ||
                  (item.key === 'press' && sealedPressCount > 0)
                    ? 'urgent-badge'
                    : ''
                }`}
                style={isMinimized ? { opacity: 0.65 } : undefined}
                onClick={() => toggleFromTaskbar(item.key)}
              >
                {item.smallIcon}
                <span>{item.taskLabel}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div className="volume-bar-group" title={`终端音效音量档位：${volumeLevel}/5`}>
            <button
              type="button"
              data-sfx="none"
              className="retro-btn small"
              style={{ height: 20, padding: '0 5px' }}
              title={muted ? '取消静音' : '静音'}
              onClick={() => {
                const nextMuted = soundManager.toggleMute();
                setMuted(nextMuted);
                setVolumeLevel(soundManager.getVolumeLevel());
                if (!nextMuted) soundManager.play('click');
              }}
            >
              <SpeakerIcon size={12} muted={muted} />
            </button>
            {[1, 2, 3, 4, 5].map((lv) => (
              <button
                key={lv}
                type="button"
                data-sfx="none"
                aria-label={`音量档位 ${lv}`}
                className={`volume-pip-btn ${!muted && volumeLevel >= lv ? 'active' : ''}`}
                onClick={() => {
                  const applied = soundManager.setVolumeLevel(lv);
                  setVolumeLevel(applied);
                  setMuted(soundManager.isMuted());
                  soundManager.play('tick');
                }}
              />
            ))}
            <button
              type="button"
              data-sfx="none"
              className="retro-btn small"
              style={{ height: 20, padding: '0 6px', fontSize: 10.5 }}
              title="立刻播放终端电传试音，核验扬声器发声"
              onClick={() => {
                soundManager.playTestTone();
                setMuted(soundManager.isMuted());
                setVolumeLevel(soundManager.getVolumeLevel());
              }}
            >
              试音
            </button>
          </div>

          <button
            type="button"
            data-sfx="none"
            className={`retro-btn ${
              view.stage === 'act3b' || orders.transitionRequest === 'begin_climax' ? 'danger' : 'primary'
            }`}
            onClick={() => handleTurnSubmit()}
            style={{ height: 28, padding: '0 14px', fontSize: 12.5 }}
          >
            {view.stage === 'act3b'
              ? `🔥 执行起义第 ${(view.climaxView?.round ?? 0) + 1} 轮 (6小时) ▶`
              : orders.transitionRequest === 'begin_climax'
                ? '★ 下达起义决断令 ▶'
                : `推进局势 · ${view.timeStepLabel ?? '下周期'}${undecidedCount > 0 ? ` (${undecidedCount}待批)` : ''} ▶`}
          </button>
        </div>
      </footer>

      {view.ending && (
        <PostGameDebriefModal
          debrief={view.ending}
          countryName={view.countryName}
          onRestartSame={onRestartSame}
          onBackToMenu={onBackToMenu}
        />
      )}
    </div>
  );
};
