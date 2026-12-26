import { pathToFileURL } from 'node:url';
import { InvariantError } from '../src/engine/invariants';
import { MONTH, YEAR, STAGE_HOURS, stepHours } from '../src/engine/simulationClock';
import { buildActiveEvents } from '../src/engine/translator';
import { eventCatalog, periodDemand } from '../src/engine/eventDeployment';
import { responseCost } from '../src/engine/operatingBudget';
import { computeWorklineEffectiveness,distributeLines } from '../src/engine/stanceSystem';
class SimulationTimeout extends Error {}
import {
  activeProfessionals, availableWorkforce, buildClientView, createDefaultOrders, createInitialState,
  domains, domainScore, listCountries, nationalOrgReadiness, pressAgenda, readyForUprising,
  serializeState, stepTurn, uprisingChecks,
} from '../src/engine';
import { eventById, eventAllowed,classifyEventTrack, eventCooldownHours } from '../src/engine/contradictionEngines';
import { PHASE2_WORKLINE_IDS } from '../src/engine/metadata';
import { lines } from '../src/engine/partySystem';
import type {
  ClimaxOrder, CountryArchetypeId, EndingId, SimulationState, TurnOrders, V4State, WorklineId,
} from '../data/schema/data_contract';

export const strategies = ['合法妥协', '盲动冒险', '经济工联', '躺平拖延', '辩证列宁'] as const;
export type Strategy = typeof strategies[number];
const endings: EndingId[] = [
  'total_victory', 'coopted_pseudo_win', 'adventurist_defeat', 'missed_window_coup',
  'internal_collapse', 'post_takeover_restoration',
];
const compromise: Record<string, string> = {
  POLICE_LONG_LINE: 'B', INFLUENCER_MERGER: 'B', CENTRIST_UNITY_TRAP: 'B', DUAL_POWER_COUNCIL: 'B',
  RICH_BEQUEST: 'B', PATRIOTIC_TRUCE: 'B', ARMY_BARRACKS: 'C', SOVEREIGN_DEFAULT: 'C', XENOPHOBIC_GANG: 'C',
};
const balanced: Record<string, string> = {
  EV_U01_UNFINISHED_TOWERS: 'B', EV_U08_UNION_SELLOUT: 'B',
  FLEX_EMPLOYMENT: 'B', PSEUDO_PARLIAMENT: 'B', PLATFORM_BAN: 'B', FOREIGN_AGENT_SMEAR: 'C',
};

// 只看卡面措辞。拒签、揭露招安条件和安全撤回主力不算接受招安。
function isBadRoute({ label, stanceHint }: { label: string; stanceHint: string }) {
  const text = (label + ' ' + stanceHint)
    .replace(/(?:反对|拒绝|拒签|揭露|拆穿|抵制|粉碎|防止|警惕|阻止|拒不|不搞|绝不|避免|撕碎|反把)[^，。；·、 ]{0,12}?(?:妥协|招安|收编|让步|让渡|盲动|打砸|改良|沙文主义|工贼|分赃|封口|停止罢工|暂缓罢工|撤回|交回)/g, '')
    .replace(/安全撤回|破封口|反言论封口|封口(?=动议|[^，。；·、 ]{0,12}(?:晒|揭露|变成))/g, '');
  return /妥协|招安|收编|并入|让步|让渡|议席|和解|维稳|乞讨|改良|出卖|双簧|送回|沙文主义|和平交权|空头支票|工贼|分赃|人情债|放宽|回流|配合签署|无政府|打砸|冒险乱冲|泄愤|火烧|盲动|软弱|退让换|盲目|举白旗|寒透|背叛|切割战友|葬送|封口|停止罢工|撤回|交回|暂缓罢工|暂缓讨薪|收起劳工旗号|彻底合并|互相怀疑|撒胡椒面|赔偿费|教条|屈膝/.test(text);
}

