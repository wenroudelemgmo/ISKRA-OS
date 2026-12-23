// 确定性合表与严校验脚本：
// 将 data/events/events_master.csv（341 旧事件 × 3 选项）与
// data/events/shards/{expand_shard_1..6,new_events_p1,new_events_p2}.csv
// 合成为 26 列 RFC-4180 规范总表，并在合表后调用 compile-events.mjs 编译校验。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const BASE_HEADERS_24 = [
  'event_id',
  'title',
  'phase',
  'min_act',
  'max_act',
  'engine',
  'category',
  'cooldown_turns',
  'weight',
  'sender',
  'triggers',
  'summary',
  'choice_id',
  'choice_label',
  'stance_hint',
  'prep_check',
  'success_text',
  'failure_text',
  'success_effects',
  'failure_effects',
  'country_filter',
  'require_flags',
  'set_flags_success',
  'set_flags_fail',
];

const HEADERS_26 = [...BASE_HEADERS_24, 'demand_tier', 'decline_severity'];

const EXPAND_SHARD_FILES = [
  'expand_shard_1.csv',
  'expand_shard_2.csv',
  'expand_shard_3.csv',
  'expand_shard_4.csv',
  'expand_shard_5.csv',
  'expand_shard_6.csv',
];

const NEW_SHARD_FILES = [
  { file: 'new_events_p1.csv', expectedPhase: 1, minActLo: 1, maxActHi: 3 },
  { file: 'new_events_p2.csv', expectedPhase: 2, minActLo: 4, maxActHi: 4 },
];

const VALID_DEMAND_TIERS = new Set([
  'micro',
  'political_small',
  'political_big',
  'technical',
  'field_normal',
  'field_intense',
]);

const VALID_DECLINE_SEVERITIES = new Set(['mild', 'moderate', 'severe']);

const VALID_ENGINES = new Set([
  'regime_carrot_stick',
  'spontaneity_consciousness_fatigue',
  'petty_wave_party_purity',
  'international_hegemony_crisis',
  'base_religion_experts_rot',
  'fundraising_blowback',
]);

const VALID_WORKLINES = new Set([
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
]);

const VALID_COUNTRIES = new Set([
  'financial_hegemon',
  'welfare_industrial',
  'emerging_bureaucratic',
  'middle_income_semi_periphery',
  'rentier_theocracy',
  'dependent_comprador',
  'sanctioned_fortress',
]);

const VALID_TAGS = new Set([
  'police_sting',
  'frozen_dirty_money',
  'foreign_agent_scandal',
  'insider_leak',
  'small_owner_panic',
  'reformist_trap_backfire',
  'expert_sabotage',
  'grain_hoarding',
]);

// 与 src/engine/eventResolver.ts::applyEffects 及 data_contract.ts 保持严格一致
const VALID_EFFECT_KEYS = new Set([
  // 特殊分支
  'members',
  'helpers',
  'effectiveOrgPower',
  'provocateurDepth',
  'exposureHeat',
  'funds',
  'parliamentaryArenaHeat',
  'cadres',
  'cooptedPoints',
  // 人群支持度
  'support_workers',
  'support_labor_aristocracy',
  'support_poor_farmers',
  'support_middle_farmers',
  'support_small_business',
  'support_white_collar',
  'support_soldiers',
  // 意识形态偏移
  'ideology_socialist_workers',
  'ideology_anarchist_workers',
  'ideology_nationalist_all',
  'ideology_petty_workers',
  'ideology_feudal_rural',
  // p1 数值字段
  'wageShare',
  'employmentRate',
  'capitalOutputRatio',
  'profitRate',
  'debtStress',
  'economicCrisis',
  'inflationRate',
  'capitalFlight',
  'fiscalDeficit',
  'spontaneity',
  'consciousness',
  'fatigue',
  'systemIllusion',
  'soldierAlienation',
  'officerLoyalty',
  'bourgeoisChaos',
  'rivalPartyChaos',
  'enemyPanicUnity',
  'coupClock',
  'internationalTurmoil',
  'internationalProletariatSupport',
  'partyPurity',
  'partyUnity',
  'peripheralCoverage',
  'legalPresence',
  'undergroundResilience',
  'legalBaggage',
  'intelAccuracy',
  'rhetoricHypocrisy',
  'policeStingMeter',
  'undisciplinedRiotRisk',
  'leakBetrayalRisk',
  // p2 数值字段
  'specialistUsability',
  'specialistSabotageRisk',
  'cityMaintenance',
  'oldRemnantCounterattack',
  'cadreCorruption',
  'postWinRelaxation',
  'newLaborDiscipline',
  'breathingRoomUsed',
  'consolidationTurnsSurvived',
  'consolidationTargetTurns',
  'consolidationHours',
  'targetHours',
  // cyber 数值字段
  'surveillanceHeat',
  'censorshipWall',
  'meshResilience',
  'opsecHygiene',
  'botNoise',
]);

