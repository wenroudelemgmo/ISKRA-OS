import balance from '../../data/balance/v4_balance.json';
import type { EditorialStage, EditorialTopicId, EditorialTopicMeta, ExternalFactionId, FactionState, LineEffort, NationalScale,
  OrganizationState, ParliamentaryState, PoliticalCommitment, RelationMode, SimulationState, V4State } from '../../data/schema/data_contract';
import { cap, count, DAY, MONTH, naturalSteps, relax, score } from './simulationClock';
import { syncOrganization, totalMembers } from './organizationGrowth';
const cfg = balance.faction;
export const factionIds: ExternalFactionId[] = ['hard_right_oligarchs','establishment_liberals','centrist_reformists','petty_left_democrats','street_anarchists','church_clan_network'];
const labels: Record<ExternalFactionId,string> = { hard_right_oligarchs:'强硬派',establishment_liberals:'自由派',centrist_reformists:'中派',petty_left_democrats:'小业主左翼',street_anarchists:'街头自治派',church_clan_network:'教区与宗族联合会' };
const INITIAL_ATTITUDE: Record<ExternalFactionId, number> = {
  hard_right_oligarchs: -60,
  establishment_liberals: -26,
  centrist_reformists: -6,
  petty_left_democrats: 12,
  street_anarchists: -18,
  church_clan_network: -32,
};
const INITIAL_OUR_STANCE: Record<ExternalFactionId, number> = {
  hard_right_oligarchs: -55,
  establishment_liberals: -32,
  centrist_reformists: -12,
  petty_left_democrats: 18,
  street_anarchists: -22,
  church_clan_network: -28,
};
export function relationFromStanceScore(scoreVal: number): RelationMode {
  if (scoreVal <= -25) return 'hostile';
  if (scoreVal < 25) return 'independent';
  if (scoreVal < 68) return 'tactical_alliance';
  return 'unprincipled_merger';
}
export function syncFactionRelationDefaults(f: FactionState, rel: RelationMode) {
  if (f.attitudeTowardUs === undefined) f.attitudeTowardUs = INITIAL_ATTITUDE[f.id];
  if (f.ourStanceScore === undefined) {
    f.ourStanceScore = rel === 'hostile' ? -45 : rel === 'tactical_alliance' ? 40 : rel === 'unprincipled_merger' ? 78 : INITIAL_OUR_STANCE[f.id];
  }
}
export function createParliament(s: SimulationState, org: OrganizationState, scale: NationalScale, now = 0): ParliamentaryState {
  const factions = {} as ParliamentaryState['factions'];
  let free = scale.adultPopulation - totalMembers(org) - org.helpers;
  for (const id of factionIds) {
    const strength = score(s.p1.factionStrength[id]);
    const organizedMembers = Math.min(free,Math.floor(scale.adultPopulation * cfg.membersPerAdult * strength / 100));
    free -= organizedMembers;
    const rel = s.p1.factionRelations[id];
    const f: FactionState = { id,strength, organizedMembers, credibility:score(30 + .48 * strength),cohesion:68,
      governingResponsibility:id === 'establishment_liberals' ? 60 : id === 'hard_right_oligarchs' ? 40 : 0,
      promiseDebt:0, grassrootsDiscontent:20, internalLeftShare:id === 'petty_left_democrats' ? 48 : id === 'centrist_reformists' ? 32 : 12,
      splitStage:'stable', stageSinceHour:now, splitCooldownUntilHour:0, commitments:[],
      attitudeTowardUs: INITIAL_ATTITUDE[id],
      ourStanceScore: rel === 'hostile' ? -45 : rel === 'tactical_alliance' ? 40 : rel === 'unprincipled_merger' ? 78 : INITIAL_OUR_STANCE[id],
      recentInteraction: '尚无重大议场直接交锋记录。' };
    factions[id] = f;
  }
  return { parliamentaryArenaHeat:score(s.p1.legalPresence), factions, independentMembers:0, nonaligned:count(free), lastUpdatedHour:count(now), notices:[] };
}
export function registerCommitment(f: FactionState, id: string, now: number, promised: number, dueAtHour = now + cfg.hearingDays * DAY): PoliticalCommitment {
  if (!id || f.commitments.some(c => c.id === id) || count(dueAtHour) <= count(now) || !Number.isFinite(promised) || promised <= 0) throw new Error('议案编号、时限或承诺数额有误');
  const entry: PoliticalCommitment = { id, madeAtHour:now, dueAtHour, promised, delivered:0, status:'open' };
  f.commitments.push(entry); return entry;
}
function notice(a: ParliamentaryState, f: FactionState, now: number, key: string, text: string) {
  const id = [f.id,key,now].join(':');
  if (!a.notices.some(n => n.id === id)) a.notices.push({ id,faction:f.id,atHour:now,text:labels[f.id] + text });
}
function split(s: V4State, f: FactionState, cooperation: number, now: number) {
  const a = s.parliament;
  const leaving = Math.floor(f.organizedMembers * cfg.splitFraction * f.grassrootsDiscontent / 100);
  const exit = Math.floor(leaving * cfg.exitFraction);
  const joining = Math.min(leaving - exit,Math.floor(leaving * cfg.absorptionCeiling * cooperation * f.internalLeftShare / 100));
  f.organizedMembers -= leaving; a.nonaligned += exit; a.independentMembers += leaving - exit - joining;
  s.organization.helpers += joining;
  f.splitStage = 'reorganizing'; f.splitCooldownUntilHour = now + cfg.cooldownDays * DAY;
  f.grassrootsDiscontent *= .58; f.cohesion = score(f.cohesion + 8);
  notice(a,f,now,'split','地方代表另组联席会。部分会员退出，另有人向互助站登记。');
}
export function council(s:V4State){
  const a=s.parliament.factions;
  const approval=(f:FactionState)=>cap((100+Math.max(-100,Math.min(100,f.attitudeTowardUs??0)))/200*(1-f.promiseDebt/150));
  return cap((approval(a.petty_left_democrats)+approval(a.centrist_reformists))/2);
}
export function advanceFactions(s: V4State, w: LineEffort, dt: number) {
  const a = s.parliament, p = s.p1;
  if (a.lastUpdatedHour !== s.clock.elapsedHours) throw new Error('议事记录已结转或缺期');
  // P2 退场旧线 legal_platform，议事复核统一桥接至当前阶段有效主线 political_exposure，避免恒零折半。
  const publicVoice = s.phase === 2 ? w.political_exposure : w.legal_platform;
  const hearing = cap((w.interparty_diplomacy + publicVoice) / 2);
  const stress = cap((p.economicCrisis + (p.inflationRate ?? 0)) / 200);
  const constituents = Object.values(s.popGroups).reduce((n,g) => n + g.popShare * (g.ideology.petty_bourgeois + g.ideology.socialist),0);
  const publicTrust = cap((p.partyUnity + p.partyPurity) / 200) * (1 - p.rhetoricHypocrisy / 100);
  const cooperation = cap(w.peripheral_mutual_aid) * cap(w.interparty_diplomacy) * publicTrust*(.75+.5*council(s));
  const months=dt/MONTH;
  const performance=s.phase===2?s.p2.cityMaintenance/100*(1-stress):stress*publicTrust;
  const free=Math.floor(a.independentMembers*-Math.expm1(-.08*months));
  const recruits=Math.round(free*performance*cap(w.peripheral_mutual_aid));
  a.independentMembers-=free;a.nonaligned+=free-recruits;s.organization.helpers+=recruits;
  if(s.phase===2){
    const now=a.lastUpdatedHour+dt;
    let obstruction=0;
    for(const id of factionIds){
      const f=a.factions[id],partner=id==='petty_left_democrats'||id==='centrist_reformists';
      const delivery=cap(.66*performance+.34*hearing);
      for(const c of f.commitments)if(c.status==='open'){
        c.delivered=Math.min(c.promised,c.delivered+c.promised*delivery*Math.min(dt,Math.max(0,c.dueAtHour-a.lastUpdatedHour))/(c.dueAtHour-c.madeAtHour));
        if(c.dueAtHour<=now)c.status=c.delivered>=.9*c.promised?'kept':'broken';
      }
      f.promiseDebt=relax(f.promiseDebt,100*(1-delivery),dt,3*MONTH);
      f.attitudeTowardUs=Math.max(-100,Math.min(100,relax(f.attitudeTowardUs??INITIAL_ATTITUDE[id],(partner?110:55)*delivery-f.promiseDebt-(partner?12:54),dt,4*MONTH)));
      f.credibility=relax(f.credibility,delivery*100,dt,3*MONTH);
      if(partner){
        if(!f.commitments.some(c=>c.status==='open')&&hearing>.25){
          const pledge=registerCommitment(f,'council-'+now,now,Math.max(1,Math.round(f.organizedMembers*.01)));
          notice(a,f,now,pledge.id,'苏维埃代表提请核对保供支出与居民签收记录。');
        }
      }else{
        const defect=Math.floor(f.organizedMembers*-Math.expm1(-.002*months*delivery));
        f.organizedMembers-=defect;a.independentMembers+=defect;
        obstruction+=cap(-f.attitudeTowardUs/100)*f.promiseDebt/100*cap(f.organizedMembers/(.002*s.nationalScale.adultPopulation));
      }
      f.recentInteraction=partner?'代表团正在复核保供账单。':f.attitudeTowardUs< -45?'旧商路出现串联与拒交货款的报告。':'地方分会正在商议移交。';
    }
    a.parliamentaryArenaHeat=score(100*(1-council(s)));
    p.parliamentaryArenaHeat=a.parliamentaryArenaHeat;
    s.p2.oldRemnantCounterattack=score(s.p2.oldRemnantCounterattack+months*obstruction*(stress+(s.international?.hegemonPressure??0)/100)*(1-(s.cyber?.counterDisinfoResilience??0)/130));
    a.lastUpdatedHour=now;syncOrganization(s);return a;
  }
  for (const step of naturalSteps(a.lastUpdatedHour,dt)) {
    const now = step.end, m = step.length / MONTH;
    const disputes = factionIds.reduce((n,id) => n + a.factions[id].promiseDebt,0) / factionIds.length;
    a.parliamentaryArenaHeat = score(relax(a.parliamentaryArenaHeat,38 * hearing + 28 * stress + .28 * disputes + .25 * p.rivalPartyChaos,step.length,MONTH));
    let trustChange = 0, splits = 0;
    for (const id of factionIds) {
      const f = a.factions[id], office = f.governingResponsibility / 100;
      syncFactionRelationDefaults(f, p.factionRelations[id]);
      const isTarget = s.standingOrders?.diplomacyTargetFaction === id;
      const targetMult = isTarget ? 1.45 : 1;
      const opposition = p.factionRelations[id] === 'hostile', ally = p.factionRelations[id] === 'tactical_alliance';
      const lastPledge = f.commitments.at(-1);
      const represented = office > 0 || id === 'centrist_reformists' || id === 'petty_left_democrats';
      if (represented && (stress > .42 || a.parliamentaryArenaHeat > 48) && (!lastPledge || step.at >= lastPledge.dueAtHour + cfg.hearingDays * DAY)) {
        const pledge = registerCommitment(f,'hearing-' + step.at,step.at,Math.max(1,Math.round(f.organizedMembers * stress * .05)));
        notice(a,f,step.at,pledge.id,'提交生活救济议案，代表要求到期公布签收记录。');
      }
      const resources = cap(1 - (p.fiscalDeficit ?? 0) / 130);
      const delivery = cap(.35 * f.cohesion / 100 + .45 * resources + .3 * office + .15 * (1 - stress));
      for (const c of f.commitments) {
        if (c.status !== 'open') continue;
        const covered = Math.max(0,Math.min(now,c.dueAtHour) - Math.max(step.at,c.madeAtHour));
        c.delivered = Math.min(c.promised,c.delivered + c.promised * covered * delivery * 1.3 / (c.dueAtHour - c.madeAtHour));
        if (now < c.dueAtHour) continue;
        const done = cap(c.delivered / c.promised), gap = 1 - done;
        c.status = done >= .9 ? 'kept' : 'broken';
        f.promiseDebt = score(f.promiseDebt + 50 * gap - 12 * done);
        const change = c.status === 'kept' ? cfg.promiseGain * done : -cfg.promiseLoss * gap * (1 + office);
        f.credibility = score(f.credibility + change); trustChange += change * (ally ? .24 : .12);
        notice(a,f,now,c.id,c.status === 'kept' ? '公布履约回单，基层代表撤回质询。' : '未兑现议案，基层代表要求公开复议。');
      }
      const responsibility = f.promiseDebt * (.5 + .5 * office);
      const dissent = 38 * stress + .68 * responsibility + .25 * (100 - f.credibility) + .15 * a.parliamentaryArenaHeat - .12 * f.cohesion + (isTarget ? 8 * hearing : 0);
      f.grassrootsDiscontent = score(relax(f.grassrootsDiscontent,dissent,step.length,MONTH));
      f.internalLeftShare = score(relax(f.internalLeftShare,.48 * constituents + .42 * f.grassrootsDiscontent + .18 * p.consciousness + (isTarget ? 10 * hearing : 0),step.length,3 * MONTH));
      f.cohesion = score(relax(f.cohesion,48 + .48 * f.credibility - .58 * f.grassrootsDiscontent,step.length,2 * MONTH));
      f.credibility = score(f.credibility + m * (.6 * delivery - responsibility / 28 - ((opposition || isTarget) ? hearing * targetMult * Math.max(12, f.promiseDebt) / 80 : 0)));
      // 对方高层态度也受我方威势与敌方恐慌抱团影响
      const attitudeDrift = ((id === 'hard_right_oligarchs' || id === 'establishment_liberals') ? -p.enemyPanicUnity * 0.04 : 0)
        + (opposition ? -1.8 : ally ? 1.2 : 0) - (isTarget ? 2.4 * hearing : 0);
      f.attitudeTowardUs = Math.max(-100, Math.min(100, (f.attitudeTowardUs ?? INITIAL_ATTITUDE[id]) + m * attitudeDrift));
      const pressure = (.35 * f.grassrootsDiscontent + .3 * f.promiseDebt + .2 * (100 - f.cohesion) + .15 * f.internalLeftShare) / 100;
      if (now >= f.splitCooldownUntilHour && now - f.stageSinceHour >= cfg.stageDays * DAY) {
        const before = f.splitStage;
        if (before === 'reorganizing' || pressure <= cfg.recoveryThreshold) f.splitStage = 'stable';
        else if (pressure >= cfg.pressureThreshold) {
          if (before === 'breakaway') { split(s,f,Math.min(1.3, (ally ? cooperation : cooperation * .5) * targetMult),now); splits++; }
          else f.splitStage = before === 'stable' ? 'dissent' : before === 'dissent' ? 'debate' : 'breakaway';
        }
        if (f.splitStage !== before) {
          f.stageSinceHour = now;
          if (f.splitStage === 'debate') notice(a,f,now,'debate','内部争论转入公开听证，地方代表索要表决记录。');
          if (f.splitStage === 'breakaway') notice(a,f,now,'breakaway','地方分会中止执行总部决议，要求重新授权。');
        }
      }
      const mass = cap(f.organizedMembers / (s.nationalScale.adultPopulation * cfg.membersPerAdult));
      f.strength = score(relax(f.strength,.45 * f.credibility + .25 * f.cohesion + 30 * mass,step.length,2 * MONTH));
      p.factionStrength[id] = f.strength;
    }
    const rift = Math.abs(a.factions.establishment_liberals.credibility - a.factions.hard_right_oligarchs.credibility);
    p.rivalPartyChaos = score(p.rivalPartyChaos + 4 * splits + m * (rift / 35 + disputes / 40 - p.enemyPanicUnity / 60));
    p.enemyPanicUnity = score(p.enemyPanicUnity + m * (.02 * p.effectiveOrgPower - .012 * rift - .015 * disputes+.3*(.5-council(s))));
    p.systemIllusion = score(p.systemIllusion + trustChange - m * hearing * disputes / 38);
    const insight = m * cap(w.political_exposure) * hearing * disputes / 80;
    p.consciousness = score(p.consciousness + insight);
    for (const group of Object.values(s.popGroups)) {
      const transfer = Math.min(group.ideology.petty_bourgeois,insight * publicTrust * .5);
      group.ideology.petty_bourgeois -= transfer; group.ideology.socialist += transfer;
    }
    a.lastUpdatedHour = now;
  }
  p.parliamentaryArenaHeat = a.parliamentaryArenaHeat;
  syncOrganization(s); return a;
}

