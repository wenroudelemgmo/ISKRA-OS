// 将 data/events/events_master.csv（带UTF-8 BOM，可用Excel/WPS直接编辑）
// 校验并编译为 data/events/events_compiled.json 与可读版 data/events/events_master.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const csvPath = path.join(rootDir, 'data', 'events', 'events_master.csv');
const jsonPath = path.join(rootDir, 'data', 'events', 'events_compiled.json');
const mdPath = path.join(rootDir, 'data', 'events', 'events_master.md');
const manifestPath = path.join(rootDir, 'data', 'schema', 'event_manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const VALID_TRIGGERS = new Set(manifest.triggers);
const VALID_EFFECTS = new Set(manifest.effects);
const VALID_WORKLINES = new Set(manifest.worklines);
const VALID_ENGINES = new Set(manifest.engines);
const VALID_DELAYED_TAGS = new Set(manifest.delayedTags);
const VALID_COUNTRIES = new Set(manifest.countries);
const VALID_POLICIES = new Set(manifest.policies);

function parseCSV(text) {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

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
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function parseTriggers(str, ctx = '') {
  if (!str || !str.trim()) return [];
  return str
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((expr) => {
      const m = expr.match(/^([a-zA-Z0-9_.]+)\s*(>=|<=|==|>|<)\s*(-?\d+(?:\.\d+)?)$/);
      if (!m) {
        throw new Error(`${ctx}无法解析触发条件表达式: "${expr}"`);
      }
      const key = m[1];
      const val = Number(m[3]);
      if (!Number.isFinite(val)) throw new Error(`${ctx}触发数值非有限数: "${expr}"`);
      if (!key.startsWith('story.') && !VALID_TRIGGERS.has(key)) {
        throw new Error(`${ctx}未在 event_manifest.json 注册的触发指标: "${key}"`);
      }
      return { metric: key, op: m[2], value: val };
    });
}

function parseEffects(str, ctx = '') {
  const out = {};
  if (!str || !str.trim()) return out;
  for (const part of str.split(';')) {
    const s = part.trim();
    if (!s) continue;
    const idx = s.indexOf(':');
    if (idx < 0) throw new Error(`${ctx}无法解析数值效果表达式（需要 key:val）: "${s}"`);
    const k = s.slice(0, idx).trim();
    const v = Number(s.slice(idx + 1).trim());
    if (!Number.isFinite(v)) throw new Error(`${ctx}效果数值非有限数: "${s}"`);
    if (!VALID_EFFECTS.has(k)) {
      throw new Error(`${ctx}未在 event_manifest.json 注册的效果键: "${k}"`);
    }
    out[k] = v;
  }
  return out;
}

function parseCheck(str, ctx = '') {
  if (!str || !str.trim()) return {};
  const parts = str.split(';').map((s) => s.trim()).filter(Boolean);
  const res = {};
  for (const p of parts) {
    const [k, v] = p.split('=').map((x) => x.trim());
    if (k === 'workline') {
      if (!VALID_WORKLINES.has(v)) throw new Error(`${ctx}无效工作线: "${v}"`);
      res.checkWorkline = v;
    } else if (k === 'metric') {
      if (!v.startsWith('story.') && !VALID_TRIGGERS.has(v)) throw new Error(`${ctx}无效检定指标: "${v}"`);
      res.checkMetric = v;
    } else if (k === 'threshold') {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`${ctx}无效检定阈值: "${v}"`);
      res.threshold = n;
    } else if (k === 'failTag') {
      if (!VALID_DELAYED_TAGS.has(v)) throw new Error(`${ctx}无效 failTag: "${v}"`);
      res.plantTagOnFail = v;
    } else if (k === 'winTag') {
      if (!VALID_DELAYED_TAGS.has(v)) throw new Error(`${ctx}无效 winTag: "${v}"`);
      res.plantTagOnSuccess = v;
    }
  }
  return res;
}

function parseFlags(str) {
  const out = {};
  if (!str || !str.trim()) return undefined;
  for (const part of str.split(';')) {
    const s = part.trim();
    if (!s) continue;
    const eq = s.indexOf('=');
    if (eq < 0) {
      out[s] = true;
    } else {
      const k = s.slice(0, eq).trim();
      const rawV = s.slice(eq + 1).trim();
      if (rawV === 'true') out[k] = true;
      else if (rawV === 'false') out[k] = false;
      else if (!Number.isNaN(Number(rawV))) out[k] = Number(rawV);
      else out[k] = rawV;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseList(str) {
  if (!str || !str.trim()) return undefined;
  const arr = str.split(';').map((s) => s.trim()).filter(Boolean);
  return arr.length > 0 ? arr : undefined;
}

if (!fs.existsSync(csvPath)) {
  console.error(`未找到事件总表: ${csvPath}`);
  process.exit(1);
}

const raw = fs.readFileSync(csvPath, 'utf8');
const rows = parseCSV(raw);
if (rows.length < 2) {
  console.error('事件总表为空');
  process.exit(1);
}

const headers = rows[0].map((h) => h.trim());
const records = rows.slice(1).map((r, idx) => {
  const obj = {};
  headers.forEach((h, i) => {
    obj[h] = (r[i] ?? '').trim();
  });
  obj._line = idx + 2;
  return obj;
});

const VALID_DEMAND_TIERS = new Set([
  'micro',
  'political_small',
  'political_big',
  'technical',
  'field_normal',
  'field_intense',
  'public_forum', 'community_service', 'city_service',
]);
const VALID_DECLINE_SEVERITIES = new Set(['mild', 'moderate', 'severe']);

const eventMap = new Map();
for (const rec of records) {
  const id = rec.event_id;
  if (!id) throw new Error(`第 ${rec._line} 行缺少 event_id`);
  const ctx = `第 ${rec._line} 行 (${id}[${rec.choice_id}]) `;
  if (!eventMap.has(id)) {
    const countryFilter = parseList(rec.country_filter);
    if (countryFilter) {
      for (const cid of countryFilter) {
        if (!VALID_COUNTRIES.has(cid)) throw new Error(`${ctx}无效 country_filter: "${cid}"`);
      }
    }
    if (!VALID_ENGINES.has(rec.engine)) throw new Error(`${ctx}无效 engine: "${rec.engine}"`);
    const requireFlags = parseList(rec.require_flags);
    eventMap.set(id, {
      id,
      title: rec.title,
      phase: Number(rec.phase),
      minAct: Number(rec.min_act),
      maxAct: Number(rec.max_act),
      engine: rec.engine,
      category: rec.category,
      cooldownTurns: Number(rec.cooldown_turns || 4),
      weight: Number(rec.weight || 10),
      sourceSender: rec.sender || '加密中继站',
      summary: rec.summary,
      triggers: parseTriggers(rec.triggers, ctx),
      ...(countryFilter ? { countryFilter } : {}),
      ...(requireFlags ? { requireFlags } : {}),
      choices: [],
    });
  }
  const ev = eventMap.get(id);
  const declineSeverity = rec.decline_severity;
  if (declineSeverity) {
    if (!VALID_DECLINE_SEVERITIES.has(declineSeverity)) {
      throw new Error(`第 ${rec._line} 行 (${id}) 无效的 decline_severity: "${declineSeverity}"`);
    }
    if (ev.declineSeverity && ev.declineSeverity !== declineSeverity) {
      throw new Error(`第 ${rec._line} 行 (${id}) decline_severity 冲突: "${ev.declineSeverity}" vs "${declineSeverity}"`);
    }
    ev.declineSeverity = declineSeverity;
  }
  const demandTier = rec.demand_tier;
  if (demandTier && !VALID_DEMAND_TIERS.has(demandTier)) {
    throw new Error(`第 ${rec._line} 行 (${id}[${rec.choice_id}]) 无效的 demand_tier: "${demandTier}"`);
  }
  const checkMeta = parseCheck(rec.prep_check, ctx);
  const setFlagsOnSuccess = parseFlags(rec.set_flags_success);
  const setFlagsOnFail = parseFlags(rec.set_flags_fail);
  if (setFlagsOnSuccess) {
    for (const fk of Object.keys(setFlagsOnSuccess)) {
      if (fk.startsWith('policy_enact:')) {
        const pid = fk.slice('policy_enact:'.length);
        if (!VALID_POLICIES.has(pid)) throw new Error(`${ctx}无效制度登记旗标: "${fk}"`);
        if (setFlagsOnFail && Object.hasOwn(setFlagsOnFail, fk)) {
          throw new Error(`${ctx}禁止成败双分支同时写制度登记旗标: "${fk}"`);
        }
      }
    }
  }
  if (setFlagsOnFail) {
    for (const fk of Object.keys(setFlagsOnFail)) {
      if (fk.startsWith('policy_enact:')) throw new Error(`${ctx}失败分支不允许登记制度旗标: "${fk}"`);
    }
  }
  ev.choices.push({
    id: rec.choice_id,
    label: rec.choice_label,
    stanceHint: rec.stance_hint,
    ...(demandTier ? { demandTier } : {}),
    rule: {
      ...checkMeta,
      ...(setFlagsOnSuccess ? { setFlagsOnSuccess } : {}),
      ...(setFlagsOnFail ? { setFlagsOnFail } : {}),
      successNarrative: rec.success_text,
      failureNarrative: rec.failure_text,
      successEffects: parseEffects(rec.success_effects, ctx),
      failureEffects: parseEffects(rec.failure_effects, ctx),
    },
  });
}

const compiled = Array.from(eventMap.values());
for (const ev of compiled) {
  if (ev.choices.length < 2) {
    throw new Error(`事件 ${ev.id} 至少需要 2 个选项`);
  }
}

fs.writeFileSync(jsonPath, JSON.stringify(compiled) + '\n', 'utf8');

// 同步生成一份方便人类在编辑器里直接浏览的 Markdown 表格（超 2500 卡时自动切换为紧凑统计索引以保极速编译）
const fullMd = process.argv.includes('--full-md') || compiled.length <= 2500;
const mdLines = [
  '# 政治模拟事件总表（自动由 `events_master.csv` 同步生成）',
  '',
  '> 如需增改事件或调整讽刺文案，请直接用 Excel / WPS / 任意表格工具打开编辑 `data/events/events_master.csv`，随后运行 `npm run compile-events` 即可自动校验并同步到游戏引擎与本阅览表。',
  '',
  `当前共收录 **${compiled.length}** 个核心事件（含第一阶段夺权与第二阶段巩固），所有选项均遵循“**绝不锁死、事前布线决定事后生路**”原则。`,
  '',
];

if (fullMd) {
  for (const ev of compiled) {
    mdLines.push(`## [${ev.id}] ${ev.title}`);
    const scopeBits = [
      `第 ${ev.phase} 阶段（第 ${ev.minAct}–${ev.maxAct} 幕）`,
      `矛盾引擎：\`${ev.engine}\``,
      `发件来源：${ev.sourceSender}`,
    ];
    if (ev.countryFilter) scopeBits.push(`专属国家：\`${ev.countryFilter.join(', ')}\``);
    if (ev.requireFlags) scopeBits.push(`前置剧情链：\`${ev.requireFlags.join(' && ')}\``);
    mdLines.push(`- **配置**：${scopeBits.join(' | ')}`);
    mdLines.push(`- **触发阈值**：\`${ev.triggers.map((t) => `${t.metric} ${t.op} ${t.value}`).join(' && ') || '常规轮换'}\``);
    mdLines.push(`- **急件正文**：${ev.summary}`);
    mdLines.push('');
    mdLines.push('| 选项 | 按钮标题 | 立场提示 | 准备充分结果 | 缺乏准备/硬上后果 |');
    mdLines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const c of ev.choices) {
      const esc = (s) => (s || '').replace(/\|/g, '｜').replace(/\n/g, ' ');
      mdLines.push(`| **${c.id}** | ${esc(c.label)} | ${esc(c.stanceHint)} | ${esc(c.rule.successNarrative)} | ${esc(c.rule.failureNarrative)} |`);
    }
    mdLines.push('');
  }
} else {
  const byPhase = { 1: 0, 2: 0 };
  const byEngine = {};
  for (const ev of compiled) {
    byPhase[ev.phase] = (byPhase[ev.phase] || 0) + 1;
    byEngine[ev.engine] = (byEngine[ev.engine] || 0) + 1;
  }
  mdLines.push(`- 第一阶段：${byPhase[1]} 条 | 第二阶段：${byPhase[2]} 条`);
  mdLines.push(`- 引擎分布：${Object.entries(byEngine).map(([k, v]) => `\`${k}\`=${v}`).join(' · ')}`);
  mdLines.push('');
  mdLines.push('| ID | 阶段 | 幕次 | 引擎 | 分类 | 标题 |');
  mdLines.push('| :--- | :---: | :---: | :--- | :--- | :--- |');
  for (const ev of compiled) {
    const esc = (s) => (s || '').replace(/\|/g, '｜').replace(/\n/g, ' ');
    mdLines.push(`| ${ev.id} | P${ev.phase} | ${ev.minAct}-${ev.maxAct} | ${ev.engine} | ${esc(ev.category)} | ${esc(ev.title)} |`);
  }
}

fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf8');
console.log(`COMPILED_EVENTS_OK: ${compiled.length} events -> ${jsonPath}`);