// 与 src/engine/contradictionEngines.ts::metric 保持严格一致
const VALID_METRIC_KEYS = new Set([
  ...VALID_EFFECT_KEYS,
  'turn',
  'act',
  'phase',
  'lostContactCount',
  // params
  'creditorDebtorIndex',
  'foreignPenetration',
  'monopolyConcentration',
  'imperialStatus',
  'laborAristocracyPool',
  'capitalDominance',
  'stateSurveillance',
  'externalInterventionRisk',
  'ethnicRegionalCleavage',
  'educationDiscipline',
  'foodSelfSufficiency',
  // international
  'globalCapitalCycle',
  'hegemonPressure',
  'foreignLaborWave',
  'greatPowerRivalry',
  // parliament
  'independentMembers',
  'nonaligned',
  'lastUpdatedHour',
]);

// 与写手规范及 simulation.test.ts::auditView 对齐
const FORBIDDEN_HARD_RE = /MVP|测试|原型|系统|参数|\bAI\b|玩家|游戏提示|四象限|[%％]|\/\s*100\b|油印|发传单|军列/;
const FORBIDDEN_SOFT_RE = /作为|回合/;

const EVENT_META_COLS = [
  'title',
  'phase',
  'min_act',
  'max_act',
  'engine',
  'category',
  'cooldown_turns',
  'weight',
  'sender',
  'triggers',
  'summary',
  'country_filter',
  'require_flags',
];

const STRICT_STRUCTURAL_COLS = ['phase', 'min_act', 'max_act', 'engine', 'country_filter', 'require_flags'];

function printHelp() {
  console.log(`用法: node scripts/merge-event-shards.mjs [选项]

选项:
  --help, -h          显示帮助并退出
  --dry-run           仅执行完整解析、模拟合表与严校验，不写盘、不编译
  --no-compile        写盘合表后不自动运行 scripts/compile-events.mjs
  --allow-partial     仅校验当前已存在的分片（仅建议与 --dry-run 联用）
  --base <path>       指定基准总表路径（默认 data/events/events_master.csv）
  --shards-dir <path> 指定分片目录路径（默认 data/events/shards）
  --out <path>        指定合表输出路径（默认覆盖 data/events/events_master.csv）

预期分片文件（位于 shards-dir 下）:
  - expand_shard_1.csv .. expand_shard_6.csv（341 条既有事件的 D 选项，57/57/57/57/57/56）
  - new_events_p1.csv（新增 Phase 1 事件，4 选项 A/B/C/D）
  - new_events_p2.csv（新增 Phase 2 事件，4 选项 A/B/C/D）`);
}

function parseArgs(argv) {
  const opts = {
    help: false,
    dryRun: false,
    noCompile: false,
    allowPartial: false,
    base: path.join(rootDir, 'data', 'events', 'events_master.csv'),
    shardsDir: path.join(rootDir, 'data', 'events', 'shards'),
    out: path.join(rootDir, 'data', 'events', 'events_master.csv'),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-compile') opts.noCompile = true;
    else if (a === '--allow-partial') opts.allowPartial = true;
    else if (a === '--base') opts.base = path.resolve(argv[++i]);
    else if (a === '--shards-dir') opts.shardsDir = path.resolve(argv[++i]);
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
    else throw new Error(`未知参数: ${a}`);
  }
  return opts;
}