import editorial from '../../data/narrative/editorial_issues.json';
import { classifyEventTrack, eventCatalog } from './eventDeployment';
import { domainScore, uprisingChecks } from './phaseAndEndings';
import type { DomainId, EnemyCounterAction } from '../../data/schema/data_contract';

const topicIds = Object.keys(editorial.topics) as EditorialTopicId[];
// Keep dispatch metadata small. Never spread a full JSON row into the issue or client view.
export const TOPIC_PROFILE = Object.fromEntries(topicIds.map(id => {
  const { stage, kind } = editorial.topics[id];
  return [id, { stage, kind }];
})) as Record<EditorialTopicId, EditorialTopicMeta>;

function turnTie(id: EditorialTopicId, turn: number) {
  let hash = turn | 0;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0) / 4294967296;
}

export function isEditorialTopicEligible(s: V4State, topicId: EditorialTopicId): boolean {
  if (!Object.hasOwn(editorial.topics,topicId)) return false;
  const row = editorial.topics[topicId], act = s.clock.stage;
  const masthead = act === 'act4' ? 'p2' : act === 'act3b' ? 'uprising' : 'p1';
  if (row.stage !== masthead || !row.windowActs.includes(act)) return false;
  if (act !== 'act4') return true;
  const months = s.p2.consolidationTurnsSurvived;
  if (topicId === 'p2_two_year_consolidation_ledger') return months >= 16;
  if (!('eraPhase' in row)) return true;
  return row.eraPhase === 'late' ? months >= 14 : row.eraPhase === 'mid' ? months >= 6 : months >= 0 && months <= 24;
}