// 各策略仅产生普通 TurnOrders，不改状态、随机数或结局。
export function strategyOrders(state: SimulationState, strategy: Strategy): TurnOrders {
  const s = state as V4State;
  const o = createDefaultOrders(s);
  for (const id of lines) o.allocations[id] = { cadreAssigned: false, members: 0, helpers: 0, localStaff: 0 };
  o.cadreAssignments = {};
  o.cadreTeamAssignments = {};
  o.emergencyFunding = [];
  o.transitionRequest = 'none';
  o.campaignOrders = [];
  o.reliefRecipients = 0;

  const p = s.p1;
  const avail = availableWorkforce(s);
  let priority: WorklineId[] = [];
  let reserveRatio = 0.2;

  switch (strategy) {
    case '合法妥协':
      priority = ['legal_platform', 'interparty_diplomacy'];
      o.stance = 'legal_public_agitation';
      o.factionRelations.centrist_reformists = 'unprincipled_merger';
      o.factionRelations.establishment_liberals = 'unprincipled_merger';
      break;
    case '盲动冒险':
      o.stance = 'armed_uprising';
      o.transitionRequest = 'begin_climax';
      break;
    case '经济工联':
      priority = ['economic_agitation', 'peripheral_mutual_aid'];
      o.stance = 'sector_strikes';
      break;
    case '躺平拖延':
      o.stance = 'clandestine_buildup';
      reserveRatio = 1;
      break;
    case '辩证列宁': {
      const banned=s.enemyOps.publicAccountBanUntilHour>s.clock.elapsedHours;
      const sealed=(s.enemyOps.sealedPressChannels.factory_pamphlet??0)>s.clock.elapsedHours;
      o.editorialChannel = !sealed&&!banned&&p.policeStingMeter<26&&s.phase===1&&s.turn%3===1?'factory_pamphlet':'encrypted_mirror';
      const weak=[...(s.regions??[])].sort((a,b)=>s.phase===2?a.supplyHealth-b.supplyHealth:a.workerOrg-b.workerOrg);
      o.worklineFocusRegions={hub_factory_cells:weak[0]?.role??null,military_infiltration:p.soldierAlienation<55?'garrison_rail':null,
        rural_outreach:'rural_granary',underground_network:weak[1]?.role??null,peripheral_mutual_aid:null,city_supply_defense:s.phase===2?weak[0]?.role??null:null};
      const agenda = pressAgenda(s);
      o.editorialTopic = agenda.recommendedEditorialTopics[0];
      if (s.clock.stage === 'act3b' && s.climax) {
        priority = ['hub_factory_cells', 'peripheral_mutual_aid', 'intel_audit_discipline', 'underground_network', 'political_exposure'];
        const weakest = [...domains].sort((a, b) => domainScore(s.climax!.domains[a]) - domainScore(s.climax!.domains[b])).slice(0, 2);
        o.climaxOrders = weakest.map((domain): ClimaxOrder => {
          const d = s.climax!.domains[domain];
          const focus = d.continuity <= d.legitimacy && d.continuity <= d.confidence ? 'continuity'
            : d.legitimacy <= d.confidence ? 'handover' : 'confidence';
          return { domain, focus };
        });
        reserveRatio = 0.05;
      } else if (s.phase === 2) {
        priority = [...PHASE2_WORKLINE_IDS];
        reserveRatio = 0.15;
        if (s.p2.cadreCorruption > 28 || p.partyPurity < 75) {
          o.purgeAction = p.peripheralCoverage >= 45 ? 'grassroots_review' : 'frontline_probation';
        }
        const W = s.nationalScale.medianMonthlyIncome;
        if (s.resources.funds < 12 * W && s.clock.elapsedHours >= (s.finance.nextFundingHour.wartime_voucher ?? 0)) {
          const cap = Math.floor(s.resources.members * 0.015 * W);
          const openDebt = s.finance.obligations.reduce((n, x) => n + x.amount, 0);
          const amt = Math.min(20 * W, Math.max(0, cap - openDebt));
          if (amt >= 2 * W) o.emergencyFunding = [{ id: `v:${s.clock.elapsedHours}`, kind: 'wartime_voucher', amount: amt }];
        }
      } else {
        const urgency: Partial<Record<WorklineId, number>> = {
          political_exposure: 118 - p.consciousness * 0.55,
          hub_factory_cells: 112 - s.popGroups.hub_industrial_workers.support * 0.45,
          military_infiltration: 108 - p.soldierAlienation * 0.65,
          peripheral_mutual_aid: 114 - p.peripheralCoverage * 0.55,
          underground_network: 96 + p.leakBetrayalRisk * 0.75 + p.legalBaggage * 0.4 - p.undergroundResilience * 0.3,
          intel_audit_discipline: 112 - p.intelAccuracy * 0.35 + p.policeStingMeter * 0.5 + (75 - p.partyUnity) * 0.5,
          rural_outreach: p.undergroundResilience >= 42 ? 84 : 52,
          interparty_diplomacy: s.parliament.parliamentaryArenaHeat > 45 ? 78 : 48,
        };
        // 干训按审查实效累计学时。骨干不足时先保住审查和扩员工作线。
        if (s.organization.centralActive < 10) {
          urgency.intel_audit_discipline = Math.max(120, urgency.intel_audit_discipline!);
          if (s.parliament.parliamentaryArenaHeat < 45) delete urgency.interparty_diplomacy;
        }
        const W = s.nationalScale.medianMonthlyIncome;
        const freeCash = s.resources.funds - s.finance.restrictedCash;
        if (!banned && freeCash < 36 * W && p.legalBaggage < 26 && s.act < 3) {
          urgency.legal_platform = freeCash < 16 * W || s.lastBudget?.unpaidObligations ? 110 : 94;
        }
        if (p.fatigue > 68 && s.act < 3) {
          for (const id of ['legal_platform','economic_agitation','political_exposure','hub_factory_cells'] as const) delete urgency[id];
          urgency.underground_network = urgency.intel_audit_discipline = 155;
        }
        const exposedInAct3 = s.act === 3 && p.leakBetrayalRisk >= 32;
        if (exposedInAct3 || p.partyUnity < 62 || p.leakBetrayalRisk > 35) {
          urgency.underground_network = 165;
          urgency.intel_audit_discipline = 155;
        }
        priority = (Object.keys(urgency) as WorklineId[]).sort((a, b) => urgency[b]! - urgency[a]!);
        if (readyForUprising(s)) {
          o.transitionRequest = 'begin_climax';
        }
        o.factionRelations.petty_left_democrats = 'tactical_alliance';
        if (p.partyPurity < 74 || s.enemyOps.provocateurDepth>24) o.purgeAction = p.peripheralCoverage >= 45 ? 'grassroots_review' : 'frontline_probation';
        reserveRatio = s.eventInstances.length > 0 ? 0.22 : 0.1;
      }
      break;
    }
  }

  const activeCentral = s.cadreRoster.filter(c => c.status === 'active').length;
  const viewForEvents = strategy === '辩证列宁' ? buildActiveEvents(s) : [];
  const maxCadresOnLines = strategy === '辩证列宁' ? Math.min(activeCentral, Math.max(priority.length, Math.floor(activeCentral * 0.85))) : Math.min(activeCentral, priority.length);
  const freeCentral = Math.max(0, activeCentral - maxCadresOnLines);
  const eventStaff = freeCentral + s.organization.local.active;
  const budgetRatio = strategy === '辩证列宁' ? Math.max(reserveRatio, .34) : reserveRatio;
  const limitM = Math.floor(avail.members * budgetRatio), limitH = Math.floor(avail.helpers * budgetRatio);
  let spareM = limitM, spareH = limitH, spareK = eventStaff;
  const W = s.nationalScale.medianMonthlyIncome;
  const freeCashPool = Math.max(0, s.resources.funds - s.finance.restrictedCash);
  const fixed=s.lastBudget?.monthlyCommitments??12*W;
  const cashFloor = Math.max(8*W,fixed*(s.phase===2?.55:s.act>=3?.45:1.25));
  let spareCash = Math.max(0, Math.floor((freeCashPool - cashFloor) * (s.act===3?.12:.36)));
  const urgencyOf = (id:string) => {
    const track=classifyEventTrack(eventById.get(id)!);
    return track==='crackdown'?3:track==='parliament'?2:1;
  };
  // 按结算时的顺序预留实际需求，避免一人同时占用急件与常设工作线。
  const pending = [...s.eventInstances].sort((a,b)=>urgencyOf(b.eventId)-urgencyOf(a.eventId) ||
    a.expiresAtHour-b.expiresAtHour || (a.id<b.id?-1:1));
  o.eventResponses = {};
  const rankAssessment: Record<string, number> = { 已有基础: 3, 尚欠火候: 2, 准备薄弱: 1, 极易受挫: 0 };
  for (const inst of pending) {
    const id = inst.eventId;
    const name = id.replace(/^EV_P[12]_/, '');
    let pick: string | null = null;
    if (strategy === '合法妥协') {
      const ev = eventById.get(id)!;
      const soft = ev.choices.find(c => /妥协|招安|让步|收编|合并|暂缓|软化|配合|答应|接受/.test(c.label + c.stanceHint));
      pick = compromise[name] ?? soft?.id ?? 'A';
    } else if (strategy === '辩证列宁') {
      const card = viewForEvents.find(ev => ev.instanceId === inst.id || ev.id === id);
      if (card && card.choices.length) {
        const sorted = [...card.choices].sort((a, b) => {
          const score=(c:typeof a)=>{
            const {demand:d,estimatedCost}=card.responseRequirements!.find(r=>r.choiceId===c.id)!;
            const shortage=d.members>spareM||d.helpers>spareH||d.professionalStaff>spareK;
            const cashShort = (estimatedCost??d.fixedCost) > spareCash;
            // 准备度与偏好合计最多 8 分，不能抵消路线代价与缺员/缺钱代价的差额。
            return (rankAssessment[c.prepAssessment]??0)*2-Number(isBadRoute(c))*14-Number(shortage)*5-Number(cashShort)*8-
              (s.turn===1?0:Math.min(3,(estimatedCost??d.fixedCost)/Math.max(W,spareCash)))+
              Number(balanced[name]===c.id)+Number(/独立|核实|公开账|交叉核|揭露|监督|轮值|保障供给/.test(c.label));
          };
          return score(b)-score(a);
        });
        const best = sorted[0];
        const req = card.responseRequirements!.find(r => r.choiceId === best.id)!;
        const d=req.demand, cost=req.estimatedCost??d.fixedCost;
        // 极硬核门槛下的财政与兵力克制：严防为接昂贵急件把全党现金花空拖垮脱产津贴；反扑轨道宁可多花也要挡住收网
        const isCrackdown = urgencyOf(id) === 3;
        const tooExpensive = cost > Math.max(spareCash, isCrackdown ? freeCashPool*.27 : W);
        if (!tooExpensive) {
          pick = best.id;
          spareM = Math.max(0, spareM - d.members);
          spareH = Math.max(0, spareH - d.helpers);
          spareK = Math.max(0, spareK - d.professionalStaff);
          spareCash = Math.max(0, spareCash - cost);
        }
      } else {
        pick = balanced[name] ?? 'A';
      }
    } else if (strategy === '经济工联') {
      if (name === 'FLEX_EMPLOYMENT') pick = 'A';
      else if (name === 'SOVEREIGN_DEFAULT') pick = 'C';
      else pick = 'A';
    }
    if (pick) {
      const event=eventById.get(id)!;
      if(!event.choices.some(c=>c.id===pick))pick=event.choices[0].id;
      o.eventResponses[inst.id] = { choiceIds: [pick], priority: urgencyOf(id) };
      o.eventChoices[id] = pick;
    } else if (strategy === '辩证列宁') {
      o.eventResponses[inst.id] = { choiceIds: [], priority: 0, declined: true };
    }
  }

  const reserveMembers = Math.max(Math.floor(avail.members*reserveRatio),limitM-spareM);
  const reserveHelpers = Math.max(Math.floor(avail.helpers*reserveRatio),limitH-spareH);
  o.reserveMembers=reserveMembers; o.reserveHelpers=reserveHelpers;
  const remM=avail.members-reserveMembers, remH=avail.helpers-reserveHelpers;
  const reservedLocal = Math.max(0,eventStaff-spareK-freeCentral);
  o.allocations=distributeLines(priority,remM,remH,s.organization.local.active-reservedLocal,activeCentral);

  if (strategy === '辩证列宁') {
    // 优先保证每条主力线 1 名最匹配职业革命家；人手充裕时按专长给高优线配第 2 名组成核心小组（不超过 2 人防扎堆暴露）
    const pool = s.cadreRoster
      .filter(c => c.status === 'active')
      .sort((a, b) => b.competence - a.competence || a.exposureHeat - b.exposureHeat);
    const teams: Partial<Record<WorklineId, string[]>> = {};
    const takeBest = (line: WorklineId, preferSpecialty: boolean) => {
      if (!pool.length) return null;
      let idx = 0;
      if (preferSpecialty) {
        const ranked = pool
          .map((c, i) => ({
            i,
            score: (c.specialty === line ? 20 : c.secondarySpecialty === line ? 10 : 0) + c.competence * 0.25 - c.exposureHeat * 0.1,
          }))
          .sort((a, b) => b.score - a.score);
        idx = ranked[0].i;
      }
      return pool.splice(idx, 1)[0];
    };
    for (const line of priority) {
      const c = takeBest(line, pool.length > priority.length);
      if (!c) break;
      teams[line] = [c.id];
      o.cadreAssignments[line] = c.id;
    }
    // 留出 freeCentral 供急件，其余职业革命家按专长补进主力线作为核心小组第二席
    for (const line of priority) {
      if (pool.length <= freeCentral) break;
      if ((teams[line]?.length ?? 0) >= 2) continue;
      const c = takeBest(line, true);
      if (!c) break;
      teams[line] = [...(teams[line] ?? []), c.id];
    }
    o.cadreTeamAssignments = teams;
  }
  return o;
}