function parseCSVWithLines(text) {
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
        if (ch === '\r' && next === '\n') {
          cell += '\r\n';
          i++;
          lineNo++;
        } else if (ch === '\n') {
          cell += '\n';
          lineNo++;
        } else {
          cell += ch;
        }
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push({ line: rowStartLine, cells: row });
        row = [];
        cell = '';
        i++;
        lineNo++;
        rowStartLine = lineNo;
      } else if (ch === '\n') {
        row.push(cell);
        rows.push({ line: rowStartLine, cells: row });
        row = [];
        cell = '';
        lineNo++;
        rowStartLine = lineNo;
      } else {
        cell += ch;
      }
    }
  }
  if (inQuotes) {
    throw new Error(`第 ${rowStartLine} 行存在未闭合的双引号`);
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push({ line: rowStartLine, cells: row });
  }
  return rows.filter((r) => r.cells.some((c) => c.trim() !== ''));
}

function escapeCSVCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatCSVRow(obj, headers = HEADERS_26) {
  return headers.map((h) => escapeCSVCell(obj[h] ?? '')).join(',');
}

function parseList(str) {
  if (!str || !str.trim()) return [];
  return str.split(';').map((s) => s.trim()).filter(Boolean);
}

function parseFlagsKeys(str, ctx, errors) {
  const keys = [];
  if (!str || !str.trim()) return keys;
  for (const part of str.split(';')) {
    const s = part.trim();
    if (!s) continue;
    const eq = s.indexOf('=');
    const k = (eq < 0 ? s : s.slice(0, eq)).trim();
    if (!/^[a-zA-Z0-9_]+$/.test(k)) {
      errors.push(`${ctx}: 非法旗标名 "${k}"`);
    } else {
      keys.push(k);
    }
  }
  return keys;
}

function validateTriggers(str, ctx, errors) {
  if (!str || !str.trim()) return;
  for (const rawExpr of str.split(';')) {
    const expr = rawExpr.trim();
    if (!expr) continue;
    const m = expr.match(/^([a-zA-Z0-9_.]+)\s*(>=|<=|==|>|<)\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) {
      errors.push(`${ctx}: 无法解析触发条件 "${expr}"`);
      continue;
    }
    if (!VALID_METRIC_KEYS.has(m[1])) {
      errors.push(`${ctx}: 未注册的触发指标 "${m[1]}"`);
    }
  }
}

function validatePrepCheck(str, ctx, errors) {
  if (!str || !str.trim()) return;
  for (const rawPart of str.split(';')) {
    const p = rawPart.trim();
    if (!p) continue;
    const eq = p.indexOf('=');
    if (eq < 0) {
      errors.push(`${ctx}: prep_check 缺少 '=' -> "${p}"`);
      continue;
    }
    const k = p.slice(0, eq).trim();
    const v = p.slice(eq + 1).trim();
    if (k === 'workline') {
      if (!VALID_WORKLINES.has(v)) errors.push(`${ctx}: 未知 workline "${v}"`);
    } else if (k === 'metric') {
      if (!VALID_METRIC_KEYS.has(v)) errors.push(`${ctx}: 未知 prep metric "${v}"`);
    } else if (k === 'threshold') {
      const n = Number(v);
      if (!Number.isFinite(n)) errors.push(`${ctx}: threshold 非有限数字 "${v}"`);
    } else if (k === 'failTag' || k === 'winTag') {
      if (!VALID_TAGS.has(v)) errors.push(`${ctx}: 未知延迟标签 ${k}="${v}"`);
    } else {
      errors.push(`${ctx}: 未知 prep_check 键 "${k}"`);
    }
  }
}