export function rankEditorialTopics(s: V4State) {
  const act = s.clock.stage;
  const stage: EditorialStage = act === 'act4' ? 'p2' : act === 'act3b' ? 'uprising' : 'p1';
  const { p1:p, p2:q, parliament:a, cyber:c, climax, international:world } = s;
  const net = s.strategicNetwork.serviceLevels, now = s.clock.elapsedHours;
  const months = q.consolidationTurnsSurvived;
  const era = months < 8 ? 'early' : months < 16 ? 'mid' : 'late';
  const eraLabel = { act1:'第一幕 · 建网启蒙', act2:'第二幕 · 议会与反封杀', act3a:'第三幕A · 决断前夜',
    act3b:'起义之夜 · 起义号外', act4:{ early:'第四幕 · 初期保供', mid:'第四幕 · 中期监督', late:'第四幕 · 长期巩固' }[era] }[act];
  const strikes = s.enemyOps.recentActions.filter(x => now - x.atHour <= 2 * MONTH && x.atHour <= now);
  const struck = (...kinds: EnemyCounterAction['kind'][]) => strikes.some(x => kinds.includes(x.kind)) ? 135 : 0;
  const tracks = new Set(s.eventInstances.flatMap(inst => {
    const event = eventCatalog.get(inst.eventId);
    return event && inst.openedAtHour <= now && inst.expiresAtHour > now ? [classifyEventTrack(event)] : [];
  }));
  const heat = Math.max(a.parliamentaryArenaHeat, p.parliamentaryArenaHeat ?? 0);
  const hearing = tracks.has('parliament') || heat >= 55;
  const debate = hearing ? 92 : heat * .4;
  const crackdown = tracks.has('crackdown') ? 45 : 0;
  const policy = tracks.has('policy') ? 25 : 0;
  const hot = (s.regions ?? []).reduce<NonNullable<V4State['regions']>[number] | undefined>(
    (best, r) => !best || r.unrest > best.unrest ? r : best, undefined);
  const unrest = hot?.unrest ?? p.spontaneity;
  const pressure = world?.hegemonPressure ?? p.internationalTurmoil;
  const shortage = 100 * (1 - net.medical_food), inflation = p.inflationRate ?? 0;
  const flight = p.capitalFlight ?? 0, deficit = p.fiscalDeficit ?? 0;
  const weak = climax && (Object.keys(climax.domains) as DomainId[]).reduce((a,b) =>
    domainScore(climax.domains[a]) <= domainScore(climax.domains[b]) ? a : b);
  const need = (id:DomainId) => (weak === id ? 95 : 0) + (climax ? (100 - domainScore(climax.domains[id])) * .5 : 0);
  const ready = act === 'act3a' ? Object.values(uprisingChecks(s)).filter(Boolean).length : 0;
  const rank: Record<EditorialTopicId,number> = {
    offshore_debt_parasites:Math.max(p.debtStress,flight,deficit), gig_algorithm_exploitation:100 * (1 - net.gig_delivery) + .3 * unrest,
    bank_bailout_hospital_cuts:p.regimeTactic === 'pseudo_reform' ? 115 : Math.max(deficit,shortage),
    clergy_capital_ledgers:p.regimeTactic === 'divide_hate' ? 116 : s.params.ethnicRegionalCleavage,
    military_graft_vs_soldiers:p.internationalTurmoil + .25 * p.soldierAlienation,
    centrist_voting_betrayal:debate + .6 * a.factions.centrist_reformists.promiseDebt + .4 * p.systemIllusion,
    kulak_usury_grain_hoarding:Math.max(inflation,shortage), ai_layoffs_ceo_options:200 * (1 - p.employmentRate),
    rental_abs_mortgage_trap:100 * (1 - net.housing_rent) + .4 * inflation,
    astroturf_shadowban_leaks:Math.max(c?.botNoise ?? 0,c?.censorshipWall ?? 0) + .3 * struck('account_ban'),
    labor_dispatch_shell_maze:100 - p.peripheralCoverage, ml_surplus_value_crisis:p.economicCrisis + (tracks.has('crisis') ? 25 : 0),
    ml_state_machine_illusion:debate + .7 * p.systemIllusion, ml_trade_union_ceiling:Math.max(0,p.spontaneity - p.consciousness) * 1.5,
    ml_imperialism_parasitism:pressure, act1_craft_to_scaffold:110 - .6 * p.undergroundResilience - .4 * p.effectiveOrgPower,
    act1_worker_correspondence_net:75 - .5 * p.intelAccuracy + .5 * unrest,
    act1_company_union_anatomy:p.systemIllusion + .3 * p.legalBaggage + policy,
    act1_surveillance_dragnet_guide:Math.max(p.policeStingMeter,c?.surveillanceHeat ?? 0) + crackdown + .4 * p.leakBetrayalRisk,
    act1_predatory_microcredit_trap:.7 * p.debtStress + .5 * inflation + 50 * (1 - p.employmentRate),
    act2_anti_strike_bill_expose:debate + .5 * unrest + .3 * p.spontaneity + .5 * crackdown,
    act2_austerity_budget_rollcall:debate + .6 * deficit + .3 * inflation,
    act2_press_ban_relaunch:struck('press_seizure','account_ban') + .6 * (c?.censorshipWall ?? 0) + crackdown,
    act2_frozen_relief_fund_trail:struck('fund_freeze') + 70 * (1 - net.payment_clearing) + .3 * p.debtStress,
    act2_provocateur_sting_warning:struck('provocateur_raid') + Math.max(s.enemyOps.provocateurDepth,p.policeStingMeter) + crackdown,
    act2_zubatov_aristocracy_bribe:struck('zubatov_split') + .5 * (100 - p.partyUnity) + .5 * p.systemIllusion,
    act2_public_utility_rate_heist:100 * (1 - net.power_cloud) + .5 * inflation,
    act2_regional_strike_relay:.7 * unrest + .4 * p.effectiveOrgPower + (tracks.has('crisis') ? 20 : 0),
    act2_petty_shopkeeper_tax_squeeze:.5 * deficit + .5 * p.economicCrisis + .2 * inflation,
    act2_imperial_tariff_chauvinism:.6 * pressure + .5 * (world?.greatPowerRivalry ?? 0),
    act3a_martial_law_leak:1.55 * p.coupClock + crackdown,
    act3a_soldiers_family_letters:1.35 * Math.max(p.soldierAlienation,p.officerLoyalty),
    act3a_dual_power_factory_committees:1.4 * p.effectiveOrgPower,
    act3a_capital_flight_airport_watch:1.5 * flight,
    act3a_compromise_cabinet_trap:Math.max(1.4 * p.systemIllusion, Math.min(145,(s.cooptedPoints ?? 0) * 32)) + policy,
    act3a_hub_picket_discipline:1.5 * p.undisciplinedRiotRisk + .2 * unrest,
    act3a_debt_moratorium_manifesto:1.4 * p.debtStress,
    act3a_crisis_ripeness_call:ready >= 6 ? 100 + 25 * (ready - 5) : ready * 10,
    uprising_all_power_call:100 - (climax?.momentum ?? 0) + ((climax?.round ?? 0) === 0 ? 25 : 0),
    uprising_anti_rumor_front:.6 * (c?.botNoise ?? 0) + .5 * (100 - (climax?.domains.communication.confidence ?? 0)),
    uprising_grid_port_handover:need('energy_transport') + 50 * (1 - Math.min(net.power_cloud,net.port_coldchain)),
    uprising_clearing_bank_seal:need('payment_administration') + 50 * (1 - net.payment_clearing),
    uprising_garrison_fraternization:.6 * p.officerLoyalty + .4 * p.soldierAlienation,
    uprising_municipal_bread_medical:need('public_institutions') + .5 * shortage,
    uprising_communications_tower_guard:need('communication') + .4 * (c?.censorshipWall ?? 0),
    uprising_final_transfer_decree:((climax?.round ?? 0) >= 3 ? 155 : 0) + .4 * (climax?.momentum ?? 0),
    commune_anti_privilege:Math.max(q.cadreCorruption,q.postWinRelaxation) + policy,
    p2_model_grid_shift:70 * (1 - net.power_cloud) + .4 * (100 - q.newLaborDiscipline),
    p2_commune_theory_school:.5 * (100 - q.newLaborDiscipline) + .6 * q.postWinRelaxation,
    p2_open_audit_blacklist:.7 * q.specialistSabotageRisk + .5 * q.cadreCorruption,
    p2_urban_rural_exchange:.7 * shortage + .4 * (100 - q.cityMaintenance),
    p2_intl_solidarity_breakout:.7 * pressure + .3 * (world?.foreignLaborWave ?? 0),
    p2_sabotage_scada_foiled:q.specialistSabotageRisk + .4 * q.oldRemnantCounterattack + crackdown,
    p2_saturday_subbotnik_dispatch:100 - q.newLaborDiscipline + .3 * q.postWinRelaxation,
    p2_speculator_hoard_tribunal:q.oldRemnantCounterattack + .5 * shortage,
    p2_expert_cooperation_compact:100 - q.specialistUsability + .4 * q.specialistSabotageRisk,
    p2_housing_empty_tower_reclaim:100 * (1 - net.housing_rent) + .2 * unrest,
    p2_red_tape_recall_hearing:1.3 * q.cadreCorruption + policy,
    p2_breathing_room_trade_debate:.7 * pressure + .4 * (world?.greatPowerRivalry ?? 0),
    p2_rural_coop_credit_station:.5 * shortage + .3 * q.oldRemnantCounterattack + 2 * months,
    p2_youth_tech_night_school:.5 * (100 - q.specialistUsability) + .4 * q.postWinRelaxation + 2 * months,
    p2_two_year_consolidation_ledger:Math.max(0,months - 14) * 11 + .3 * q.newLaborDiscipline,
  };
  const history = s.editorialHistory ?? [];
  const counts = new Map<EditorialTopicId,number>(), age = new Map<EditorialTopicId,number>();
  history.forEach(({topicId}, i) => {
    counts.set(topicId, (counts.get(topicId) ?? 0) + 1);
    age.set(topicId, history.length - i);
  });
  const ranked = topicIds.flatMap(id => {
    const row = editorial.topics[id];
    if (!isEditorialTopicEligible(s,id)) return [];
    const phase = act === 'act4' && 'eraPhase' in row ? (row.eraPhase === era ? 45 : -25) : 0;
    const since = age.get(id) ?? Infinity;
    const penalty = (since <= 2 ? 220 : since <= 5 ? 140 : 0) + 55 * (counts.get(id) ?? 0);
    return [{ id, weight:rank[id] + phase - penalty + turnTie(id,s.turn) }];
  }).sort((a,b) => b.weight - a.weight).map(item => item.id);
  const pressMasthead = { p1:'《火种快报》', uprising:'《火种号外》', p2:'《新火种报》' }[stage];
  const priorities: [number,string][] = [
    [q.specialistSabotageRisk,'专家值守与复核'], [100-q.newLaborDiscipline,'生产轮班与劳动纪律'],
    [q.oldRemnantCounterattack,'旧势力反扑'], [q.cadreCorruption,'干部账目与罢免听证'],
    [q.postWinRelaxation,'基层值守松懈'], [shortage,'粮药保供'], [100*(1-net.housing_rent),'住房安置'], [pressure,'外部封锁'],
  ];
  const situation = act === 'act3b' && weak ? { communication:'联络网待复核', energy_transport:'电网与港口夺权吃紧',
    payment_administration:'清算与行政夺权吃紧', public_institutions:'基层授权与保供待复核' }[weak]
    : act === 'act4' ? '巩固重点 · ' + priorities.reduce((a,b)=>a[0]>=b[0]?a:b)[1]
    : strikes.at(-1)?.title || (hearing ? '议会质询与表决' : hot ? hot.name + ' · 基层来信' : '各地通讯汇编');
  return { ranked, counts, age, eraLabel, situation, pressMasthead, recommendedEditorialTopics:ranked.slice(0,4) };
}