const mainCountry: CountryArchetypeId = 'middle_income_semi_periphery';

export function play(strategy: Strategy, seed: number, country: CountryArchetypeId = mainCountry, maxTurns = 280, observe?: (s:V4State)=>void) {
  let s = createInitialState(country, seed);
  const opened = new Map<string,number>();
  while (!s.ending && s.turn <= maxTurns) {
    const prev = s.turn;
    for (const inst of s.eventInstances) {
      const last = opened.get(inst.eventId);
      if (last !== undefined && last !== inst.openedAtHour &&
          inst.openedAtHour-last < eventCooldownHours(eventById.get(inst.eventId)!,stepHours(s.clock))) {
        throw new Error('急件冷却未满 '+inst.id);
      }
      opened.set(inst.eventId,inst.openedAtHour);
    }
    if (s.activeEventIds.some(id => {
      const event = eventById.get(id)!;
      return !eventAllowed(s,event) || event.phase !== s.phase || s.act < event.minAct || s.act > event.maxAct;
    })) {
      throw new Error(`急件越界 ${country} ${seed} 第${prev}周期`);
    }
    s = stepTurn(s, strategyOrders(s, strategy));
    observe?.(s);
    if (strategy === '辩证列宁' && s.organization.local.active <= s.organization.centralActive)
      throw new Error('地方专职倒挂 '+country+' '+seed+' T'+prev);
    if ((!s.ending && s.turn !== prev + 1) ||
        s.resources.cadres !== activeProfessionals(s.organization) ||
        s.regions?.length !== 6 || !s.cyber || Object.keys(s.lifelines ?? {}).length !== 6) {
      throw new Error(`记录失配 ${country} ${strategy} ${seed} 第${prev}周期`);
    }
  }
  if (!s.ending) {
    const checks = uprisingChecks(s);
    const scale = nationalOrgReadiness(s);
    throw new SimulationTimeout(`${country} ${strategy} 种子 ${seed} 在 ${maxTurns} 周期后仍未结束 (stage=${s.clock.stage}, act=${s.act}, M=${s.resources.members}, H=${s.organization.helpers}, K=${s.resources.cadres}, cov=${s.organization.regionalCoverage.toFixed(2)}, checks=${JSON.stringify(checks)}, scale=${JSON.stringify(scale.components)})`);
  }
  serializeState(s);
  buildClientView(s);
  return s;
}

