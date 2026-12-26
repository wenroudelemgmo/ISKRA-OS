// 确定性合表脚本（v15）：保留全部既有基线（v9/v11/v13 共 1,995 卡），幂等合并全部 data/events/shards/v15_*.csv，
// 同步更新 semantic_review.json 与 current_claims.json，并调用 scripts/compile-events.mjs 生成 events_compiled.json。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HEADERS_26, parseCSVWithLines, validateV15Files } from './validate-v15-shard.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const masterPath = path.join(rootDir, 'data', 'events', 'events_master.csv');
const shardsDir = path.join(rootDir, 'data', 'events', 'shards');
const reviewPath = path.join(rootDir, 'data', 'events', 'semantic_review.json');
const claimsPath = path.join(rootDir, 'data', 'events', 'current_claims.json');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function escapeCSVCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatCSVRow(obj) {
  return HEADERS_26.map((h) => escapeCSVCell(obj[h] ?? '')).join(',');
}

function parseList(str) {
  if (!str || !str.trim()) return [];
  return str.split(';').map((s) => s.trim()).filter(Boolean);
}

function inferScope(head) {
  const reqs = parseList(head.require_flags);
  if (reqs.some((f) => !f.startsWith('!'))) return '已登记故事后续';
  const text = `${head.category} ${head.title}`;
  if (/议会|政党|多党|中派|圆桌|结盟|选举|法案|立法|表决|议案|听证|苏维埃|公决|清党|宪章/.test(text)) return '议案与议程';
  if (/物价|通胀|挤兑|违约|危机|风暴|总罢工|断供|禁运|起义之夜/.test(text)) return '已核局势';
  if (/谣言|热搜|水军|公关|声明|布道|媒体|爆料|造谣|深伪|摆拍|作秀/.test(text)) return '当事方说法';
  if (/港口|铁路|电网|工厂|医院|物流|园区|矿区|冷链|农区|高校|银行|变电站|兵营|发射|实验室|航天|食堂|托儿/.test(text)) return '领域来报';
  return '单一事件';
}

function inferTopic(head) {
  const catParts = head.category.split('/').map((s) => s.trim()).filter(Boolean);
  const raw = catParts[catParts.length - 1] || head.title.slice(0, 12);
  return raw.slice(0, 18);
}

function extractHardP1Claims(head) {
  const claims = {};
  const isP1 = Number(head.phase) === 1;
  const priceText = /物价失控|物价脱缰/.test(`${head.title}${head.summary}`);
  if (!isP1 && !priceText) return claims;
  const macroKeys = new Set(['inflationRate', 'debtStress', 'capitalFlight', 'spontaneity', 'economicCrisis', 'bourgeoisChaos', 'fiscalDeficit', 'coupClock']);
  for (const expr of parseList(head.triggers)) {
    const m = expr.match(/^([a-zA-Z0-9_.]+)\s*(>=|==)\s*(\d+(?:\.\d+)?)$/);
    if (!m) continue;
    const [, k, , rawV] = m;
    const v = Number(rawV);
    if (!macroKeys.has(k)) continue;
    if (isP1 && v >= 55) claims[k] = Math.max(claims[k] ?? 0, v);
    else if (priceText && k === 'inflationRate' && v >= 75) claims[k] = Math.max(claims[k] ?? 0, v);
  }
  return claims;
}

function main() {
  const shardFiles = fs.readdirSync(shardsDir)
    .filter((f) => /^v15_.*\.csv$/i.test(f))
    .sort();
  if (shardFiles.length === 0) {
    console.error('未找到任何 data/events/shards/v15_*.csv 分片文件');
    process.exit(1);
  }

  const shardAbsPaths = shardFiles.map((f) => path.join(shardsDir, f));
  console.log(`校验 ${shardFiles.length} 个 v15 分片...`);
  const { errors, count } = validateV15Files(shardAbsPaths);
  if (errors.length) {
    console.error(`MERGE_ABORTED: ${errors.length} validation errors across ${count} events`);
    for (const e of errors.slice(0, 60)) console.error('  ✗ ' + e);
    process.exit(1);
  }

  const rawMaster = fs.readFileSync(masterPath, 'utf8');
  const sep = rawMaster.includes('\r\n') ? '\r\n' : '\n';
  const masterRows = parseCSVWithLines(rawMaster);
  const masterHeader = masterRows[0].cells.map((x) => x.trim());
  if (masterHeader.length !== HEADERS_26.length || masterHeader.some((h, i) => h !== HEADERS_26[i])) {
    throw new Error('events_master.csv 表头非标准 26 列');
  }

  const baseRecords = [];
  const baseEventIds = new Set();
  for (let i = 1; i < masterRows.length; i++) {
    const rec = {};
    HEADERS_26.forEach((h, idx) => { rec[h] = (masterRows[i].cells[idx] ?? '').trim(); });
    if (rec.event_id.startsWith('EV_V15_')) continue;
    baseRecords.push(rec);
    baseEventIds.add(rec.event_id);
  }

  const newRecords = [];
  const newEventHeads = new Map();
  for (const fp of shardAbsPaths) {
    const rows = parseCSVWithLines(fs.readFileSync(fp, 'utf8'));
    for (let i = 1; i < rows.length; i++) {
      const rec = {};
      HEADERS_26.forEach((h, idx) => { rec[h] = (rows[i].cells[idx] ?? '').trim(); });
      if (baseEventIds.has(rec.event_id)) throw new Error(`ID 冲突: ${rec.event_id}`);
      newRecords.push(rec);
      if (!newEventHeads.has(rec.event_id)) newEventHeads.set(rec.event_id, rec);
    }
  }

  const allRecords = [...baseRecords, ...newRecords];
  const outCsv = '\uFEFF' + [HEADERS_26.join(','), ...allRecords.map(formatCSVRow)].join(sep) + sep;
  fs.writeFileSync(masterPath, outCsv, 'utf8');

  const review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'));
  const nextCards = {};
  for (const id of baseEventIds) {
    if (!review.cards[id]) throw new Error(`原 semantic_review.json 缺少基线事件: ${id}`);
    nextCards[id] = review.cards[id];
  }
  for (const [id, head] of newEventHeads.entries()) {
    nextCards[id] = {
      topic: inferTopic(head),
      scope: inferScope(head),
      textSha256: sha256(`${head.title}\n${head.summary}`),
      extraP1: {},
      rewrite: {},
    };
  }
  const nextReview = { cards: nextCards, options: review.options };
  fs.writeFileSync(reviewPath, JSON.stringify(nextReview) + '\n', 'utf8');

  const claims = JSON.parse(fs.readFileSync(claimsPath, 'utf8'));
  const nextClaims = {};
  for (const [k, v] of Object.entries(claims)) {
    if (!k.startsWith('EV_V15_')) nextClaims[k] = v;
  }
  let addedClaims = 0;
  for (const [id, head] of newEventHeads.entries()) {
    const hard = extractHardP1Claims(head);
    if (Object.keys(hard).length > 0) {
      nextClaims[id] = hard;
      addedClaims++;
    }
  }
  fs.writeFileSync(claimsPath, JSON.stringify(nextClaims, null, 2) + '\n', 'utf8');

  execFileSync(process.execPath, [path.join(rootDir, 'scripts', 'compile-events.mjs')], { stdio: 'inherit' });

  console.log(`MERGE_V15_OK: base=${baseEventIds.size} + new=${newEventHeads.size} => total=${baseEventIds.size + newEventHeads.size} events (${allRecords.length} choice rows), addedClaims=${addedClaims}`);
}

main();
