import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState, createDefaultOrders, stepTurn, listCountries, buildClientView, serializeState } from '../index';
import { debrief } from '../phaseAndEndings';
import { confirmImport, inspectRecord, LEGACY_KEY, readRecord, SAVE_KEY, saveRecord } from '../../client/saveRecords';
import { BootAndBriefing } from '../../client/components/BootAndBriefing';
import { EncryptedChannelWindow, NationalRegister } from '../../client/components/EncryptedChannelWindow';
import { PostGameDebriefModal } from '../../client/components/PostGameDebriefModal';

const countries = listCountries();
const fresh = () => createInitialState(countries[0].id, 712);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const noop = () => {};
const metaWords = /单一事件|已登记故事后续|已核日历|当事方说法|议案与议程|领域来报|已核局势|推演终端|底层态势|加密存档|暗箱|已触发重大局势|[POX]\d|0[–-]100/;

describe('国情底册和终端', () => {
  it.each(countries)('$codeName 各口径分别守恒，职业分母由读者选择', c => {
    const view = buildClientView(createInitialState(c.id, 18));
    const profile = view.nationalProfile;
    const d = profile.demographics;
    expect(d.adults * 10000).toBe(c.nationalScale.adultPopulation);
    expect(d.laborForce * 10000).toBe(c.nationalScale.laborForce);
    expect(d.employed + d.unemployed).toBe(d.laborForce);
    expect(d.laborForce + d.outsideLaborForce).toBe(d.total);
    for (const set of [d.sectors, d.occupations, d.employmentStatus, profile.livelihoods]) {
      expect(set.every(n => Number.isInteger(n) && n > 0)).toBe(true);
      expect(sum(set)).toBe(set === profile.livelihoods ? d.total : d.employed);
    }
    expect(profile.resources.length).toBeGreaterThanOrEqual(3);
    expect(profile.groups).toHaveLength(15);
    expect(sum(profile.groups.map(g => g.people))).toBe(d.employed * 10000);
    for (const g of profile.groups) {
      expect(view.dualDossier.byClass.some(r => r.id === g.byClass)).toBe(true);
      expect(view.dualDossier.byOccupation.some(r => r.id === g.byOccupation)).toBe(true);
    }
    const html = renderToStaticMarkup(createElement(EncryptedChannelWindow, { view }));
    expect(html).toContain('国情与产业');
    expect(html).not.toMatch(metaWords);
    for (const initial of ['employed', 'laborForce', 'total'] as const) {
      const base = { employed: '就业人口', laborForce: '劳动力', total: '全国总人口' }[initial];
      const register = renderToStaticMarkup(createElement(NationalRegister, { profile, initial }));
      expect(register).toContain('占' + base + ' ' + (d.occupations[0] * 100 / d[initial]).toFixed(1) + '%');
      expect(register).not.toMatch(metaWords);
    }
  });

  it('开卷、异常和归档的实际标记不泄漏过程标签或隐藏读数', () => {
    const html = renderToStaticMarkup(createElement(BootAndBriefing, {
      countries, hasSavedGame: true, onStartGame: noop, onResumeSaved: noop, onImport: noop,
      onExportOriginal: noop, recordError: '未能读取，原件已保留。',
    }));
    expect(html).toContain('导出原始存档副本');
    expect(html).not.toMatch(metaWords);
    let state = fresh();
    state = stepTurn(state, createDefaultOrders(state));
    state = stepTurn(state, createDefaultOrders(state));
    expect(inspectRecord(serializeState(state)).state.turn).toBe(state.turn);
    state.ending = debrief(state, 'adventurist_defeat');
    state.ending.causalAutopsy[0].explanation += '物价压力 35，资本外逃 45，财政缺口 32。';
    const end = renderToStaticMarkup(createElement(PostGameDebriefModal, {
      debrief: buildClientView(state).ending!, countryName: state.countryName,
      onRestartSame: noop, onBackToMenu: noop,
    }));
    expect(end).toContain('党史档案馆');
    expect(end).toContain('各期结余与人手');
    expect(end).not.toMatch(metaWords);
    expect(end.replace(/<[^>]+>/g, '')).not.toMatch(/[%％]|\/100|(?:危机读数为|供给|物价压力|财政缺口|资本外逃|封锁压力为|戒严压力达到|外部施压|列强裂痕|记为)\s*\d/);
  });
});

