// 严格校验 data/events/shards/v11_*.csv 单个或多个分片的独立脚本
// 用法: node scripts/validate-v11-shard.mjs <shard1.csv> [shard2.csv ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export const HEADERS_26 = [
  'event_id', 'title', 'phase', 'min_act', 'max_act', 'engine', 'category',
  'cooldown_turns', 'weight', 'sender', 'triggers', 'summary',
  'choice_id', 'choice_label', 'stance_hint', 'prep_check',
  'success_text', 'failure_text', 'success_effects', 'failure_effects',
  'country_filter', 'require_flags', 'set_flags_success', 'set_flags_fail',
  'demand_tier', 'decline_severity',
];

const EVENT_META_COLS = [
  'title', 'phase', 'min_act', 'max_act', 'engine', 'category',
  'cooldown_turns', 'weight', 'sender', 'triggers', 'summary',
  'country_filter', 'require_flags', 'decline_severity',
];

const VALID_DEMAND_TIERS = new Set([
  'micro', 'political_small', 'political_big', 'technical',
  'community_service', 'field_normal', 'public_forum', 'field_intense', 'city_service',
]);
const VALID_DECLINE_SEVERITIES = new Set(['mild', 'moderate', 'severe']);
const VALID_ENGINES = new Set([
  'regime_carrot_stick', 'spontaneity_consciousness_fatigue',
  'petty_wave_party_purity', 'international_hegemony_crisis',
  'base_religion_experts_rot', 'fundraising_blowback',
]);
const P1_WORKLINES = new Set([
  'political_exposure', 'economic_agitation', 'underground_network',
  'legal_platform', 'hub_factory_cells', 'rural_outreach',
  'military_infiltration', 'peripheral_mutual_aid',
  'intel_audit_discipline', 'interparty_diplomacy',
]);
const P2_ONLY_WORKLINES = new Set(['specialist_oversight', 'city_supply_defense']);
const VALID_WORKLINES = new Set([...P1_WORKLINES, ...P2_ONLY_WORKLINES]);
const VALID_COUNTRIES = new Set([
  'financial_hegemon', 'welfare_industrial', 'emerging_bureaucratic',
  'middle_income_semi_periphery', 'rentier_theocracy',
  'dependent_comprador', 'sanctioned_fortress',
]);
const VALID_TAGS = new Set([
  'police_sting', 'frozen_dirty_money', 'foreign_agent_scandal',
  'insider_leak', 'small_owner_panic', 'reformist_trap_backfire',
  'expert_sabotage', 'grain_hoarding',
]);
const P2_ONLY_EFFECTS = new Set([
  'specialistUsability', 'specialistSabotageRisk', 'cityMaintenance',
  'oldRemnantCounterattack', 'cadreCorruption', 'postWinRelaxation',
  'newLaborDiscipline', 'breathingRoomUsed',
]);
const ALLOWED_EFFECT_KEYS = new Set([
  'members', 'helpers', 'effectiveOrgPower', 'provocateurDepth',
  'exposureHeat', 'funds', 'parliamentaryArenaHeat', 'cadres',
  'cooptedPoints', 'lostContactCount',
  'support_workers', 'support_labor_aristocracy', 'support_poor_farmers',
  'support_middle_farmers', 'support_small_business', 'support_white_collar',
  'support_soldiers',
  'ideology_socialist_workers', 'ideology_anarchist_workers',
  'ideology_nationalist_all', 'ideology_petty_workers', 'ideology_feudal_rural',
  'debtStress', 'economicCrisis', 'inflationRate', 'capitalFlight', 'fiscalDeficit',
  'spontaneity', 'consciousness', 'fatigue', 'systemIllusion',
  'soldierAlienation', 'officerLoyalty', 'bourgeoisChaos', 'rivalPartyChaos',
  'enemyPanicUnity', 'coupClock', 'internationalTurmoil',
  'internationalProletariatSupport', 'partyPurity', 'partyUnity',
  'peripheralCoverage', 'legalPresence', 'undergroundResilience',
  'legalBaggage', 'intelAccuracy', 'rhetoricHypocrisy', 'policeStingMeter',
  'undisciplinedRiotRisk', 'leakBetrayalRisk',
  ...P2_ONLY_EFFECTS,
  'surveillanceHeat', 'censorshipWall', 'meshResilience', 'opsecHygiene', 'botNoise',
]);
const VALID_METRIC_KEYS = new Set([
  ...[...ALLOWED_EFFECT_KEYS].filter((k) => !k.startsWith('support_') && !k.startsWith('ideology_') && k !== 'cadres' && k !== 'cooptedPoints'),
  'turn', 'act', 'phase',
  'wageShare', 'employmentRate', 'capitalOutputRatio', 'profitRate',
  'consolidationTurnsSurvived', 'consolidationTargetTurns',
  'creditorDebtorIndex', 'foreignPenetration', 'monopolyConcentration',
  'imperialStatus', 'laborAristocracyPool', 'capitalDominance',
  'stateSurveillance', 'externalInterventionRisk', 'ethnicRegionalCleavage',
  'educationDiscipline', 'foodSelfSufficiency',
  'globalCapitalCycle', 'hegemonPressure', 'foreignLaborWave', 'greatPowerRivalry',
  'independentMembers', 'nonaligned',
]);