function liquidity(s:V4State) {
  const b=s.lastBudget!;
  const free=s.resources.funds-s.finance.restrictedCash;
  const fixed=b.monthlyCommitments;
  const due=s.finance.obligations.filter(x=>x.dueAtHour<=s.clock.elapsedHours+MONTH).reduce((t,x)=>t+x.amount,0);
  return {free, runway:+(Math.max(0,free-due)/Math.max(1,fixed)).toFixed(2)};
}
function median(values:number[]) {
  const a=values.sort((x,y)=>x-y);
  return a.length?+(0.5*(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])).toFixed(2):null;
}
export function batch(country: CountryArchetypeId, strategy: Strategy, n: number, start: number) {
  const mid:number[]=[], late:number[]=[], midCash:number[]=[], lateCash:number[]=[];
  let peakCash=0;
  let centralArrests=0, annualSamples=0, annualInRange=0;
  const annualMembers:number[]=[], annualHelpers:number[]=[];
  const counts = Object.fromEntries(endings.map(id => [id, 0])) as Record<EndingId, number>;
  const peaks:number[]=[];
  const remnantPeaks: number[] = [];
  let earlyRestorations = 0;
  let counterGames = 0, consolidated = 0, timeouts = 0, invariantFailures = 0;
  let window = 0, climaxCount = 0, takeover = 0, turns = 0, maxMembers = 0, maxCadres = 0, special = 0;
  const errors: string[] = [];
  let agriculture=0,services=0,agrShard=0,srvShard=0;
  for (let seed = start; seed < start + n; seed++) {
    try {
      const seen=new Set<string>();
      const observe=(x:V4State)=>{
        if(x.turn<=10)for(const item of x.eventInstances)seen.add(item.eventId);
      };
      observe(createInitialState(country,seed));
      const s = play(strategy, seed, country,280,x=>{
        observe(x);
        const {free,runway}=liquidity(x);
        peakCash=Math.max(peakCash,x.resources.funds);
        if(x.phase===2){late.push(runway);lateCash.push(free)}
        else if(x.act===2){mid.push(runway);midCash.push(free)}
      });
      centralArrests+=s.cadreRoster.filter(c=>c.status==='arrested').length;
      const topics=[...seen].map(id=>eventTopic(eventById.get(id)!).domain);
      agriculture+=Number(topics.includes('A'));services+=Number(topics.includes('S'));
      agrShard+=Number([...seen].some(id=>id.startsWith('EV_V11_AGR_')));
      srvShard+=Number([...seen].some(id=>id.startsWith('EV_V11_SRV_')));
      const year=s.history.find(h=>h.elapsedHours===YEAR);
      if(year && year.members!==undefined && year.helpers!==undefined){
        annualSamples++;
        annualMembers.push(year.members);
        annualHelpers.push(year.helpers);
        if(year.members>=4500 && year.members<=11500 && year.helpers>=65000 && year.helpers<=160000)annualInRange++;
      }
      counts[s.ending!.endingId]++;
      if (s.history.some(h => h.act === 3)) window++;
      if (s.climax) climaxCount++;
      if (s.phase === 2) {
        takeover++;
        const peak = Math.max(...s.history.filter(h => h.phase === 2).map(h => h.indicators!.oldRemnantCounterattack));
        if (!Number.isFinite(peak)) throw new Error('巩固期缺少反扑记录');
        remnantPeaks.push(peak);
        const fullTerm = (s.p2.consolidationHours ?? 0) >= 24 * MONTH;
        if (fullTerm) consolidated++;
        if (!fullTerm && s.ending!.endingId === 'post_takeover_restoration') earlyRestorations++;
      }
      maxMembers = Math.max(maxMembers, s.resources.members, ...s.history.map(h => h.members ?? 0));
      const peak=Math.max(s.organization.centralActive,...s.history.map(h=>h.centralActive??0));
      peaks.push(peak);maxCadres=Math.max(maxCadres,peak);
      if(s.enemyOps.recentActions.length)counterGames++;
      if(s.ending!.endingId==='total_victory'&&(s.phase !== 2 || (s.p2.consolidationHours??0)<24*MONTH))throw new Error('未满二十四个月即获胜');
      special += Object.keys(s.triggeredEventHistory).filter(id => eventById.get(id)?.countryFilter?.includes(country)).length;
      turns += s.history.length;
    } catch (error) {
      if (error instanceof SimulationTimeout) timeouts++;
      if (error instanceof InvariantError) invariantFailures++;
      errors.push(`${country} / ${strategy} / ${seed}：${String(error)}`);
    }
  }
  if (errors.length) console.error(errors.slice(0, 5).join('\n'));
  return {
    国家: listCountries().find(c => c.id === country)!.codeName,
    策略: strategy,
    agriculture,services,agrShard,srvShard,
    二幕月数:median(mid),重建月数:median(late),二幕自由金:median(midCash),重建自由金:median(lateCash),现金峰值:peakCash,
    局数: n,
    ...counts,
    第三幕: window,
    起义之夜: climaxCount,
    接管: takeover,
    满期前复辟: earlyRestorations,
    反扑告急: remnantPeaks.filter(v => v > 65).length,
    平均反扑峰值: takeover ? Math.round(10 * remnantPeaks.reduce((a,b)=>a+b,0) / takeover) / 10 : null,
    峰值党员: maxMembers,
    中央在押:centralArrests, 年度样本:annualSamples, 年度达标:annualInRange,
    一年党员:annualSamples ? [Math.min(...annualMembers),Math.max(...annualMembers)] : [],
    一年帮手:annualSamples ? [Math.min(...annualHelpers),Math.max(...annualHelpers)] : [],
    中央峰值: maxCadres,
    中央峰值中位:peaks.sort((a,b)=>a-b)[Math.floor(peaks.length/2)]??0,
    中央达十人:peaks.filter(p=>p>=10).length,遭反扑:counterGames,巩固满期:consolidated,
    国别急件: special,
    平均周期: Math.round((turns / (n - errors.length || 1)) * 10) / 10,
    胜率: Math.round((counts.total_victory / n) * 1000) / 1000,
    错误: errors.length,
    超时: timeouts,
    守恒违背: invariantFailures,
  };
}

