// 严格校验 data/events/shards/v15_*.csv 单个或多个分片的独立脚本（直连 data/schema/event_manifest.json）
// 用法: node scripts/validate-v15-shard.mjs <shard1.csv> [shard2.csv ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'schema', 'event_manifest.json'), 'utf8'));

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

const VALID_DEMAND_TIERS = new Set(manifest.demandTiers);
const VALID_DECLINE_SEVERITIES = new Set(manifest.declineSeverities);
const VALID_ENGINES = new Set(manifest.engines);
const P1_WORKLINES = new Set(manifest.phase1Worklines);
const P2_WORKLINES = new Set(manifest.phase2Worklines);
const VALID_WORKLINES = new Set(manifest.worklines);
const VALID_COUNTRIES = new Set(manifest.countries);
const VALID_TAGS = new Set(manifest.delayedTags);
const VALID_POLICIES = new Set(manifest.policies);
const VALID_TRIGGERS = new Set(manifest.triggers);
const VALID_EFFECTS = new Set(manifest.effects);

const P2_ONLY_METRICS = new Set([
  'specialistUsability', 'specialistSabotageRisk', 'cityMaintenance',
  'oldRemnantCounterattack', 'cadreCorruption', 'postWinRelaxation',
  'newLaborDiscipline', 'breathingRoomUsed',
  'consolidationTurnsSurvived', 'consolidationTargetTurns',
  'treasuryOperatingGap', 'treasuryLiquidMonths', 'treasuryDebtRatio',
  'scadaSovereignty', 'clearingAutonomy', 'counterDisinfoResilience',
  'digitalAuditCoverage', 'auditQueue',
  'publicOwnershipShare', 'coopOwnershipShare', 'privateOwnershipShare',
  'expropriationProgress', 'coopProgress',
]);

const P2_ONLY_EFFECTS = new Set([
  'specialistUsability', 'specialistSabotageRisk', 'cityMaintenance',
  'oldRemnantCounterattack', 'cadreCorruption', 'postWinRelaxation',
  'newLaborDiscipline', 'breathingRoomUsed',
  'scadaSovereignty', 'clearingAutonomy', 'counterDisinfoResilience',
  'digitalAuditCoverage', 'auditQueue',
  'expropriationProgress', 'coopProgress',
]);

// 与 viewAudit.ts + profileSave.test.ts 严格对齐，零漏检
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

function parseFlagKeys(str, ctx, errors, isSuccess) {
  const keys = [];
  for (const s of parseList(str)) {
    const eq = s.indexOf('=');
    const k = (eq < 0 ? s : s.slice(0, eq)).trim();
    if (k.startsWith('policy_enact:')) {
      const pid = k.slice('policy_enact:'.length);
      if (!isSuccess) {
        errors.push(`${ctx}: 失败分支禁止写制度登记旗标 "${k}"`);
      } else if (!VALID_POLICIES.has(pid)) {
        errors.push(`${ctx}: 无效制度登记旗标 "${k}"`);
      } else {
        keys.push(k);
      }
      continue;
    }
    if (!/^[a-z0-9_]+$/.test(k)) {
      errors.push(`${ctx}: 旗标名须为小写字母/数字/下划线 -> "${k}"`);
    } else {
      keys.push(k);
    }
  }
  return keys;
}

function loadExistingBaseline() {
  const masterPath = path.join(rootDir, 'data', 'events', 'events_master.csv');
  const ids = new Set();
  const titles = new Set();
  const flags = new Set();
  if (!fs.existsSync(masterPath)) return { ids, titles, flags };
  const rows = parseCSVWithLines(fs.readFileSync(masterPath, 'utf8'));
  const h = rows[0].cells.map((x) => x.trim());
  const idIdx = h.indexOf('event_id');
  const tIdx = h.indexOf('title');
  const sIdx = h.indexOf('set_flags_success');
  const fIdx = h.indexOf('set_flags_fail');
  for (let i = 1; i < rows.length; i++) {
    const c = rows[i].cells;
    const id = (c[idIdx] ?? '').trim();
    if (!id || id.startsWith('EV_V15_')) continue;
    ids.add(id);
    const title = (c[tIdx] ?? '').trim();
    if (title) titles.add(title);
    for (const k of parseList(c[sIdx])) flags.add(k.split('=')[0].trim());
    for (const k of parseList(c[fIdx])) flags.add(k.split('=')[0].trim());
  }
  return { ids, titles, flags };
}