export function pressAgenda(s: V4State) {
  const { pressMasthead, recommendedEditorialTopics } = rankEditorialTopics(s);
  return { pressMasthead, recommendedEditorialTopics };
}

// 决断前夜的编辑周期缩至三日，报头仍沿用接管前的快报。
export function pressInterval(s: V4State, stage: EditorialStage) {
  return Math.min(balance.press[stage], balance.clock[s.clock.stage]);
}

// 回执和核实材料由编辑部提交。征稿、分工和复核均受实际付费工时约束。
export function recordPressDispatch(s: V4State, id: string, topicId: EditorialTopicId, verifiedReports: number, localReceipts: number, w: LineEffort, reachFactor=1) {
  const profile = TOPIC_PROFILE[topicId], history = s.pressDispatches ?? [], now = s.clock.elapsedHours;
  const stage: EditorialStage = s.phase === 2 ? 'p2' : s.clock.stage === 'act3b' ? 'uprising' : 'p1';
  if (!isEditorialTopicEligible(s,topicId)) throw new Error('稿件不属于本期报头与阶段');
  if (!id || !profile || profile.stage !== stage || history.some(d => d.id === id)) throw new Error('报头、刊期或稿件不符');
  const previous = [...history].reverse().find(d => TOPIC_PROFILE[d.topicId].stage === stage);
  if (previous && now - previous.publishedAtHour < pressInterval(s,stage)) throw new Error('本期已经签发');
  const verified = cap(count(verifiedReports) / balance.press.reviewTarget);
  const reached = cap(count(localReceipts) / balance.press.receiptTarget);
  const editing = stage === 'p2' ? Math.max(w.specialist_oversight,w.intel_audit_discipline) : w.political_exposure;
  const value = cap(reachFactor) * verified * reached * cap(editing) * (previous?.topicId === topicId ? balance.press.repeatPenalty : 1);
  const p = s.p1, q = s.p2;
  if (profile.kind === 'theory') p.consciousness = score(p.consciousness + value * (1 - p.consciousness / 100) * 2);
  if (profile.kind === 'exposure') p.systemIllusion = score(p.systemIllusion - value * 1.5);
  if (profile.kind === 'supervision') q.cadreCorruption = score(q.cadreCorruption - value * cap(w.intel_audit_discipline) * 2);
  if (profile.kind === 'construction') q.newLaborDiscipline = score(q.newLaborDiscipline + value * cap(w.city_supply_defense + w.rural_outreach));
  if (profile.kind === 'wartime_extra' && s.climax?.outcome === 'ongoing') s.climax.unresolvedCommitments *= 1 - .1 * value;
  // 只有取得地方回执的内容才能转化为组织工作积累。
  p.preparedness.peripheral_mutual_aid = score(p.preparedness.peripheral_mutual_aid + value * cap(w.peripheral_mutual_aid) * 2);
  (s.pressDispatches ??= []).push({ id,topicId,verifiedReports,localReceipts,publishedAtHour:now });
  return { ...profile, publishedAtHour:now, verifiedReports,localReceipts };
}
export function recordEventDiplomacy(
  s: V4State,
  eventTitle: string,
  eventSummary: string,
  choiceLabel: string,
  stanceHint: string,
  effects: Record<string, number>,
  isParliamentTrack: boolean,
  succeeded: boolean,
) {
  const full = `${eventTitle} ${eventSummary} ${choiceLabel} ${stanceHint}`;
  const choiceText = `${choiceLabel} ${stanceHint}`;
  const strippedChoice = choiceText.replace(
    /(?:拒绝|反对|拒签|抵制|揭露|拆穿|痛斥|粉碎|撕碎|绝不|不搞|避免|警惕|防止)[^，。；·、 ]{0,10}?(?:无原则合并|合并|妥协|让步|招安|收编|迎合|软化|暂缓罢工|停止罢工|交还|协议)/g,
    '',
  );
  const targets = new Set<ExternalFactionId>();
  if (/中派|社民|温和派|圆桌|大团结|黄色工会|御用工会|停罢工|消费券/.test(full)) targets.add('centrist_reformists');
  if (/自由派|建制|内阁|议会|法案|听证|选区|预算|债务台账|大V|商业秘密|资本/.test(full)) targets.add('establishment_liberals');
  if (/强硬派|右翼|寡头|戒严|清场|排外|黑帮|反罢工|征召|镇压|特警|铁腕/.test(full)) targets.add('hard_right_oligarchs');
  if (/小资左翼|民主派|小农|小商户|合作社|小党|地方代表|联合质询/.test(full)) targets.add('petty_left_democrats');
  if (/无政府|打砸|纵火|街头自治|个人袭击|流氓/.test(full)) targets.add('street_anarchists');
  if (/教会|圣殿基金|宗族|祈祷|主教|宗教/.test(full)) targets.add('church_clan_network');
  if (isParliamentTrack && targets.size === 0) {
    targets.add('establishment_liberals');
    targets.add('centrist_reformists');
  }
  if (targets.size === 0) return;

  const isMergerOrCoopt = (effects.cooptedPoints ?? 0) > 0 || /无原则合并|答应合并|接受邀请|配合签署|交还临时内阁|软化措辞|迎合|破格答应/.test(strippedChoice);
  const isTacticalLink = !isMergerOrCoopt && (/有限协议|有限结盟|联署|联合|护送|尊重.*信仰|争取.*合作|联合质询|联席/.test(strippedChoice));
  const isSharpStruggle = !isMergerOrCoopt && !isTacticalLink && (
    /揭露|掀桌|晒出|痛斥|抵制|拒绝|划清|砸碎|撕碎|反击|质询|曝光|斗争|纠察|硬刚|公开/.test(choiceText)
    || (effects.rivalPartyChaos ?? 0) > 0 || (effects.bourgeoisChaos ?? 0) > 0
  );

  const a = s.parliament;
  for (const id of targets) {
    const f = a.factions[id];
    syncFactionRelationDefaults(f, s.p1.factionRelations[id]);
    let ourDelta = 0;
    let theirDelta = 0;
    let note = '';
    if (isMergerOrCoopt) {
      ourDelta = id === 'centrist_reformists' || id === 'establishment_liberals' ? 32 : 16;
      theirDelta = id === 'hard_right_oligarchs' ? 8 : 18;
      note = `因「${eventTitle.slice(0, 14)}」中采取让步妥协，对方乘势试探招安。`;
    } else if (isTacticalLink) {
      if (id === 'petty_left_democrats' || id === 'centrist_reformists') {
        ourDelta = 16;
        theirDelta = succeeded ? 14 : 4;
        note = `在「${eventTitle.slice(0, 14)}」中就具体议题有限联动，对方转为审慎接触。`;
      } else if (id === 'hard_right_oligarchs' || id === 'establishment_liberals') {
        ourDelta = -10;
        theirDelta = -12;
        note = `我方联络中间力量施压，引起对方议团高度戒备。`;
      }
    } else if (isSharpStruggle) {
      ourDelta = -18;
      theirDelta = succeeded ? -20 : -10;
      if (succeeded) {
        f.credibility = score(f.credibility - (id === 'centrist_reformists' || id === 'establishment_liberals' ? 5 : 3));
        f.grassrootsDiscontent = score(f.grassrootsDiscontent + 4);
      }
      note = `在「${eventTitle.slice(0, 14)}」中正面揭露交锋，对方高层转趋敌视。`;
    } else {
      ourDelta = -4;
      theirDelta = -4;
      note = `在「${eventTitle.slice(0, 14)}」中保持独立立场，双方维持距离。`;
    }
    const rawNextStance = Math.max(-100, Math.min(100, (f.ourStanceScore ?? INITIAL_OUR_STANCE[id]) + ourDelta));
    // 正当有限联动（isTacticalLink）封顶 60，绝不自动溢出至 >=68 的“无原则合并”招安陷阱；只有显式妥协招安项才能突破 68。
    f.ourStanceScore = isTacticalLink ? Math.min(60, rawNextStance) : rawNextStance;
    f.attitudeTowardUs = Math.max(-100, Math.min(100, (f.attitudeTowardUs ?? INITIAL_ATTITUDE[id]) + theirDelta));
    f.recentInteraction = dispatchText(note);
    s.p1.factionRelations[id] = relationFromStanceScore(f.ourStanceScore);
  }
}
import {dispatchText} from './metadata';
function attitudeBadge(scoreVal: number): { label: string; tone: 'calm' | 'amber' | 'danger' | 'bright' } {
  if (scoreVal <= -45) return { label: '公开围剿', tone: 'danger' };
  if (scoreVal <= -15) return { label: '敌视排挤', tone: 'danger' };
  if (scoreVal < 15) return { label: '戒备观望', tone: 'amber' };
  if (scoreVal < 45) return { label: '试探利用', tone: 'calm' };
  return { label: '有限协作', tone: 'bright' };
}
const OUR_STANCE_LABELS: Record<RelationMode, string> = {
  hostile: '公开斗争',
  independent: '独立周旋',
  tactical_alliance: '有限联动',
  unprincipled_merger: '滑向招安融合',
};
export function factionOverview(s: V4State) {
  const a = s.parliament;
  const stages = { stable:'会内意见尚能协调', dissent:'基层提出异议', debate:'争论转入公开听证', breakaway:'地方分会撤回授权', reorganizing:'代表席位正在重排' };
  const effect = (id:ExternalFactionId)=>s.phase===2?dispatchText(labels[id]+' · '+
    (id==='petty_left_democrats'||id==='centrist_reformists'?'代表团依据履约记录参与建设拨款审议。':'旧机构的地方联系受供货与清算履约影响。')):
    dispatchText(labels[id]+' · '+({
    hostile:'我方持续公开质询揭露，削弱失信者信誉，也促使对方抱团戒备。',
    independent:'我方保持组织独立，对方裂变时可争取离队基层。',
    tactical_alliance:'就具体民生议案有限联动，配合互助站接纳其左翼基层。',
    unprincipled_merger:'连番让步与无原则靠拢正在侵蚀党内纯洁与团结，存在被收编危险。',
  })[s.p1.factionRelations[id]]);
  return {
    relationEffectNote: factionIds.map(effect).join(' '),
    recentNotices: a.notices.slice(-5).map(n => dispatchText(n.text)),
    arenaLabel: a.parliamentaryArenaHeat < 35 ? '例会议程' : a.parliamentaryArenaHeat < 65 ? '质询频密' : '紧急协商',
    factions: factionIds.map(id => {
      const f = a.factions[id];
      const att = attitudeBadge(f.attitudeTowardUs ?? INITIAL_ATTITUDE[id]);
      return {
        id,
        relationEffectNote: effect(id),
        ourStanceLabel: OUR_STANCE_LABELS[s.p1.factionRelations[id]],
        theirAttitudeLabel: att.label,
        theirAttitudeTone: att.tone,
        recentInteraction: dispatchText(f.recentInteraction ?? '双方尚未在重大议案中正面交锋。'),
        credibility: f.credibility < 35 ? '承诺屡受质疑' : f.credibility < 65 ? '基层仍在观望' : '基层认可履约记录',
        split: stages[f.splitStage],
        commitments: f.commitments.map(c => c.status === 'kept' ? '回单已经核实' : c.status === 'broken' ? '到期未兑现' : '等待履约'),
      };
    }),
  };
}