export function runMonteCarlo(n = 20, start = 1) {
  if(!Number.isSafeInteger(n)||n<=0||!Number.isSafeInteger(start))throw new RangeError('样本范围有误');
  const countries=listCountries();
  const checkpoints = countries.map(c=>{
    const trace=traceCountry(c.id);
    // Thirteen decisions may end before the first calendar year after cadence changes.
    const year=trace.find(x=>x.days*24===YEAR) ??
      traceCountry(c.id,1,Math.ceil(YEAR/STAGE_HOURS.act3a)+2).find(x=>x.days*24===YEAR);
    const act2=trace.find(x=>x.stage==='act2')?.turn;
    if (trace.length!==13 || !year || trace[0].net<=0 || trace.some(x=>x.localActive<2*x.centralActive))
      throw new Error(c.codeName+' 年度财政、名册或逐期记录异常');
    if (c.id===mainCountry && (year.members<4500 || year.members>11500 || year.helpers<65000 ||
        year.helpers>160000 || year.raidCount<2 || year.raidCount>6))
      throw new Error('维拉尼亚年度扩员或反扑频率越界');
    return {国家:c.codeName,首期常规结余:trace[0].net,进入二幕:act2,一年党员:year.members,一年帮手:year.helpers,
      一年反扑:year.raidCount,中央:year.centralActive,地方:year.localActive};
  });
  console.table(checkpoints);
  if(STAGE_HOURS.act2!==720 || checkpoints.filter(x=>x.进入二幕 && x.进入二幕>=4 && x.进入二幕<=6).length<4)
    throw new Error('危机节奏偏离月度步长或筑网期过短、过长');
  const rows=countries.flatMap(c=>strategies.map(strategy=>batch(c.id,strategy,n,start)));
  console.table(rows.map(({国家,策略,局数,total_victory,第三幕,起义之夜,接管,巩固满期,中央峰值,中央峰值中位,中央达十人,遭反扑,错误,超时,守恒违背})=>
    ({国家,策略,局数,胜局:total_victory,第三幕,起义之夜,接管,巩固满期,中央峰值,中央峰值中位,中央达十人,遭反扑,错误,超时,守恒违背})));
  const summary=strategies.map(策略=>{
    const group=rows.filter(r=>r.策略===策略);
    const sum=(key:'局数'|'total_victory'|'接管'|'巩固满期'|'遭反扑'|'错误'|'超时'|'守恒违背'|'中央达十人')=>group.reduce((t,r)=>t+r[key],0);
    return {策略,局数:sum('局数'),胜局:sum('total_victory'),胜率:sum('total_victory')/sum('局数'),接管:sum('接管'),巩固满期:sum('巩固满期'),遭反扑:sum('遭反扑'),中央峰值:Math.max(...group.map(r=>r.中央峰值)),中央达十人:sum('中央达十人'),错误:sum('错误'),超时:sum('超时'),守恒违背:sum('守恒违背')};
  });
  console.log('七国配对种子',start,'至',start+n-1,'总局数',rows.length*n);
  console.table(summary);
  console.table(rows.filter(r=>r.策略==='辩证列宁').map(r=>({
    国家:r.国家, 胜率:r.胜率, 招安:r.coopted_pseudo_win, 冒进:r.adventurist_defeat,
    政变:r.missed_window_coup, 内部崩溃:r.internal_collapse, 接管:r.接管, 接管后复辟:r.post_takeover_restoration,
    满期前复辟:r.满期前复辟, 反扑告急:r.反扑告急, 平均反扑峰值:r.平均反扑峰值,
    未进第三幕:r.局数-r.错误-r.第三幕, 第三幕未起义:r.第三幕-r.起义之夜, 起义失败:r.起义之夜-r.接管,
    中央不足十人:r.局数-r.错误-r.中央达十人,
  })));
  const main=rows.find(r=>r.国家===countries.find(c=>c.id===mainCountry)!.codeName&&r.策略==='辩证列宁')!;
  const route=summary.find(r=>r.策略==='辩证列宁')!;
  const correct=rows.filter(r=>r.策略==='辩证列宁');
  console.table(correct.map(r=>({国家:r.国家,主线局数:r.局数,前十期农业遇到局数:r.agriculture,服务:r.services,农业新片:r.agrShard,服务新片:r.srvShard})));
  console.table(rows.map(({国家,策略,二幕月数,重建月数,二幕自由金,重建自由金,现金峰值})=>({国家,策略,二幕月数,重建月数,二幕自由金,重建自由金,现金峰值})));
  console.log('维拉尼亚第360天',main.年度样本,'局，党员范围',main.一年党员,'帮手范围',main.一年帮手,'两项达标',main.年度达标,
    '七国主线终局中央在押合计',correct.reduce((sum,r)=>sum+r.中央在押,0));
  if(n>=20 && (main.年度样本!==n || main.年度达标/n<.9 || !correct.some(r=>r.中央在押>0)))
    throw new Error('年度扩员分布或骨干搜捕异常');
  if(countries.length!==7||rows.length!==35||rows.some(r=>r.错误))throw new Error('七国推演完整性检查失败');
  if(summary.some(r=>r!==route && r.胜局!==0)||route.中央峰值<=6||!route.遭反扑||!route.巩固满期||
    correct.some(r=>!r.total_victory)||!correct.some(r=>r.满期前复辟>0)||main.total_victory/n<.4||main.total_victory/n>.8)
    throw new Error('路线分布未达标，请核查各国接管、巩固、反扑与干部峰值');
  return rows;
}

