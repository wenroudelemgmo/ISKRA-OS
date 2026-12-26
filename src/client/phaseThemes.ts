import type { SimulationStage } from '@data/schema/data_contract';
import type { CSSProperties } from 'react';

export type Archive = {
  from: SimulationStage; to: SimulationStage; turn: number; date: string;
  funds: number; members: number; helpers: number; preview?: boolean;
};

const grid = (size: number) =>
  `repeating-linear-gradient(90deg,#a4c8cc0b 0 1px,transparent 1px ${size}px),
   repeating-linear-gradient(#a4c8cc0b 0 1px,transparent 1px ${size}px)`;
const dots = 'radial-gradient(#cbd5e116 1px, transparent 1px) 0 0 / 9px 9px';

function logs(channel: string) {
  return (a: Archive): string[] => [
    '[ARCHIVE] ' + PHASE_THEME_CONFIG[a.from].bannerTag + '  /  第 ' + a.turn + ' 期',
    '[DATE]    ' + a.date + '  /  交接前快照',
    '[LEDGER]  经费 ' + a.funds.toLocaleString('zh-CN') + ' 元',
    '[ROSTER]  党员 ' + a.members + ' 人',
    '[AUX]     帮手 ' + a.helpers + ' 人',
    '[ARCHIVE] 旧期案卷封存 ........ OK',
    '[KERNEL]  切换运行态势  ' + a.from.toUpperCase() + ' > ' + a.to.toUpperCase(),
    '[SYSTEM]  核对时钟与值班表 .... OK',
    '[LINK]    接通' + channel,
    '[READY]   新指令已载入',
  ];
}

type Theme = {
  accentColor: string; titleBarActiveBg: string; bannerTag: string; directiveText: string;
  modules: string; bgPattern: string; crtIntensity: number; bootLogs: ReturnType<typeof logs>;
};

export const PHASE_THEME_CONFIG: Record<SimulationStage, Theme> = {
  act1: {
    accentColor: '#85d9c5', titleBarActiveBg: '#18514c', bannerTag: '地下筑网与国情摸底',
    directiveText: '扎根基层，培养骨干，保持收支平衡。', modules: '按季值班 · 密报核实 / 常设工作线 / 书社收支',
    bgPattern: grid(24), crtIntensity: 0.025, bootLogs: logs('地下联络网'),
  },
  act2: {
    accentColor: '#f4cb79', titleBarActiveBg: '#664716', bannerTag: '危机发酵与多方角逐',
    directiveText: '按月核查危机动向，防范查封，保存骨干。', modules: '按月值班 · 急件分派 / 派别关系 / 斗争姿态',
    bgPattern: dots, crtIntensity: 0.03, bootLogs: logs('危机值班台'),
  },
  act3a: {
    accentColor: '#ffd1a1', titleBarActiveBg: '#76402a', bannerTag: '决断窗口',
    directiveText: '核对起义条件，查明军警动向与联络风险。', modules: '短周期值班 · 形势姿态与财务 / 起义条件核对',
    bgPattern: grid(16), crtIntensity: 0.035, bootLogs: logs('决断值班台'),
  },
  act3b: {
    accentColor: '#ffaaa5', titleBarActiveBg: '#722d35', bannerTag: '起义之夜',
    directiveText: '逐班下令，集中力量接管关键职能。', modules: '每班 6 小时 · 总指挥台 / 四大战区急件',
    bgPattern: grid(12), crtIntensity: 0.04, bootLogs: logs('起义总指挥台'),
  },
  act4: {
    accentColor: '#aed3ee', titleBarActiveBg: '#304f6c', bannerTag: '接管与重建',
    directiveText: '稳住城市供应，监督生产，完成二十四个月巩固任务。', modules: '先按月后按季 · 城市保供 / 专家监督 / 国库核算',
    bgPattern: dots, crtIntensity: 0.028, bootLogs: logs('重建值班台'),
  },
};

export function themeStyle(t: Theme) {
  return {
    '--os-accent': t.accentColor, '--os-win-active-bg': t.titleBarActiveBg,
    '--os-pattern': t.bgPattern, '--os-crt': t.crtIntensity,
  } as CSSProperties;
}