function validateEffects(str, fieldName, ctx, errors) {
  if (!str || !str.trim()) return;
  for (const rawPart of str.split(';')) {
    const s = rawPart.trim();
    if (!s) continue;
    const idx = s.indexOf(':');
    if (idx < 0) {
      errors.push(`${ctx}: ${fieldName} 缺少 ':' -> "${s}"`);
      continue;
    }
    const k = s.slice(0, idx).trim();
    const v = Number(s.slice(idx + 1).trim());
    if (!VALID_EFFECT_KEYS.has(k)) {
      errors.push(`${ctx}: ${fieldName} 包含未注册效果键 "${k}"`);
    }
    if (!Number.isFinite(v)) {
      errors.push(`${ctx}: ${fieldName} 数值非法 "${s}"`);
    }
  }
}

function validateTextFields(rec, fields, ctx, errors, warnings) {
  for (const f of fields) {
    const val = rec[f] ?? '';
    if (!val.trim()) {
      errors.push(`${ctx}: 必填文本列 ${f} 为空`);
      continue;
    }
    const hardMatch = val.match(FORBIDDEN_HARD_RE);
    if (hardMatch) {
      errors.push(`${ctx}: 列 ${f} 命中禁用词 "${hardMatch[0]}" -> ${val.slice(0, 48)}`);
    }
    const softMatch = val.match(FORBIDDEN_SOFT_RE);
    if (softMatch) {
      warnings.push(`${ctx}: 列 ${f} 含需校对词 "${softMatch[0]}"（运行期 dispatchText 会替换，建议改写）`);
    }
  }
}

function validateCommonRow(rec, ctx, errors, warnings, isNewEvent) {
  const phase = Number(rec.phase);
  const minAct = Number(rec.min_act);
  const maxAct = Number(rec.max_act);
  const cd = Number(rec.cooldown_turns || 4);
  const weight = Number(rec.weight || 10);

  if (![1, 2].includes(phase)) errors.push(`${ctx}: phase 须为 1 或 2，实际 "${rec.phase}"`);
  if (![1, 2, 3, 4].includes(minAct) || ![1, 2, 3, 4].includes(maxAct) || minAct > maxAct) {
    errors.push(`${ctx}: min_act/max_act 范围非法 (${rec.min_act}..${rec.max_act})`);
  }
  if (!Number.isFinite(cd) || cd < 0) errors.push(`${ctx}: cooldown_turns 非法 "${rec.cooldown_turns}"`);
  if (!Number.isFinite(weight) || weight <= 0) errors.push(`${ctx}: weight 非法 "${rec.weight}"`);
  if (!VALID_ENGINES.has(rec.engine)) errors.push(`${ctx}: 未知 engine "${rec.engine}"`);

  for (const cf of parseList(rec.country_filter)) {
    if (!VALID_COUNTRIES.has(cf)) errors.push(`${ctx}: 未知 country_filter "${cf}"`);
  }

  validateTriggers(rec.triggers, ctx, errors);
  validatePrepCheck(rec.prep_check, ctx, errors);
  validateEffects(rec.success_effects, 'success_effects', ctx, errors);
  validateEffects(rec.failure_effects, 'failure_effects', ctx, errors);

  if (!VALID_DEMAND_TIERS.has(rec.demand_tier)) {
    errors.push(`${ctx}: demand_tier 无效或缺失 "${rec.demand_tier}"`);
  }
  if (!VALID_DECLINE_SEVERITIES.has(rec.decline_severity)) {
    errors.push(`${ctx}: decline_severity 无效或缺失 "${rec.decline_severity}"`);
  }

  for (const rf of parseList(rec.require_flags)) {
    const clean = rf.replace(/^!/, '');
    if (!/^[a-zA-Z0-9_]+$/.test(clean)) errors.push(`${ctx}: 非法 require_flags "${rf}"`);
  }
  parseFlagsKeys(rec.set_flags_success, `${ctx} (set_flags_success)`, errors);
  parseFlagsKeys(rec.set_flags_fail, `${ctx} (set_flags_fail)`, errors);

  const textFields = isNewEvent
    ? ['title', 'sender', 'summary', 'choice_label', 'stance_hint', 'success_text', 'failure_text']
    : ['choice_label', 'stance_hint', 'success_text', 'failure_text'];
  validateTextFields(rec, textFields, ctx, errors, warnings);
}