// 与 viewAudit.ts + profileSave.test.ts + merge-event-shards.mjs 严格对齐，零漏检
const FORBIDDEN_RE = /单一事件|已登记故事后续|已核日历|当事方说法|议案与议程|领域来报|已核局势|推演终端|底层态势|加密存档|暗箱|已触发重大局势|MVP|测试|原型|系统|参数|AI|玩家|游戏提示|四象限|[POX]\d|0[–-]100|[%％]|\/\s*100\b|油印|发传单|军列|第一阶段|第二阶段|回合|作为/;

export function parseCSVWithLines(text) {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let lineNo = 1;
  let rowStartLine = 1;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === '\r' && next === '\n') { cell += '\r\n'; i++; lineNo++; }
        else if (ch === '\n') { cell += '\n'; lineNo++; }
        else cell += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\r' && next === '\n') {
        row.push(cell); rows.push({ line: rowStartLine, cells: row });
        row = []; cell = ''; i++; lineNo++; rowStartLine = lineNo;
      } else if (ch === '\n') {
        row.push(cell); rows.push({ line: rowStartLine, cells: row });
        row = []; cell = ''; lineNo++; rowStartLine = lineNo;
      } else cell += ch;
    }
  }
  if (inQuotes) throw new Error(`第 ${rowStartLine} 行存在未闭合的双引号`);
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push({ line: rowStartLine, cells: row });
  }
  return rows.filter((r) => r.cells.some((c) => c.trim() !== ''));
}

function parseList(str) {
  if (!str || !str.trim()) return [];
  return str.split(';').map((s) => s.trim()).filter(Boolean);
}

function parseFlagKeys(str, ctx, errors) {
  const keys = [];
  for (const s of parseList(str)) {
    const eq = s.indexOf('=');
    const k = (eq < 0 ? s : s.slice(0, eq)).trim();
    if (!/^[a-z0-9_]+$/.test(k)) {
      errors.push(`${ctx}: 旗标名须为小写字母/数字/下划线 -> "${k}"`);
    } else {
      keys.push(k);
    }
  }
  return keys;
}

function classifyTrack(e) {
  const text = e.category + e.title;
  if (/议会|政党|多党|中派|圆桌|结盟|选举|法案|立法|表决|议案|听证/.test(text)) return 'parliament';
  if (/反扑|封杀|封号|查封|收网|暗桩|保密|黑帮|禁令|镇压/.test(text)) return 'crackdown';
  if (/党内|纯洁|清党|纪律|干训|专家|公社|腐化|松懈|退让/.test(text)) return 'policy';
  return 'crisis';
}

function loadExistingMasterIdsAndFlags() {
  const masterPath = path.join(rootDir, 'data', 'events', 'events_master.csv');
  const ids = new Set();
  const flags = new Set();
  if (!fs.existsSync(masterPath)) return { ids, flags };
  const rows = parseCSVWithLines(fs.readFileSync(masterPath, 'utf8'));
  const h = rows[0].cells.map((x) => x.trim());
  const idIdx = h.indexOf('event_id');
  const sIdx = h.indexOf('set_flags_success');
  const fIdx = h.indexOf('set_flags_fail');
  for (let i = 1; i < rows.length; i++) {
    const c = rows[i].cells;
    const id = (c[idIdx] ?? '').trim();
    if (!id || id.startsWith('EV_V11_')) continue;
    ids.add(id);
    for (const k of parseList(c[sIdx])) flags.add(k.split('=')[0].trim());
    for (const k of parseList(c[fIdx])) flags.add(k.split('=')[0].trim());
  }
  return { ids, flags };
}

