import React, { useRef } from 'react';
import type { V4State } from '@data/schema/data_contract';
import { buildClientView, createDefaultOrders, deserializeState, formatDate, listCountries, serializeState } from '@engine/index';

export const SAVE_KEY = 'iskra_os_saved_state_v4';
export const LEGACY_KEY = 'iskra_os_saved_state_v2';
export type SaveResult = { ok: boolean; error?: string };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readRecord(store: Store): string | null {
  return store.getItem(SAVE_KEY) ?? store.getItem(LEGACY_KEY);
}

export function inspectRecord(raw: string) {
  let source;
  try { source = JSON.parse(raw); }
  catch { throw new Error('文件不是完整的 JSON，可能已被截断。'); }
  const version = source?.schemaVersion;
  if (version !== undefined && ![2, 3, 4].includes(version)) throw new Error('此记录的版本无法识别。');
  if (version !== 4 && (source?.finance || source?.organization || source?.clock)) {
    throw new Error('记录版本与账簿不相符。');
  }
  const state = deserializeState(raw);
  const country = listCountries().find(c => c.id === state.countryId);
  if (!country || state.countryName !== country.codeName) throw new Error('国别与卷宗不符。');
  if (!state.nationalScale || !Array.isArray(state.recentResolvedLogs) ||
    state.history.some(h => !Number.isSafeInteger(h.turn) || !Array.isArray(h.keyEventTitles)) ||
    state.reportHistory.some(r => ![r.sender, r.title, r.body, r.reliabilityNote].every(v => typeof v === 'string'))) {
    throw new Error('国情、回执或历期记录缺损。');
  }
  const end = state.ending;
  if (end !== null && (!end || !end.declassifiedMetrics || !Array.isArray(end.history) ||
    ![end.title, end.subtitle, end.epilogue].every(v => typeof v === 'string') ||
    !Array.isArray(end.causalAutopsy) || end.causalAutopsy.some(row =>
      !['decisive_asset','fatal_drag','turning_point'].includes(row.verdict) ||
      typeof row.factor !== 'string' || typeof row.explanation !== 'string'))) {
    throw new Error('终卷缺页，无法核对。');
  }
  // 迁移、排班和首屏都在副本上完成，不能拿未能打开的档案替换现有记录。
  const orders = createDefaultOrders(state);
  buildClientView(state, orders);
  const preview = [country.codeName, '第 ' + state.turn + ' 期', formatDate(state.clock),
    version === 4 ? '第 4 版' : '旧版，载入时将转换'].join(' · ');
  return { state, orders, preview };
}

export function confirmImport(record: ReturnType<typeof inspectRecord>,
  confirm: (preview: string) => boolean, store?: Store): SaveResult | null {
  const prompt = '即将导入\n' + record.preview + '\n确认后会替换本地存档和当前值班进度，未签发的安排将丢失。是否继续？';
  return confirm(prompt) ? saveRecord(record.state, store) : null;
}

export function saveRecord(state: V4State, store?: Store): SaveResult {
  let previous: string | null = null;
  let wrote = false;
  try {
    store ??= window.localStorage;
    const next = serializeState(state);
    previous = store.getItem(SAVE_KEY);
    store.setItem(SAVE_KEY, next);
    wrote = true;
    if (store.getItem(SAVE_KEY) !== next) throw new Error('写后核对不符');
    return { ok: true };
  } catch {
    // setItem 抛错时浏览器不会替换旧值。写入后再出错则尝试还原并复核。
    if (wrote && previous !== null && store) {
      try {
        store.setItem(SAVE_KEY, previous);
        if (store.getItem(SAVE_KEY) !== previous) throw new Error();
      } catch {
        return { ok: false, error: '保存失败，无法确认上次记录是否完整，请立即导出本地备份。' };
      }
    }
    return { ok: false, error: previous !== null
      ? '保存失败，上次成功记录仍在，请导出本地备份。'
      : '保存失败，请检查浏览器存储权限或剩余空间，并导出本地备份。' };
  }
}

export function exportRecord(raw: string, name = '火种值班记录') {
  const href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = name + '.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function RecordFiles({ onImport, onExport, original = false }: {
  onImport: (file: File) => void; onExport?: () => void; original?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="record-files">
    {onExport && <button type="button" className="retro-btn small" data-sfx="none" onClick={onExport}
      title="恢复副本含内部记录，请妥善保管，只在本机使用">
      {original ? '导出原始存档副本' : '导出存档（JSON）'}
    </button>}
    <input ref={input} type="file" hidden accept=".json,application/json" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) onImport(file);
    }} />
    <button type="button" className="retro-btn small" data-sfx="none" onClick={() => input.current?.click()}>导入存档</button>
  </div>;
}
