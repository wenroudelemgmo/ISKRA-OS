import type { EventOutcomeRule, IdeologyId, PopGroupId, SimulationState } from '../../data/schema/data_contract';
import { groupIds, shift, workerIds } from './classMatrix';
import { dispatchText } from './metadata';
import { changeCadres, syncCadres } from './cadreRoster';
import { eventById, metric, plant } from './contradictionEngines';
import { clamp, type Effort } from './politicalEconomy';

const support: Record<string, PopGroupId[]> = {
  support_workers: workerIds.filter(id => id !== 'labor_aristocracy'), support_labor_aristocracy: ['labor_aristocracy'],
  support_poor_farmers: ['rural_poor_laborers'], support_middle_farmers: ['middle_small_farmers'],
  support_small_business: ['small_employers', 'self_employed'], support_white_collar: ['white_collar_intelligentsia'],
  support_soldiers: ['rank_file_soldiers_aux'],
};
const beliefs: Record<string, [IdeologyId, PopGroupId[]]> = {
  ideology_socialist_workers: ['socialist', workerIds], ideology_anarchist_workers: ['anarchist', workerIds],
  ideology_nationalist_all: ['nationalist', groupIds], ideology_petty_workers: ['petty_bourgeois', workerIds],
  ideology_feudal_rural: ['feudal_religious', ['rural_poor_laborers', 'middle_small_farmers', 'rural_big_farmers']],
  ideology_bourgeois_white_collar: ['bourgeois', ['white_collar_intelligentsia', 'small_employers', 'self_employed']],
};
import {initializeSovereignty} from './cyberSurveillance';
import type {V4State,V4TurnOrders} from '../../data/schema/data_contract';
import {adjustPopulation} from './cadreRoster';
import {nightDomain,classifyEventTrack,resolveDeploymentBatch,commitDeploymentBatch,deploymentPreparation} from './eventDeployment';
import {recordEventDiplomacy} from './factionDynamics';
import type { EventCashLogItem } from '../../data/schema/data_contract';
import { reportCounter } from './counterReport';
export { reportCounter };
import { DAY } from './simulationClock';
import balance from '../../data/balance/v4_balance.json';
export function scaleEventFundsDelta(delta: number, W: number): number {
  // 正向筹款/遗产事件按当国月中位收入 0.65× 折算为真实货币（使大额遗产等事件真正形成实质财力跃升）；
  // 负向罚金/额外拨付按 0.15× 温和折算，避免与前置急件处置费叠加造成双重重扣。
  return delta >= 0 ? Math.round(delta * 0.65 * W) : Math.round(delta * 0.15 * W);
}
export function applyEffects(s:V4State,effects:Record<string,number>, scaleFunds = true, cashLogMeta?: { title: string; choiceLabel: string; source: EventCashLogItem['source'] }){
  const W = Math.max(100, Math.round(s.nationalScale?.medianMonthlyIncome ?? 4600));
  for(const [key,delta] of Object.entries(effects).sort(([a],[b])=>a<b?-1:1)){
    if(!Number.isFinite(delta))throw new Error('急件记录有误');
    if (key === '__severeCrackdownRaid') {
      // 放任高危搜捕反扑：对暴露最高的在岗中央骨干追加暴露并在越线时迫使其潜伏或被捕（严格走 syncCadres 保名册守恒）。
      for (let i = 0; i < Math.round(delta); i++) {
        const top = s.cadreRoster.filter(c => c.status === 'active').sort((a, b) => b.exposureHeat - a.exposureHeat || (a.id < b.id ? -1 : 1))[0];
        if (!top) break;
        top.exposureHeat = clamp(top.exposureHeat + 18);
        if (top.exposureHeat >= 68 || (s.p1.undergroundResilience < 35 && s.p1.policeStingMeter >= 42)) {
          const arrested = top.exposureHeat >= 85 || s.params.stateSurveillance >= 72;
          top.status = arrested ? 'arrested' : 'hiding';
          top.onReserve = false;
          top.assignedWorkline = null;
          syncCadres(s);
          reportCounter(s, s.clock.elapsedHours, 'provocateur_raid',
            arrested ? '观望放任导致骨干被捕' : '观望放任导致骨干被迫潜伏',
            `“${top.codename}”${top.title}因收网未予应对${arrested ? '遭警方拘捕' : '行迹暴露被迫转入深度潜伏'}。`,
            '及时应对专政反扑并强化地下加密网与审查。');
        }
      }
      continue;
    }
    if(key==='members'||key==='helpers')adjustPopulation(s,key,delta);
    else if (key === 'effectiveOrgPower') {
      // derive() reads these stocks twice per turn. Apply the event only once, at its source.
      const p = s.p1;
      p.peripheralCoverage = clamp(p.peripheralCoverage + .45 * delta);
      p.preparedness.hub_factory_cells = clamp(p.preparedness.hub_factory_cells + .45 * delta);
      p.consciousness = clamp(p.consciousness + .25 * delta);
    } else if (key === 'provocateurDepth') s.enemyOps.provocateurDepth = clamp(s.enemyOps.provocateurDepth + delta);
    else if (key === 'exposureHeat') {
      for (const c of s.cadreRoster) if (c.status === 'active') c.exposureHeat = clamp(c.exposureHeat + delta);
    } else if(key==='funds'){
      const scaledDelta = scaleFunds ? scaleEventFundsDelta(delta, W) : Math.round(delta);
      const old=s.resources.funds;s.resources.funds=Math.max(s.finance.restrictedCash,old+scaledDelta);
      const actualDelta = s.resources.funds - old;
      const b=s.lastBudget;
      if(b){
        b.eventAdjustment=(b.eventAdjustment??0)+actualDelta;
        if (actualDelta !== 0) {
          const meta = cashLogMeta ?? { title: '急件资金调整', choiceLabel: '直接结算', source: 'event' };
          (b.eventCashLogs ??= []).push({ title: dispatchText(meta.title), choiceLabel: dispatchText(meta.choiceLabel), amount: actualDelta, source: meta.source });
        }
      }
    }else if(key==='lostContactCount'){
      s.lostContactCount = Math.max(0, (s.lostContactCount ?? 0) + Math.round(delta));
    }else if(key==='parliamentaryArenaHeat')s.p1.parliamentaryArenaHeat=s.parliament.parliamentaryArenaHeat=clamp(s.parliament.parliamentaryArenaHeat+delta);
    else if (key === 'cadres') changeCadres(s, Math.round(delta));
    else if (key === 'cooptedPoints') s.cooptedPoints = Math.max(0, (s.cooptedPoints ?? 0) + delta);
    else if (support[key]) for (const id of support[key]) {
      const g = s.popGroups[id];
      g.support = clamp(g.support + delta, -100);
    } else if (beliefs[key]) {
      const [ideology, ids] = beliefs[key];
      for (const id of ids) shift(s.popGroups[id].ideology, ideology, delta);
    } else if (key === 'buffer_food' || key === 'buffer_energy' || key === 'buffer_industry') {
      const idx = key === 'buffer_food' ? 0 : key === 'buffer_energy' ? 1 : 2;
      const buf = s.demographics?.buffers?.[idx];
      if (buf) {
        const bounded = Math.max(-40, Math.min(40, delta));
        buf.stock = Math.max(0, buf.stock + bounded);
        buf.bufferMonths = buf.stock / 100;
        buf.note = bounded >= 0 ? '事件专项补库与调运到站' : '事件损耗或应急动用上游库存';
      }
    } else if (key === 'scadaSovereignty' || key === 'clearingAutonomy' || key === 'counterDisinfoResilience' || key === 'digitalAuditCoverage') {
      if (s.phase === 2) {
        const c = initializeSovereignty(s);
        c[key] = clamp(c[key] + delta);
      }
    } else if (key === 'auditQueue') {
      if (s.phase === 2) {
        const c = initializeSovereignty(s);
        c.auditQueue = Math.max(0, c.auditQueue + delta);
      }
    } else if (key === 'expropriationProgress' || key === 'coopProgress') {
      if (s.demographics) {
        const bounded = Math.max(-15, Math.min(15, delta)) / 100;
        s.demographics[key] = Math.max(0, Math.min(1, s.demographics[key] + bounded));
      }
    } else if (key === 'realWageShock' || key === 'cpiShock') {
      if (s.demographics) {
        const pct = Math.max(-15, Math.min(15, delta)) / 100;
        if (key === 'realWageShock') {
          s.demographics.realWageIndex = Math.max(0.35, Math.min(2.5, s.demographics.realWageIndex * (1 + pct)));
        } else {
          s.demographics.cpiIndex = Math.max(0.5, Math.min(5.0, s.demographics.cpiIndex * (1 + pct)));
        }
      }
    } else if (key === 'verificationBacklog') {
      if (s.organization.serviceRegister) {
        s.organization.serviceRegister.verificationBacklog = Math.max(
          0,
          Math.round((s.organization.serviceRegister.verificationBacklog ?? 0) + delta),
        );
      }
    } else if (key === 'cadre_loyalty_all' || key === 'cadre_loyalty_orthodox' || key === 'cadre_loyalty_mass' || key === 'cadre_loyalty_militant' || key === 'cadre_loyalty_critic') {
      const leanMap: Record<string, string | null> = {
        cadre_loyalty_all: null,
        cadre_loyalty_orthodox: 'orthodox',
        cadre_loyalty_mass: 'mass_organizer',
        cadre_loyalty_militant: 'militant_underground',
        cadre_loyalty_critic: 'intellectual_critic',
      };
      const wantLean = leanMap[key];
      for (const c of s.cadreRoster) {
        if (c.status === 'active' && (!wantLean || c.ideologyLean === wantLean)) {
          c.loyalty = Math.max(20, Math.min(100, c.loyalty + delta));
        }
      }
    } else {
      const target = [s.resources, s.p1, s.p2, ...(s.cyber ? [s.cyber] : [])].find(obj => Object.hasOwn(obj, key) && typeof Reflect.get(obj, key) === 'number');
      if (!target) throw new Error('未知事件效果：' + key);
      const value = Number(Reflect.get(target, key)) + delta;
      Reflect.set(target, key, target === s.resources || key === 'breathingRoomUsed' ? Math.max(0, Math.round(value)) : clamp(value));
    }
  }
}
export function prepScore(s: SimulationState, rule: EventOutcomeRule, work?: Effort) {
  return deploymentPreparation(s,rule,work,key => metric(s,key));
}
import {registerDecision} from './policyModifiers';
export function resolveEvents(s:V4State,orders:V4TurnOrders,w:Effort){
  const batch=resolveDeploymentBatch(s,orders,w,k=>metric(s,k));
  const W = Math.max(100, Math.round(s.nationalScale?.medianMonthlyIncome ?? 4600));
  const perResultCash = new Map<string, number>();
  const next=commitDeploymentBatch(s,batch,(draft,effects,tags)=>{
    const { funds: totalRawFunds, ...nonFundEffects } = effects;
    // 清查能拆除现存反扑网络的一部分。多份同月捷报不能各自消灭整支网络。
    const suppression = nonFundEffects.oldRemnantCounterattack ?? 0;
    if (draft.phase === 2 && suppression < 0) {
      nonFundEffects.oldRemnantCounterattack = draft.p2.oldRemnantCounterattack * Math.expm1(suppression / balance.consolidation.resistanceScale);
    }
    applyEffects(draft, nonFundEffects);
    let accountedRaw = 0;
    for (const r of batch.results) {
      const rawF = r.rawFundsDelta ?? 0;
      if (!rawF) continue;
      accountedRaw += rawF;
      const x = s.eventInstances.find(t => t.id === r.instanceId);
      const e = x ? eventById.get(x.eventId) : undefined;
      const c = e?.choices.find(t => t.id === r.choiceId);
      const before = draft.resources.funds;
      applyEffects(draft, { funds: rawF }, true, {
        title: e?.title ?? '急件结案',
        choiceLabel: c?.label ?? (r.grade === 'declined' ? '暂不介入' : '逾期结案'),
        source: 'event',
      });
      perResultCash.set(`${r.instanceId}:${r.choiceId ?? r.grade}`, draft.resources.funds - before);
    }
    const residualRaw = (totalRawFunds ?? 0) - accountedRaw;
    if (Math.abs(residualRaw) > 1e-6) {
      applyEffects(draft, { funds: residualRaw }, true, { title: '急件资金汇总调整', choiceLabel: '批处理结转', source: 'event' });
    }
    for(const t of tags)plant(draft,t);
  });
  next.recentResolvedLogs=batch.results.map(r=>{
    const x=s.eventInstances.find(t=>t.id===r.instanceId)!, e=eventById.get(x.eventId)!;
    const c=e.choices.find(t=>t.id===r.choiceId);
    registerDecision(next,e.id,r.choiceId??undefined,r.grade,r.instanceId,c?.rule.setFlagsOnSuccess,c?.rule.setFlagsOnFail);
    const domain=nightDomain(e);
    if(domain && next.clock.stage==='act3b' && next.climax){
      const d=next.climax.domains[domain];
      const full=r.grade==='full_success', partial=r.grade==='partial_success';
      const delta=full?4:partial?2:r.grade==='backfire'?-7:-4;
      d.legitimacy=clamp(d.legitimacy+Math.max(0,delta));
      d.continuity=clamp(d.continuity+delta);
      d.confidence=clamp(d.confidence+delta);
      d.disruption=100-d.continuity;
      next.climax.momentum=clamp(next.climax.momentum+(full?3:partial?1:r.grade==='backfire'?-5:-3));
    }
    const trade=(c?.rule.successEffects.cooptedPoints??0)>0||(c?.rule.successEffects.breathingRoomUsed??0)>0;
    const good=r.grade==='full_success'||r.grade==='partial_success';
    if (c) {
      recordEventDiplomacy(
        next,
        e.title,
        e.summary,
        c.label,
        c.stanceHint,
        good ? c.rule.successEffects : c.rule.failureEffects,
        classifyEventTrack(e) === 'parliament',
        good,
      );
    }
    const actualCash = perResultCash.get(`${r.instanceId}:${r.choiceId ?? r.grade}`) ?? 0;
    const rawFundsDelta = r.rawFundsDelta ?? 0;
    let grantNote = '';
    if (good && c) {
      const ratio = r.grade === 'full_success' ? 1 : 0.6;
      const grants = (next.finance.recurringGrants ??= []);
      // 本期常规预算已封账，限期款从下一账期第一小时起足额计时。
      const startsAtHour = next.finance.settledThroughHour;
      const grantId = (kind: string) => `${kind}:${x.id}:${c.id}`;
      if (e.id === 'EV_P1_RICH_BEQUEST') {
        if (c.id === 'A') {
          const units = Number((3.5 * ratio).toFixed(2));
          grants.push({ id: grantId('bequest-fund'), label: '遗产专项基金分期拨付', monthlyWageUnits: units, expiresAtHour: startsAtHour + 360 * DAY });
          grantNote = `；并设立专项基金分期拨付（约 +${Math.round(units * W).toLocaleString('zh-CN')} 元/月，持续一年）`;
        } else if (c.id === 'C') {
          const units = Number((2.5 * ratio).toFixed(2));
          grants.push({ id: grantId('bequest-studio'), label: '公域演播室与刊物回款', monthlyWageUnits: units, expiresAtHour: startsAtHour + 360 * DAY });
          grantNote = `；演播室与频道预计带来回款约 +${Math.round(units * W).toLocaleString('zh-CN')} 元/月`;
        } else if (c.id === 'D') {
          const units = Number((4.5 * ratio).toFixed(2));
          grants.push({ id: grantId('bequest-trust'), label: '独立工人互助信托输血', monthlyWageUnits: units });
          grantNote = `；并建成常驻独立互助信托（次期起持续入账约 +${Math.round(units * W).toLocaleString('zh-CN')} 元/月）`;
        }
      } else if (e.engine === 'fundraising_blowback' && rawFundsDelta >= 45 && r.grade === 'full_success') {
        const units = 2.0;
        grants.push({ id: grantId('fund-stream'), label: `${dispatchText(e.title).slice(0, 10)}后续募款`, monthlyWageUnits: units, expiresAtHour: startsAtHour + 180 * DAY });
        grantNote = `；后续募款渠道预计新增约 +${Math.round(units * W).toLocaleString('zh-CN')} 元/月`;
      }
    }
    const cashSuffix = actualCash > 0
      ? `【现款实入 +${actualCash.toLocaleString('zh-CN')} 元${grantNote}，已记入财务账簿】`
      : actualCash < 0
        ? `【额外支出/扣款 -${Math.abs(actualCash).toLocaleString('zh-CN')} 元，已记入财务账簿】`
        : grantNote
          ? `【${grantNote.replace(/^；/, '')}，次期起记入收支明细】`
          : '';
    if (r.grade === 'declined') {
      return { turn: s.turn, eventId: e.id, title: dispatchText(e.title), choiceId: 'decline', choiceLabel: '暂不介入', outcomeGrade: 'declined' as const, narrative: dispatchText(r.narrative + cashSuffix) };
    }
    return {turn:s.turn,eventId:e.id,title:dispatchText(e.title),choiceId:c?.id??'closed',choiceLabel:dispatchText(c?.label??'来件归档'),
      outcomeGrade:!good?'unprepared_backfire':trade||r.grade==='partial_success'?'partial_tradeoff':'prepared_win',narrative:dispatchText(r.narrative + cashSuffix)};
  });
  return next;
}