function validateFiles(filePaths) {
  const errors = [];
  const warnings = [];
  const { ids: existingIds, flags: existingFlags } = loadExistingMasterIdsAndFlags();
  const allEvents = new Map();
  const flagProducers = new Map(); // flag -> array of events

  for (const fp of filePaths) {
    const abs = path.resolve(fp);
    const base = path.basename(abs);
    if (!fs.existsSync(abs)) {
      errors.push(`${base}: 文件不存在`);
      continue;
    }
    let rows;
    try {
      rows = parseCSVWithLines(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      errors.push(`${base}: CSV解析失败: ${err.message}`);
      continue;
    }
    if (rows.length < 2) {
      errors.push(`${base}: 文件为空`);
      continue;
    }
    const header = rows[0].cells.map((x) => x.trim());
    if (header.length !== HEADERS_26.length || header.some((h, i) => h !== HEADERS_26[i])) {
      errors.push(`${base}: 表头不匹配（期望26列标准表头，实际${header.length}列）`);
      continue;
    }

    const grouped = new Map();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (r.cells.length !== HEADERS_26.length) {
        errors.push(`${base}:${r.line}: 列数错误（期望26，实际${r.cells.length}）`);
        continue;
      }
      const rec = { _line: r.line, _file: base };
      HEADERS_26.forEach((h, idx) => { rec[h] = (r.cells[idx] ?? '').trim(); });
      if (!rec.event_id) { errors.push(`${base}:${r.line}: 缺少 event_id`); continue; }
      if (!/^EV_V11_[A-Z0-9_]+$/.test(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 须符合 EV_V11_[A-Z0-9_]+ -> "${rec.event_id}"`);
      }
      if (/AI/.test(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 禁止含 AI 子串 -> "${rec.event_id}"`);
      }
      if (existingIds.has(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 与既有总表冲突 -> "${rec.event_id}"`);
      }
      if (!grouped.has(rec.event_id)) {
        if (allEvents.has(rec.event_id)) {
          errors.push(`${base}:${r.line}: event_id 在多个分片间重复 -> "${rec.event_id}"`);
        }
        grouped.set(rec.event_id, []);
      }
      grouped.get(rec.event_id).push(rec);
    }

    for (const [evId, evRows] of grouped.entries()) {
      const evCtx = `${base} (${evId})`;
      const cids = evRows.map((r) => r.choice_id);
      if (cids.join(',') !== 'A,B,C,D') {
        errors.push(`${evCtx}: 必须按序恰好含4选项 A,B,C,D，实际 [${cids.join(',')}]`);
      }
      const head = evRows[0];
      for (let i = 1; i < evRows.length; i++) {
        for (const col of EVENT_META_COLS) {
          if (evRows[i][col] !== head[col]) {
            errors.push(`${evCtx}: 行 ${evRows[i]._line} 列 ${col} 与首行不一致`);
          }
        }
      }

      const phase = Number(head.phase);
      const minAct = Number(head.min_act);
      const maxAct = Number(head.max_act);
      const cd = Number(head.cooldown_turns);
      const weight = Number(head.weight);
      if (![1, 2].includes(phase)) errors.push(`${evCtx}: phase 非法 "${head.phase}"`);
      if (phase === 1 && (![1, 2, 3].includes(minAct) || ![1, 2, 3].includes(maxAct) || minAct > maxAct)) {
        errors.push(`${evCtx}: Phase 1 幕次须在 1..3，实际 ${head.min_act}..${head.max_act}`);
      }
      if (phase === 2 && (minAct !== 4 || maxAct !== 4)) {
        errors.push(`${evCtx}: Phase 2 幕次须为 4..4，实际 ${head.min_act}..${head.max_act}`);
      }
      if (!Number.isFinite(cd) || cd < 3 || cd > 20) errors.push(`${evCtx}: cooldown_turns 须在 3..20 -> "${head.cooldown_turns}"`);
      if (!Number.isFinite(weight) || weight < 5 || weight > 35) errors.push(`${evCtx}: weight 须在 5..35 -> "${head.weight}"`);
      if (!VALID_ENGINES.has(head.engine)) errors.push(`${evCtx}: 未知 engine "${head.engine}"`);
      if (!VALID_DECLINE_SEVERITIES.has(head.decline_severity)) errors.push(`${evCtx}: 无效 decline_severity "${head.decline_severity}"`);
      if (!head.category) errors.push(`${evCtx}: 缺少 category`);

      const countries = parseList(head.country_filter);
      for (const c of countries) {
        if (!VALID_COUNTRIES.has(c)) errors.push(`${evCtx}: 未知 country_filter "${c}"`);
      }

      // Triggers validation
      const triggerList = parseList(head.triggers);
      if (triggerList.length === 0) errors.push(`${evCtx}: triggers 不能为空`);
      let hasNonTime = false;
      const bounds = {};
      const storyTriggerFlags = [];
      for (const expr of triggerList) {
        const m = expr.match(/^([a-zA-Z0-9_.]+)\s*(>=|<=|==|>|<)\s*(-?\d+(?:\.\d+)?)$/);
        if (!m) { errors.push(`${evCtx}: 无法解析 trigger "${expr}"`); continue; }
        const [, key, op, rawVal] = m;
        const val = Number(rawVal);
        if (!['>=', '<=', '=='].includes(op)) {
          errors.push(`${evCtx}: trigger 请使用 >=, <=, ==（避免浮点/边界误差）-> "${expr}"`);
        }
        if (key.startsWith('story.')) {
          const fk = key.slice(6);
          if (op !== '>=' || val !== 1) errors.push(`${evCtx}: story 触发须为 story.<flag>>=1 -> "${expr}"`);
          storyTriggerFlags.push(fk);
          hasNonTime = true;
          continue;
        }
        if (!VALID_METRIC_KEYS.has(key)) errors.push(`${evCtx}: 未注册触发指标 "${key}"`);
        if (phase === 1 && (P2_ONLY_EFFECTS.has(key) || key.startsWith('consolidation'))) {
          errors.push(`${evCtx}: Phase 1 不可用 Phase 2 触发指标 "${key}"`);
        }
        if (!['turn', 'act', 'phase'].includes(key)) hasNonTime = true;
        const b = bounds[key] ?? [-Infinity, Infinity];
        if (op === '>=' || op === '==') b[0] = Math.max(b[0], val);
        if (op === '<=' || op === '==') b[1] = Math.min(b[1], val);
        bounds[key] = b;
      }
      if (!hasNonTime) errors.push(`${evCtx}: triggers 必须含至少一个非时间指标`);
      for (const [k, [lo, hi]] of Object.entries(bounds)) {
        if (lo > hi) errors.push(`${evCtx}: trigger 指标 ${k} 区间冲突 [${lo}, ${hi}]`);
      }

      // Inflation extreme claim check
      if (/物价失控|物价脱缰/.test(head.title + head.summary)) {
        if ((bounds.inflationRate?.[0] ?? -Infinity) < 75) {
          errors.push(`${evCtx}: 标题或正文含“物价失控/物价脱缰”，触发条件必须含 inflationRate>=75`);
        }
      }

      // Event text checks
      for (const col of ['title', 'sender', 'summary']) {
        const val = head[col];
        if (!val) errors.push(`${evCtx}: 必填列 ${col} 为空`);
        const fm = val.match(FORBIDDEN_RE);
        if (fm) errors.push(`${evCtx}: 列 ${col} 命中禁用词 "${fm[0]}" -> ${val.slice(0, 50)}`);
      }
      if (head.summary.length < 55) warnings.push(`${evCtx}: summary 偏短 (${head.summary.length} 字)`);

      const reqFlags = parseList(head.require_flags);
      for (const rf of reqFlags) {
        const clean = rf.replace(/^!/, '');
        if (!/^[a-z0-9_]+$/.test(clean)) errors.push(`${evCtx}: 非法 require_flags "${rf}"`);
      }

      // Choice-level validation
      let hasLowTier = false;
      const producedFlags = new Set();
      for (const rec of evRows) {
        const ctx = `${base}:${rec._line} (${evId}[${rec.choice_id}])`;
        if (!VALID_DEMAND_TIERS.has(rec.demand_tier)) {
          errors.push(`${ctx}: 无效 demand_tier "${rec.demand_tier}"`);
        }
        if (rec.demand_tier === 'micro' || rec.demand_tier === 'political_small') hasLowTier = true;

        // prep_check
        if (!rec.prep_check) {
          errors.push(`${ctx}: prep_check 不能为空`);
        } else {
          let hasCheck = false;
          for (const p of parseList(rec.prep_check)) {
            const eq = p.indexOf('=');
            if (eq < 0) { errors.push(`${ctx}: prep_check 缺少 '=' -> "${p}"`); continue; }
            const k = p.slice(0, eq).trim();
            const v = p.slice(eq + 1).trim();
            if (k === 'workline') {
              hasCheck = true;
              if (!VALID_WORKLINES.has(v)) errors.push(`${ctx}: 未知 workline "${v}"`);
              if (phase === 1 && P2_ONLY_WORKLINES.has(v)) errors.push(`${ctx}: Phase 1 禁用 Phase 2 工作线 "${v}"`);
            } else if (k === 'metric') {
              hasCheck = true;
              if (!VALID_METRIC_KEYS.has(v)) errors.push(`${ctx}: 未知 prep metric "${v}"`);
              if (phase === 1 && (P2_ONLY_EFFECTS.has(v) || v.startsWith('consolidation'))) {
                errors.push(`${ctx}: Phase 1 禁用 Phase 2 指标 "${v}"`);
              }
            } else if (k === 'threshold') {
              const n = Number(v);
              if (!Number.isFinite(n) || n < 5 || n > 95) errors.push(`${ctx}: threshold 须在 5..95 -> "${v}"`);
            } else if (k === 'failTag' || k === 'winTag') {
              if (!VALID_TAGS.has(v)) errors.push(`${ctx}: 未知 tag ${k}="${v}"`);
            } else {
              errors.push(`${ctx}: 未知 prep_check 键 "${k}"`);
            }
          }
          if (!hasCheck) errors.push(`${ctx}: prep_check 须包含 workline= 或 metric=`);
        }

        // effects
        for (const field of ['success_effects', 'failure_effects']) {
          const effList = parseList(rec[field]);
          if (effList.length === 0) errors.push(`${ctx}: ${field} 不能为空`);
          for (const s of effList) {
            const idx = s.indexOf(':');
            if (idx < 0) { errors.push(`${ctx}: ${field} 缺少 ':' -> "${s}"`); continue; }
            const k = s.slice(0, idx).trim();
            const v = Number(s.slice(idx + 1).trim());
            if (!ALLOWED_EFFECT_KEYS.has(k)) errors.push(`${ctx}: ${field} 非法或禁改效果键 "${k}"`);
            if (phase === 1 && P2_ONLY_EFFECTS.has(k)) errors.push(`${ctx}: Phase 1 不可改 Phase 2 效果键 "${k}"`);
            if (!Number.isFinite(v) || v === 0) errors.push(`${ctx}: ${field} 数值须为非零有限数字 "${s}"`);
            if (k === 'cooptedPoints' && (v < 0 || v > 3)) errors.push(`${ctx}: cooptedPoints 须在 1..3 -> "${s}"`);
            if (k === 'cadres' && (v < -1 || v > 1)) errors.push(`${ctx}: cadres 变动过大 -> "${s}"`);
            if (k === 'funds' && (v < -65 || v > 65)) errors.push(`${ctx}: funds 变动须在 -65..65 -> "${s}"`);
            if (k === 'members' && (v < -8 || v > 8)) errors.push(`${ctx}: members 变动须在 -8..8 -> "${s}"`);
            if (k === 'helpers' && (v < -25 || v > 25)) errors.push(`${ctx}: helpers 变动须在 -25..25 -> "${s}"`);
            if (!['funds', 'members', 'helpers', 'cadres', 'cooptedPoints', 'lostContactCount'].includes(k) && Math.abs(v) > 24) {
              errors.push(`${ctx}: 指标 ${k} 变动幅度过大 (${v}，建议 <=24)`);
            }
          }
        }

        // text checks
        for (const col of ['choice_label', 'stance_hint', 'success_text', 'failure_text']) {
          const val = rec[col];
          if (!val) errors.push(`${ctx}: 必填列 ${col} 为空`);
          const fm = val.match(FORBIDDEN_RE);
          if (fm) errors.push(`${ctx}: 列 ${col} 命中禁用词 "${fm[0]}" -> ${val.slice(0, 50)}`);
        }
        if (rec.success_text.length < 24) warnings.push(`${ctx}: success_text 偏短`);
        if (rec.failure_text.length < 24) warnings.push(`${ctx}: failure_text 偏短`);

        for (const fk of [
          ...parseFlagKeys(rec.set_flags_success, `${ctx} set_flags_success`, errors),
          ...parseFlagKeys(rec.set_flags_fail, `${ctx} set_flags_fail`, errors),
        ]) {
          if (existingFlags.has(fk)) {
            errors.push(`${ctx}: 旗标 "${fk}" 与既有总表撞名，请加 v11_ 前缀`);
          }
          producedFlags.add(fk);
        }
      }
      if (!hasLowTier) {
        errors.push(`${evCtx}: 4选项中必须至少有1个低耗档 (micro 或 political_small)`);
      }

      const evObj = {
        id: evId, file: base, phase, minAct, maxAct, engine: head.engine,
        category: head.category, title: head.title, countries,
        reqFlags, storyTriggerFlags, producedFlags, track: classifyTrack(head),
      };
      allEvents.set(evId, evObj);
      for (const fk of producedFlags) {
        if (!flagProducers.has(fk)) flagProducers.set(fk, []);
        flagProducers.get(fk).push(evObj);
      }
    }
  }

  // Cross-event flag & chain graph validation
  for (const ev of allEvents.values()) {
    const needed = new Set([
      ...ev.reqFlags.map((f) => f.replace(/^!/, '')),
      ...ev.storyTriggerFlags,
    ]);
    for (const fk of needed) {
      const producers = (flagProducers.get(fk) ?? []).filter((p) => p.id !== ev.id);
      if (producers.length === 0) {
        errors.push(`${ev.file} (${ev.id}): 悬空前置旗标 "${fk}"（同批分片内无前置事件设置该旗标）`);
      } else {
        const compatible = producers.some((p) => {
          const timeOk = p.phase < ev.phase || (p.phase === ev.phase && p.minAct <= ev.maxAct);
          const ctyOk = p.countries.length === 0 || (ev.countries.length > 0 && ev.countries.every((c) => p.countries.includes(c)));
          return timeOk && ctyOk;
        });
        if (!compatible) {
          errors.push(`${ev.file} (${ev.id}): 前置旗标 "${fk}" 的来源事件在阶段/幕次或国别范围上与本事件不兼容`);
        }
      }
    }
  }

  // Stats summary
  const stats = {
    totalEvents: allEvents.size,
    byPhase: {},
    byTrack: {},
    byEngine: {},
    chainedFollowUps: 0,
    flagSetters: 0,
  };
  for (const ev of allEvents.values()) {
    stats.byPhase[ev.phase] = (stats.byPhase[ev.phase] || 0) + 1;
    stats.byTrack[ev.track] = (stats.byTrack[ev.track] || 0) + 1;
    stats.byEngine[ev.engine] = (stats.byEngine[ev.engine] || 0) + 1;
    if (ev.reqFlags.length > 0) stats.chainedFollowUps++;
    if (ev.producedFlags.size > 0) stats.flagSetters++;
  }

  console.log(`VALIDATOR_SUMMARY: ${JSON.stringify(stats)}`);
  if (warnings.length > 0) {
    console.log(`WARNINGS (${warnings.length}):`);
    warnings.slice(0, 20).forEach((w) => console.log('  [WARN] ' + w));
  }
  if (errors.length > 0) {
    console.error(`ERRORS (${errors.length}):`);
    errors.slice(0, 60).forEach((e) => console.error('  [ERR] ' + e));
    process.exit(1);
  }
  console.log(`VALIDATE_V11_OK: ${allEvents.size} events (${allEvents.size * 4} rows) passed all checks!`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('用法: node scripts/validate-v11-shard.mjs <shard1.csv> [shard2.csv ...]');
    process.exit(1);
  }
  validateFiles(args);
}