describe('值班记录的本地读写', () => {
  it('成功前逐字读回，预览显示国别期数和日期', () => {
    const state = fresh();
    let data = '';
    let reads = 0;
    const result = saveRecord(state, { getItem: () => { reads++; return data; }, setItem: (_, raw) => { data = raw; } });
    expect(result.ok).toBe(true);
    expect(reads).toBe(2);
    const { preview } = inspectRecord(data);
    expect(preview).toContain(state.countryName);
    expect(preview).toMatch(/第 1 期.*年.*月.*日/);
  });
  it('空间不足或写后不符均不报成功，保留旧值', () => {
    for (const failure of ['quota','mismatch']) {
      let data = '旧记录';
      const result = saveRecord(fresh(), {
        getItem: () => data,
        setItem: (_, raw) => {
          if (failure === 'quota') throw new Error('QuotaExceededError');
          data = raw === '旧记录' ? raw : '损坏';
        },
      });
      expect(result.ok).toBe(false);
      expect(result.error).toContain('保存失败');
      expect(data).toBe('旧记录');
    }
  });
  it('预览和取消不写入，同意后才替换，损坏文件不能进入确认环节', () => {
    const state = fresh();
    let data = '旧记录';
    const store = { getItem: () => data, setItem: (_: string, value: string) => { data = value; } };
    const record = inspectRecord(serializeState(state));
    expect(confirmImport(record, prompt => {
      expect(prompt).toContain(record.preview);
      return false;
    }, store)).toBeNull();
    expect(() => confirmImport(inspectRecord('{"foo":0}'), () => true, store)).toThrow();
    expect(() => inspectRecord(JSON.stringify({ ...state, ending: {} }))).toThrow();
    expect(data).toBe('旧记录');
    expect(confirmImport(record, () => true, store)?.ok).toBe(true);
    expect(inspectRecord(data).preview).toBe(record.preview);
  });
  it('读取、迁移、导入预览失败不改动任一原键', () => {
    for (const key of [SAVE_KEY, LEGACY_KEY]) {
      const original = new Map([[key, '{']]);
      const raw = readRecord({ getItem: k => original.get(k) ?? null, setItem: (k, v) => original.set(k, v) });
      expect(() => inspectRecord(raw!)).toThrow();
      expect(() => inspectRecord('{}')).toThrow();
      expect(() => inspectRecord(JSON.stringify({ ...fresh(), schemaVersion: 99 }))).toThrow(/版本/);
      expect(() => inspectRecord(serializeState({ ...fresh(), countryName: '未登记国别' }))).toThrow();
      expect([...original]).toEqual([[key, '{']]);
    }
  });
  it('旧版迁移仅在副本进行，保留原键和原有余额', () => {
    const legacy = JSON.parse(serializeState(fresh()));
    for (const key of ['schemaVersion','clock','nationalScale','organization','finance','parliament',
      'strategicNetwork','eventInstances','resolvedInstanceIds','causalRecords']) delete legacy[key];
    legacy.resources = { cadres: 4, members: 95, helpers: 320, funds: 4321 };
    const raw = JSON.stringify(legacy);
    const original = new Map([[LEGACY_KEY, raw]]);
    const record = inspectRecord(readRecord({ getItem: k => original.get(k) ?? null,
      setItem: (k, v) => original.set(k, v) })!);
    expect(record.state.schemaVersion).toBe(4);
    expect(record.state.resources.funds).toBe(4321);
    expect([...original]).toEqual([[LEGACY_KEY, raw]]);
  });
});