export function traceCountry(country = mainCountry, seed = 1, periods = 13) {
  let s = createInitialState(country, seed);
  const rows = [];
  const counters = new Set<string>();
  for (let i = 0; i < periods; i++) {
    const orders = strategyOrders(s, '辩证列宁');
    const view = buildClientView(s, orders), org = s.organization;
    const opening = buildClientView(s,createDefaultOrders(s)).budgetPreview!;
    for (const a of s.enemyOps.recentActions) counters.add(a.id);
    rows.push({
      turn:s.turn, days:s.clock.elapsedHours/24, act:s.act, stage:s.clock.stage,
      prices:+s.p1.inflationRate!.toFixed(1),...(s.lastBudget?liquidity(s):{}),
      operating:s.lastBudget?.operatingNet,events:s.lastBudget?.expenses.emergencyResponses,
      checks:uprisingChecks(s),
      members:s.resources.members, helpers:org.helpers, centralActive:org.centralActive,
      localActive:org.local.active, branchLeaders:org.branchLeaders,
      maxHeat:+Math.max(0,...s.cadreRoster.map(c=>c.exposureHeat)).toFixed(1),
      arrested:s.cadreRoster.filter(c=>c.status==='arrested').length, localOffline:org.local.unavailable,
      raidCount:counters.size, sting:+s.p1.policeStingMeter.toFixed(1),
      crisis:+s.p1.economicCrisis.toFixed(1), spontaneous:+s.p1.spontaneity.toFixed(1),
      funds:s.resources.funds, net:Object.values(opening.income).reduce((a,b)=>a+b,0)-opening.income.emergency-opening.payableTotal,
      stances:Object.values(view.stancePreviews!).filter(x=>x.active).map(x=>x.id+'@'+x.intensity).join(','),
    });
    if (s.ending || i+1 === periods) break;
    s = stepTurn(s,orders);
  }
  return rows;
}
import { eventTopic } from '../src/engine/eventTopics';
const styles=['十线90','六线85','轻档85','最贵90','合法95','辩证列宁'] as const;
export function playerOrders(s:V4State,style:typeof styles[number]){
  if(style==='辩证列宁')return strategyOrders(s,style);
  const o=createDefaultOrders(s), avail=availableWorkforce(s);
  o.editorialTopic=pressAgenda(s).recommendedEditorialTopics[0];
  o.editorialChannel='encrypted_mirror';
  if(s.p1.partyUnity<72||s.p1.partyPurity<75)o.purgeAction=s.p1.peripheralCoverage>=45?'grassroots_review':'frontline_probation';
  const focus:WorklineId[]=['political_exposure','underground_network','hub_factory_cells','peripheral_mutual_aid','economic_agitation','intel_audit_discipline'];
  const selected=s.phase===2?[...PHASE2_WORKLINE_IDS]:style.endsWith('85')?focus:lines.filter(k=>!['specialist_oversight','city_supply_defense'].includes(k));
  const usage=style.endsWith('85')?.85:style==='合法95'?.95:.9;
  const weight=(k:WorklineId)=>k==='legal_platform'&&style==='合法95'?4:1;
  const publicLines=selected.filter(k=>!['underground_network','military_infiltration','interparty_diplomacy','intel_audit_discipline','specialist_oversight'].includes(k));
  const divide=(ids:WorklineId[],n:number,k:WorklineId)=>{
    const units=ids.flatMap(id=>Array<WorklineId>(weight(id)).fill(id));
    return units.reduce((a,id,i)=>a+(id===k?Math.floor(n/units.length)+Number(i<n%units.length):0),0);
  };
  o.reserveMembers=o.reserveHelpers=0;
  o.cadreAssignments={};o.cadreTeamAssignments={};
  for(const k of lines)o.allocations[k]={members:divide(selected,Math.floor(usage*avail.members),k),
    helpers:divide(publicLines,Math.floor(usage*avail.helpers),k),localStaff:divide(selected,s.organization.local.active,k),
    cadreAssigned:selected.includes(k)};
  o.eventResponses={};o.eventChoices={};
  let heavy=false,handled=0;
  const short=stepHours(s.clock)<=72;
  const threshold=(short?1.6:12)*s.nationalScale.medianMonthlyIncome;
  for(const card of buildActiveEvents(s)){
    const opts=card.responseRequirements!.map(r=>({id:r.choiceId,cost:r.estimatedCost??r.demand.fixedCost})).sort((a,b)=>a.cost-b.cost);
    const expensive=style==='最贵90', light=style==='轻档85';
    const score=(r:typeof opts[number])=>{
      const c=card.choices.find(c=>c.id===r.id)!;
      return Number(isBadRoute(c))*10+['已有基础','尚欠火候','准备薄弱','极易受挫'].indexOf(c.prepAssessment)*2+
        Number((heavy||short)&&r.cost>threshold)*20;
    };
    const pick=expensive?opts.at(-1)!:light?opts[0]:[...opts].sort((a,b)=>score(a)-score(b)||b.cost-a.cost)[0];
    if(!expensive&&!light&&(handled>=(short?2:4)||((heavy||short)&&pick.cost>threshold)))continue;
    if(pick.cost>threshold)heavy=true;
    handled++;
    o.eventResponses[card.instanceId!]={choiceIds:[pick.id],priority:1};
  }
  return o;
}
export function stress(seed=1,detail=false){
  for(const c of listCountries()){
    const results=styles.map(style=>{
      let s=createInitialState(c.id,seed),loss=0,first=0,peak=0,covered=0,time=0;
      const run:number[]=[],seen=new Set<string>(),freq={A:0,I:0,S:0,M:0,G:0,AGR:0,SRV:0};
      for(let t=1;t<=24&&!s.ending;t++){
        if(t<=10)for(const x of s.eventInstances)if(!seen.has(x.id)){
          seen.add(x.id);freq[eventTopic(eventById.get(x.eventId)!).domain]++;
          if(x.eventId.includes('_AGR_'))freq.AGR++;
          if(x.eventId.includes('_SRV_'))freq.SRV++;
        }
        s=stepTurn(s,playerOrders(s,style));
        const b=s.lastBudget!,{free,runway}=liquidity(s);
        run.push(runway);peak=Math.max(peak,free);
        if(b.lostServices||b.unpaidObligations){first ||=t;loss++}
        time+=b.endsAtHour-b.startsAtHour;
        if(runway>=2&&runway<=6)covered+=b.endsAtHour-b.startsAtHour;
        if(detail&&style==='十线90')console.log(t,free,runway,b.income,b.expenses,b.meta?.obligatoryReliefHeads);
      }
      return {style,T:run.length,T8:run[7],mid:median(run.slice(7)),min:Math.min(...run),end:run.at(-1),first,loss,peak,pct:Math.round(100*covered/time),freq,run,
        ending:s.ending?.endingId,months:time/MONTH};
    });
    console.log(JSON.stringify({country:c.codeName,seed,results}));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if(process.argv.includes('--stress')) stress(Number(process.argv[3]??1));
  else if(process.argv.includes('--cases')) {
    const s=createInitialState(mainCountry,1);
    const c=s.cadreRoster[0];
    c.specialty='political_exposure'; c.competence=95;
    for(const local of [1,2,3,4]){
      const plan={hours:720,reservations:[{id:'political_exposure',hours:720,professionalStaff:1+local,centralIds:[c.id],members:17,newcomers:0,helpers:133}]} as NonNullable<V4State['workforcePlan']>;
      console.log(local,computeWorklineEffectiveness(s,plan,{political_exposure:1,infrastructure:1}).political_exposure);
    }
    s.act=2;s.resources.members=3600;s.organization.helpers=36000;
    const seen=new Set<string>();
    for(const e of eventCatalog.values())for(const c of e.choices){
      if(e.minAct!==1||!c.demandTier||seen.has(c.demandTier))continue;
      seen.add(c.demandTier);
      const d=periodDemand(s,c.demand!,720);
      console.log(c.demandTier,e.id,c.id,d.members,d.helpers,d.professionalStaff,responseCost(d,1));
    }
  } else if (process.argv.includes('--trace')) {
    for (const c of listCountries()) console.log(JSON.stringify({country:c.codeName, rows:traceCountry(c.id,1,24)}));
  } else if(process.argv.includes('--sample')) {
    for(const c of listCountries()) console.log(JSON.stringify(batch(c.id,'辩证列宁',Number(process.argv[3]??20),Number(process.argv[4]??1))));
  } else {
    stress();
    runMonteCarlo();
  }
}