export function validateV15Files(filePaths) {
  const errors = [];
  const warnings = [];
  const { ids: existingIds, titles: existingTitles, flags: existingFlags } = loadExistingBaseline();
  const allEvents = new Map();
  const seenTitles = new Map(); // title -> event_id
  const flagProducers = new Map();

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
      if (!/^EV_V15_[A-Z0-9_]+$/.test(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 须符合 EV_V15_[A-Z0-9_]+ -> "${rec.event_id}"`);
      }
      if (/AI/.test(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 禁止含 AI 子串 -> "${rec.event_id}"`);
      }
      if (existingIds.has(rec.event_id)) {
        errors.push(`${base}:${r.line}: event_id 与基线总表冲突 -> "${rec.event_id}"`);
      }
      if (!grouped.has(rec.event_id)) {
        if (allEvents.has(rec.event_id)) {
          errors.push(`${base}:${r.line}: event_id 在分片间重复 -> "${rec.event_id}"`);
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

      if (existingTitles.has(head.title)) {
        errors.push(`${evCtx}: 标题与基线总表重名 -> "${head.title}"`);
      } else if (seenTitles.has(head.title)) {
        errors.push(`${evCtx}: 标题与分片内 ${seenTitles.get(head.title)} 重名 -> "${head.title}"`);
      } else {
        seenTitles.set(head.title, evId);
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

      // Triggers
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
          errors.push(`${evCtx}: trigger 请使用 >=, <=, == -> "${expr}"`);
        }
        if (key.startsWith('story.')) {
          const fk = key.slice(6);
          if (op !== '>=' || val !== 1) errors.push(`${evCtx}: story 触发须为 story.<flag>>=1 -> "${expr}"`);
          storyTriggerFlags.push(fk);
          hasNonTime = true;
          continue;
        }
        if (!VALID_TRIGGERS.has(key)) errors.push(`${evCtx}: 未在 event_manifest.json 注册的触发指标 "${key}"`);
        if (phase === 1 && P2_ONLY_METRICS.has(key)) {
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
      if (/物价失控|物价脱缰/.test(head.title + head.summary)) {
        if ((bounds.inflationRate?.[0] ?? -Infinity) < 75) {
          errors.push(`${evCtx}: 标题或正文含“物价失控/物价脱缰”，触发条件必须含 inflationRate>=75`);
        }
      }

      for (const col of ['title', 'sender', 'summary']) {
        const val = head[col];
        if (!val) errors.push(`${evCtx}: 必填列 ${col} 为空`);
        const fm = val.match(FORBIDDEN_RE);
        if (fm) errors.push(`${evCtx}: 列 ${col} 命中禁用词 "${fm[0]}" -> ${val.slice(0, 60)}`);
      }
      if (head.summary.length < 50) errors.push(`${evCtx}: summary 过短 (${head.summary.length} 字，须>=50)`);

      const reqFlags = parseList(head.require_flags);
      for (const rf of reqFlags) {
        const clean = rf.replace(/^!/, '');
        if (!/^[a-z0-9_]+$/.test(clean)) errors.push(`${evCtx}: 非法 require_flags "${rf}"`);
      }

      let hasLowTier = false;
      const producedFlags = new Set();
      for (const rec of evRows) {
        const ctx = `${base}:${rec._line} (${evId}[${rec.choice_id}])`;
        if (!VALID_DEMAND_TIERS.has(rec.demand_tier)) {
          errors.push(`${ctx}: 无效 demand_tier "${rec.demand_tier}"`);
        }
        if (rec.demand_tier === 'micro' || rec.demand_tier === 'political_small') hasLowTier = true;

        if (!rec.prep_check) {
          errors.push(`${ctx}: prep_check 不能为空`);
        } else {
          let hasCheck = false;
          let hasWorkline = false;
          let hasMetric = false;
          for (const p of parseList(rec.prep_check)) {
            const eq = p.indexOf('=');
            if (eq < 0) { errors.push(`${ctx}: prep_check 缺少 '=' -> "${p}"`); continue; }
            const k = p.slice(0, eq).trim();
            const v = p.slice(eq + 1).trim();
            if (k === 'workline') {
              hasCheck = true; hasWorkline = true;
              if (!VALID_WORKLINES.has(v)) errors.push(`${ctx}: 未知 workline "${v}"`);
              if (phase === 1 && !P1_WORKLINES.has(v)) errors.push(`${ctx}: Phase 1 禁用工作线 "${v}"`);
              if (phase === 2 && !P2_WORKLINES.has(v)) errors.push(`${ctx}: Phase 2 请使用有效工作线而非旧线 "${v}"`);
            } else if (k === 'metric') {
              hasCheck = true; hasMetric = true;
              if (!VALID_TRIGGERS.has(v)) errors.push(`${ctx}: 未知 prep metric "${v}"`);
              if (phase === 1 && P2_ONLY_METRICS.has(v)) errors.push(`${ctx}: Phase 1 禁用 Phase 2 指标 "${v}"`);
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
          if (hasWorkline && hasMetric) errors.push(`${ctx}: prep_check 不可同时写 workline 和 metric`);
        }

        for (const field of ['success_effects', 'failure_effects']) {
          const effList = parseList(rec[field]);
          if (effList.length === 0) errors.push(`${ctx}: ${field} 不能为空`);
          for (const s of effList) {
            const idx = s.indexOf(':');
            if (idx < 0) { errors.push(`${ctx}: ${field} 缺少 ':' -> "${s}"`); continue; }
            const k = s.slice(0, idx).trim();
            const v = Number(s.slice(idx + 1).trim());
            if (!VALID_EFFECTS.has(k)) errors.push(`${ctx}: ${field} 未在 event_manifest.json 注册的效果键 "${k}"`);
            if (phase === 1 && P2_ONLY_EFFECTS.has(k)) errors.push(`${ctx}: Phase 1 不可改 Phase 2 效果键 "${k}"`);
            if (!Number.isFinite(v) || v === 0) errors.push(`${ctx}: ${field} 数值须为非零有限数字 "${s}"`);
            if (k === 'cooptedPoints' && (v < 0 || v > 3)) errors.push(`${ctx}: cooptedPoints 须在 1..3 -> "${s}"`);
            if (k === 'cadres' && (v < -1 || v > 1)) errors.push(`${ctx}: cadres 变动过大 -> "${s}"`);
            if (k === 'funds' && (v < -65 || v > 65)) errors.push(`${ctx}: funds 变动须在 -65..65 -> "${s}"`);
            if (k === 'members' && (v < -8 || v > 8)) errors.push(`${ctx}: members 变动须在 -8..8 -> "${s}"`);
            if (k === 'helpers' && (v < -25 || v > 25)) errors.push(`${ctx}: helpers 变动须在 -25..25 -> "${s}"`);
            if ((k === 'buffer_food' || k === 'buffer_energy' || k === 'buffer_industry') && Math.abs(v) > 35) {
              errors.push(`${ctx}: 库存变动 ${k} 须在 -35..35 -> "${s}"`);
            }
            if ((k === 'realWageShock' || k === 'cpiShock' || k === 'expropriationProgress' || k === 'coopProgress') && Math.abs(v) > 12) {
              errors.push(`${ctx}: 结构变量 ${k} 变动须在 -12..12 -> "${s}"`);
            }
            if (k === 'verificationBacklog' && Math.abs(v) > 5000) {
              errors.push(`${ctx}: verificationBacklog 单次变动须在 -5000..5000 -> "${s}"`);
            }
            if (k === 'auditQueue' && Math.abs(v) > 12) {
              errors.push(`${ctx}: auditQueue 单次变动须在 -12..12 -> "${s}"`);
            }
            if (!['funds', 'members', 'helpers', 'cadres', 'cooptedPoints', 'lostContactCount', 'buffer_food', 'buffer_energy', 'buffer_industry', 'verificationBacklog'].includes(k) && Math.abs(v) > 24) {
              errors.push(`${ctx}: 指标 ${k} 变动幅度过大 (${v}，须 <=24)`);
            }
          }
        }

        for (const col of ['choice_label', 'stance_hint', 'success_text', 'failure_text']) {
          const val = rec[col];
          if (!val) errors.push(`${ctx}: 必填列 ${col} 为空`);
          const fm = val.match(FORBIDDEN_RE);
          if (fm) errors.push(`${ctx}: 列 ${col} 命中禁用词 "${fm[0]}" -> ${val.slice(0, 60)}`);
        }

        const sf = parseFlagKeys(rec.set_flags_success, ctx, errors, true);
        const ff = parseFlagKeys(rec.set_flags_fail, ctx, errors, false);
        for (const k of sf) {
          producedFlags.add(k);
          if (!flagProducers.has(k)) flagProducers.set(k, []);
          flagProducers.get(k).push(evId);
        }
        for (const k of ff) {
          producedFlags.add(k);
          if (!flagProducers.has(k)) flagProducers.set(k, []);
          flagProducers.get(k).push(evId);
        }
      }

      if (!hasLowTier) {
        errors.push(`${evCtx}: 至少须有1个选项的 demand_tier 为 micro 或 political_small`);
      }

      allEvents.set(evId, { head, rows: evRows, reqFlags, storyTriggerFlags, producedFlags, file: base });
    }
  }

  // Flag producer reachability check across validated shards + baseline
  for (const [evId, info] of allEvents.entries()) {
    const needed = [
      ...info.reqFlags.filter((f) => !f.startsWith('!')),
      ...info.storyTriggerFlags,
    ];
    for (const fk of needed) {
      if (!existingFlags.has(fk) && !flagProducers.has(fk)) {
        errors.push(`${info.file} (${evId}): 前置旗标 "${fk}" 在本批次及基线中均无生产者`);
      }
    }
  }

  return { errors, warnings, count: allEvents.size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('用法: node scripts/validate-v15-shard.mjs <shard1.csv> [shard2.csv ...]');
    process.exit(1);
  }
  const { errors, warnings, count } = validateV15Files(files);
  if (warnings.length) {
    console.log(`WARNINGS (${warnings.length}):`);
    for (const w of warnings.slice(0, 20)) console.log('  - ' + w);
  }
  if (errors.length) {
    console.error(`VALIDATION_FAILED: ${errors.length} errors across ${count} events`);
    for (const e of errors.slice(0, 80)) console.error('  ✗ ' + e);
    if (errors.length > 80) console.error(`  ... and ${errors.length - 80} more errors`);
    process.exit(1);
  }
  console.log(`VALIDATE_V15_OK: ${files.length} shard(s), ${count} events (${count * 4} rows), 0 errors`);
}