function readShardCSV(filePath, expectedCols, errors) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const rows = parseCSVWithLines(raw);
  if (rows.length < 2) {
    errors.push(`${path.basename(filePath)}: 文件为空或缺少数据行`);
    return [];
  }
  const header = rows[0].cells.map((h) => h.trim());
  const headerMismatch =
    header.length !== expectedCols.length || header.some((h, i) => h !== expectedCols[i]);
  if (headerMismatch) {
    errors.push(
      `${path.basename(filePath)}: 表头不匹配（期望 ${expectedCols.length} 列，实际 ${header.length} 列）`,
    );
    return [];
  }
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.cells.length !== expectedCols.length) {
      errors.push(
        `${path.basename(filePath)}:${r.line}: 列数错误（期望 ${expectedCols.length} 列，实际 ${r.cells.length} 列）`,
      );
      continue;
    }
    const obj = { _line: r.line, _file: path.basename(filePath) };
    expectedCols.forEach((h, idx) => {
      obj[h] = (r.cells[idx] ?? '').trim();
    });
    records.push(obj);
  }
  return records;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const errors = [];
  const warnings = [];

  // 1. 读取基准 events_master.csv
  if (!fs.existsSync(opts.base)) {
    console.error(`未找到基准事件总表: ${opts.base}`);
    process.exit(1);
  }
  const baseRowsRaw = parseCSVWithLines(fs.readFileSync(opts.base, 'utf8'));
  if (baseRowsRaw.length < 2) {
    console.error('基准事件总表为空');
    process.exit(1);
  }
  const baseHeader = baseRowsRaw[0].cells.map((h) => h.trim());
  const isBase24 =
    baseHeader.length === BASE_HEADERS_24.length &&
    baseHeader.every((h, i) => h === BASE_HEADERS_24[i]);
  const isBase26 =
    baseHeader.length === HEADERS_26.length &&
    baseHeader.every((h, i) => h === HEADERS_26[i]);
  if (!isBase24 && !isBase26) {
    console.error(`基准总表表头不是标准 24 列或 26 列（实际 ${baseHeader.length} 列）`);
    process.exit(1);
  }

  const baseEvents = [];
  const baseById = new Map();
  for (let i = 1; i < baseRowsRaw.length; i++) {
    const r = baseRowsRaw[i];
    if (r.cells.length !== baseHeader.length) {
      errors.push(`events_master.csv:${r.line}: 列数错误（期望 ${baseHeader.length}，实际 ${r.cells.length}）`);
      continue;
    }
    const rec = { _line: r.line };
    baseHeader.forEach((h, idx) => {
      rec[h] = (r.cells[idx] ?? '').trim();
    });
    if (!rec.demand_tier) rec.demand_tier = '';
    if (!rec.decline_severity) rec.decline_severity = '';
    if (!baseById.has(rec.event_id)) {
      const entry = { id: rec.event_id, rows: [] };
      baseEvents.push(entry);
      baseById.set(rec.event_id, entry);
    }
    baseById.get(rec.event_id).rows.push(rec);
  }

  for (const ev of baseEvents) {
    const cids = ev.rows.map((r) => r.choice_id);
    if (cids.includes('D')) {
      errors.push(`基准总表已包含 D 选项 (${ev.id})，请勿对已合表的总表重复合表`);
      break;
    }
    if (cids.join(',') !== 'A,B,C') {
      errors.push(`基准事件 ${ev.id} 选项序列为 [${cids.join(',')}]，预期为 [A,B,C]`);
    }
  }

  // 2. 读取并严校验 6 个既有事件扩容分片
  const shardSize = Math.ceil(baseEvents.length / EXPAND_SHARD_FILES.length);
  const expandByEventId = new Map();
  let expandShardsLoaded = 0;

  EXPAND_SHARD_FILES.forEach((fileName, shardIdx) => {
    const fullPath = path.join(opts.shardsDir, fileName);
    const expectedSlice = baseEvents.slice(shardIdx * shardSize, (shardIdx + 1) * shardSize);
    const expectedIds = expectedSlice.map((e) => e.id);

    if (!fs.existsSync(fullPath)) {
      if (!opts.allowPartial) errors.push(`缺少扩容分片: ${fileName}（预期 ${expectedIds.length} 行）`);
      return;
    }
    expandShardsLoaded++;
    const recs = readShardCSV(fullPath, HEADERS_26, errors);
    if (recs.length !== expectedIds.length) {
      errors.push(`${fileName}: 行数不符（期望 ${expectedIds.length} 行，实际 ${recs.length} 行）`);
    }

    const expectedSet = new Set(expectedIds);
    const seenInShard = new Set();

    recs.forEach((rec, idx) => {
      const ctx = `${fileName}:${rec._line} (${rec.event_id}[${rec.choice_id}])`;
      if (!expectedSet.has(rec.event_id)) {
        errors.push(`${ctx}: event_id 不属于分片 ${shardIdx + 1} 分配范围`);
        return;
      }
      if (seenInShard.has(rec.event_id)) {
        errors.push(`${ctx}: 同一 event_id 在分片内重复`);
        return;
      }
      seenInShard.add(rec.event_id);
      if (expectedIds[idx] && expectedIds[idx] !== rec.event_id) {
        warnings.push(`${ctx}: 顺序与基准第 ${idx + 1} 条 (${expectedIds[idx]}) 不一致（合表时将按基准顺序插回）`);
      }
      if (rec.choice_id !== 'D') {
        errors.push(`${ctx}: 扩容分片 choice_id 必须为 'D'，实际 "${rec.choice_id}"`);
      }

      const baseRef = baseById.get(rec.event_id).rows[0];
      for (const col of STRICT_STRUCTURAL_COLS) {
        if ((rec[col] ?? '') !== (baseRef[col] ?? '')) {
          errors.push(`${ctx}: 结构字段 ${col} 与基准不一致（基准="${baseRef[col]}" vs 分片="${rec[col]}"）`);
        }
      }
      for (const col of ['title', 'summary', 'triggers']) {
        if ((rec[col] ?? '') !== (baseRef[col] ?? '')) {
          warnings.push(`${ctx}: 元数据 ${col} 与基准有细微差异（合表将保留基准字段以防误改）`);
        }
      }

      validateCommonRow(rec, ctx, errors, warnings, false);
      expandByEventId.set(rec.event_id, rec);
    });

    for (const id of expectedIds) {
      if (!seenInShard.has(id)) {
        errors.push(`${fileName}: 遗漏分配的 event_id "${id}"`);
      }
    }
  });

  // 3. 读取并严校验 2 个新增事件分片
  const newEventsList = [];
  const seenNewEventIds = new Set();
  let newShardsLoaded = 0;

  for (const spec of NEW_SHARD_FILES) {
    const fullPath = path.join(opts.shardsDir, spec.file);
    if (!fs.existsSync(fullPath)) {
      if (!opts.allowPartial) errors.push(`缺少新事件分片: ${spec.file}`);
      continue;
    }
    newShardsLoaded++;
    const recs = readShardCSV(fullPath, HEADERS_26, errors);
    const grouped = new Map();

    for (const rec of recs) {
      const ctx = `${spec.file}:${rec._line} (${rec.event_id}[${rec.choice_id}])`;
      if (!/^EV_P6_[A-Z0-9_]+$/.test(rec.event_id)) {
        errors.push(`${ctx}: 新增事件 ID 须以 EV_P6_ 开头（仅含大写字母/数字/下划线）`);
      }
      if (baseById.has(rec.event_id)) {
        errors.push(`${ctx}: 新增事件 ID 与既有基准事件冲突`);
      }
      if (!grouped.has(rec.event_id)) {
        if (seenNewEventIds.has(rec.event_id)) {
          errors.push(`${ctx}: 新增事件 ID 在多个新分片间重复`);
        }
        seenNewEventIds.add(rec.event_id);
        grouped.set(rec.event_id, []);
      }
      grouped.get(rec.event_id).push(rec);
      validateCommonRow(rec, ctx, errors, warnings, true);

      const phase = Number(rec.phase);
      const minAct = Number(rec.min_act);
      const maxAct = Number(rec.max_act);
      if (phase !== spec.expectedPhase) {
        errors.push(`${ctx}: ${spec.file} 要求 phase=${spec.expectedPhase}，实际 ${rec.phase}`);
      }
      if (minAct < spec.minActLo || maxAct > spec.maxActHi) {
        errors.push(`${ctx}: ${spec.file} 要求幕次范围 ${spec.minActLo}..${spec.maxActHi}，实际 ${rec.min_act}..${rec.max_act}`);
      }
    }

    for (const [evId, evRows] of grouped.entries()) {
      const ctx = `${spec.file} (${evId})`;
      const cids = evRows.map((r) => r.choice_id);
      if (cids.join(',') !== 'A,B,C,D') {
        errors.push(`${ctx}: 新增事件必须恰好包含按序 4 选项 A,B,C,D，实际 [${cids.join(',')}]`);
      }
      const head = evRows[0];
      for (let i = 1; i < evRows.length; i++) {
        for (const col of [...EVENT_META_COLS, 'decline_severity']) {
          if ((evRows[i][col] ?? '') !== (head[col] ?? '')) {
            errors.push(`${ctx}: 第 ${i + 1} 行列 ${col} 与首行不一致`);
          }
        }
      }
      if (!evRows.some((r) => r.demand_tier === 'micro' || r.demand_tier === 'political_small')) {
        warnings.push(`${ctx}: 4 个选项中缺少低消耗档（micro / political_small）`);
      }
      newEventsList.push({ id: evId, rows: evRows });
    }
  }

  // 4. 组装完整合表并做跨表旗标完整性检查
  const mergedRows = [];
  const baseProducedFlags = new Set();
  for (const ev of baseEvents) {
    for (const r of ev.rows) {
      for (const k of parseFlagsKeys(r.set_flags_success, 'base', [])) baseProducedFlags.add(k);
      for (const k of parseFlagsKeys(r.set_flags_fail, 'base', [])) baseProducedFlags.add(k);
    }
  }

  for (const ev of baseEvents) {
    const dRow = expandByEventId.get(ev.id);
    const severity = dRow?.decline_severity || ev.rows[0].decline_severity || '';
    for (const r of ev.rows) {
      mergedRows.push({
        ...r,
        demand_tier: r.demand_tier || '',
        decline_severity: severity,
      });
    }
    if (dRow) {
      // 以基准事件级元数据为准，防止分片意外漂移旧文案，保留 D 的选项与两列新注解
      const canonical = { ...dRow };
      const baseRef = ev.rows[0];
      for (const col of EVENT_META_COLS) canonical[col] = baseRef[col];
      mergedRows.push(canonical);
    }
  }

  const newProducedFlags = new Set();
  for (const ev of newEventsList) {
    for (const r of ev.rows) {
      for (const k of parseFlagsKeys(r.set_flags_success, 'new', [])) newProducedFlags.add(k);
      for (const k of parseFlagsKeys(r.set_flags_fail, 'new', [])) newProducedFlags.add(k);
      mergedRows.push(r);
    }
  }

  for (const nf of newProducedFlags) {
    if (baseProducedFlags.has(nf)) {
      warnings.push(`新事件产出旗标 "${nf}" 与既有基础旗标同名，请确认是有意联动而非误撞名`);
    }
  }

  // 全表悬空 require_flags 检查（若 allowPartial 且缺少部分分片则降级为警告）
  const allProducedFlags = new Set();
  for (const r of mergedRows) {
    for (const k of parseFlagsKeys(r.set_flags_success, 'merged', [])) allProducedFlags.add(k);
    for (const k of parseFlagsKeys(r.set_flags_fail, 'merged', [])) allProducedFlags.add(k);
  }
  const seenEventsCheckedFlags = new Set();
  for (const r of mergedRows) {
    if (seenEventsCheckedFlags.has(r.event_id)) continue;
    seenEventsCheckedFlags.add(r.event_id);
    for (const rawFlag of parseList(r.require_flags)) {
      const key = rawFlag.replace(/^!/, '');
      if (!allProducedFlags.has(key)) {
        const msg = `悬空前置旗标: ${r.event_id} 需要 "${rawFlag}"，但合表中无任何选项设置 "${key}"`;
        if (opts.allowPartial) warnings.push(msg);
        else errors.push(msg);
      }
    }
  }

  // 统计分布
  const tierCounts = {};
  const sevCounts = {};
  const seenSevEvents = new Set();
  for (const r of mergedRows) {
    if (r.demand_tier) tierCounts[r.demand_tier] = (tierCounts[r.demand_tier] ?? 0) + 1;
    if (!seenSevEvents.has(r.event_id)) {
      seenSevEvents.add(r.event_id);
      if (r.decline_severity) sevCounts[r.decline_severity] = (sevCounts[r.decline_severity] ?? 0) + 1;
    }
  }

  console.log('=== MERGE-EVENT-SHARDS 校验摘要 ===');
  console.log({
    mode: opts.dryRun ? 'dry-run' : 'write',
    allowPartial: opts.allowPartial,
    baseEvents: baseEvents.length,
    expandShardsLoaded: `${expandShardsLoaded}/${EXPAND_SHARD_FILES.length}`,
    expandedDRows: expandByEventId.size,
    newShardsLoaded: `${newShardsLoaded}/${NEW_SHARD_FILES.length}`,
    newEvents: newEventsList.length,
    mergedTotalEvents: seenSevEvents.size,
    mergedTotalRows: mergedRows.length,
    explicitTierCounts: tierCounts,
    declineSeverityCounts: sevCounts,
    totalProducedFlags: allProducedFlags.size,
    warnings: warnings.length,
    errors: errors.length,
  });

  if (warnings.length > 0) {
    console.warn('\n[WARNINGS]');
    for (const w of warnings.slice(0, 40)) console.warn('  -', w);
    if (warnings.length > 40) console.warn(`  ... 其余 ${warnings.length - 40} 条警告省略`);
  }

  if (errors.length > 0) {
    console.error('\n[ERRORS]');
    for (const e of errors.slice(0, 60)) console.error('  ✗', e);
    if (errors.length > 60) console.error(`  ... 其余 ${errors.length - 60} 条错误省略`);
    process.exit(1);
  }

  if (opts.dryRun) {
    console.log('\nDRY_RUN_OK: 全部校验通过，未修改磁盘文件。');
    process.exit(0);
  }

  if (opts.allowPartial) {
    console.error('拒绝写盘：--allow-partial 仅允许与 --dry-run 搭配使用。');
    process.exit(1);
  }

  const outLines = [HEADERS_26.join(','), ...mergedRows.map((r) => formatCSVRow(r, HEADERS_26))];
  fs.writeFileSync(opts.out, '\uFEFF' + outLines.join('\r\n') + '\r\n', 'utf8');
  console.log(`\nMERGED_CSV_WRITTEN: ${mergedRows.length} rows -> ${opts.out}`);

  if (!opts.noCompile) {
    const compileScript = path.join(__dirname, 'compile-events.mjs');
    execFileSync(process.execPath, [compileScript], { stdio: 'inherit', cwd: rootDir });
  }
}

main();
