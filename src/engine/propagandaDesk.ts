import raw from '../../data/narrative/editorial_issues.json';
import type { EditorialDraftView, EditorialTopicId, V4State, V4TurnOrders, PopGroupId, EditorialStage, DomainId } from '../../data/schema/data_contract';
import { shift, workerIds } from './classMatrix';
import { clamp, type Effort } from './politicalEconomy';
import { isEditorialTopicEligible, pressInterval, rankEditorialTopics, recordPressDispatch, TOPIC_PROFILE } from './factionDynamics';
import cfg from '../../data/balance/v4_balance.json';
import { cap, score, DAY, probForHours } from './simulationClock';
import { dispatchText } from './metadata';
import { applyEffects, reportCounter } from './eventResolver';
import { draw } from './prng';

export const EDITORIAL_META = raw.topics as { [K in EditorialTopicId]: Omit<typeof raw.topics[K], 'id'> & {id: K} };
type Edition = Pick<EditorialDraftView,'headline'|'subhead'|'leadBody'|'regimeCounterSpin'>;
function editCopy(row: Edition): Edition {
  return { headline:dispatchText(row.headline), subhead:dispatchText(row.subhead),
    leadBody:dispatchText(row.leadBody), regimeCounterSpin:dispatchText(row.regimeCounterSpin) };
}
// The copy is immutable. Only publication history, ordering and the live desk note change per turn.
const editions = new Map(Object.values(EDITORIAL_META).map(row => [row.id, {
  name:dispatchText(row.name), targetCounter:dispatchText(row.targetCounter), dynamicHint:dispatchText(row.dynamicHint),
  base:editCopy(row), variants:row.variants.map(editCopy),
}] as const));

export function resolveEditorialDraft(s: V4State, id: EditorialTopicId, agenda = rankEditorialTopics(s)): EditorialDraftView {
  const row = editions.get(id)!;
  const times = agenda.counts.get(id) ?? 0;
  const edition = times && row.variants.length ? row.variants[Math.min(times - 1, row.variants.length - 1)] : row.base;
  const position = agenda.ranked.indexOf(id);
  return { id, ...TOPIC_PROFILE[id], eraLabel:agenda.eraLabel, situationTag:dispatchText(agenda.situation),
    name:row.name, targetCounter:row.targetCounter, dynamicHint:row.dynamicHint, ...edition,
    recommended:agenda.recommendedEditorialTopics.includes(id), recentlyPublished:(agenda.age.get(id) ?? Infinity) <= 4,
    inPrimarySlate:position >= 0 && position < (s.clock.stage === 'act3b' ? 5 : 7) };
}

export function buildEditorialDrafts(s: V4State, agenda = rankEditorialTopics(s)): EditorialDraftView[] {
  return agenda.ranked.filter(id => isEditorialTopicEligible(s,id)).map(id => resolveEditorialDraft(s,id,agenda));
}

export function pressSeizure(s: V4State, dt: number, ch: V4State['lastEditorialChannel'] | null = s.lastEditorialChannel) {
  const ops = s.enemyOps, now = s.clock.elapsedHours, end = now + dt;
  if(!ch||ch==='encrypted_mirror'||(ops.sealedPressChannels[ch]??0)>now)return;
  const pressure=Math.max(s.p1.policeStingMeter,s.cyber?.surveillanceHeat??0,s.cyber?.censorshipWall??0);
  const shield=(s.p1.undergroundResilience+(s.cyber?.opsecHygiene??0))/2;
  if(pressure<45||shield>=65||draw(s,'enemy')>=probForHours(.8*cap((pressure-shield/2)/90),dt))return;
  ops.sealedPressChannels[ch]=end+DAY*(30+Math.floor(draw(s,'enemy')*31));
  const funds=Math.ceil((s.resources.funds-s.finance.restrictedCash)*.04);
  applyEffects(s,{funds:-funds,helpers:-Math.ceil(s.organization.helpers*.003)},false,{ title: ch==='factory_pamphlet'?'厂报发行点遭查封罚没':'公开刊物遭查封罚没', choiceLabel: '敌方查封', source: 'seizure' });
  reportCounter(s,end,'press_seizure',ch==='factory_pamphlet'?'厂报发行点遭查封':'公开刊物遭查封','部分帮手失联，罚没现款 '+funds.toLocaleString('zh-CN')+' 元。','改用加密镜像，复核地下联络。');
}
function publicationStatus(s: V4State, w: Effort) {
  const stage: EditorialStage = s.phase === 2 ? 'p2' : s.clock.stage === 'act3b' ? 'uprising' : 'p1';
  const now = s.clock.elapsedHours;
  const previous = [...(s.pressDispatches ?? [])].reverse().find(d => TOPIC_PROFILE[d.topicId].stage === stage);
  const editing = stage === 'p2' ? Math.max(w.specialist_oversight,w.intel_audit_discipline) : w.political_exposure;
  const ready = editing > 0 && (!previous || now - previous.publishedAtHour >= pressInterval(s,stage));
  return { now, previous, editing, ready };
}
export function canPublishEditorial(s: V4State, work: Effort) {
  return publicationStatus(s,work).ready;
}
import {recordPractice} from './policyModifiers';
export function publishTurnEditorial(s: V4State, o: V4TurnOrders, w: Effort) {
  const topic = o.editorialTopic;
  const orders = topic !== undefined && !isEditorialTopicEligible(s,topic) ? { ...o, editorialTopic:undefined } : o;
  return publishEditorial(s,orders,w);
}
export function publishEditorial(s:V4State,o:V4TurnOrders,w:Effort){
  const agenda = rankEditorialTopics(s);
  const topic = o.editorialTopic ?? agenda.recommendedEditorialTopics[0];
  if (!isEditorialTopicEligible(s,topic)) throw new Error('稿件不属于本期报头与阶段');
  const { now, previous, editing, ready } = publicationStatus(s,w);
  if (!ready) return;
  const p=s.p1,q=s.p2, c=s.cyber;
  const channel=o.editorialChannel??'encrypted_mirror';
  if(!['factory_pamphlet','encrypted_mirror','legal_tech_shell'].includes(channel))throw new Error('发行渠道不明');
  const delivery=channel==='factory_pamphlet'?w.hub_factory_cells:channel==='legal_tech_shell'?(s.phase===2?w.political_exposure:w.legal_platform):w.underground_network;
  const reports = editing > 0 ? Math.max(1, Math.floor(cfg.press.reviewTarget*cap(.65*editing+.5*w.intel_audit_discipline))) : 0;
  const receipts=(s.regions??[]).filter(r=>r.workerOrg+40*cap(delivery)+20*cap(w.peripheral_mutual_aid)>=26).length;
  const sealed=(s.enemyOps?.sealedPressChannels[channel]??0)>now;
  const factor=sealed ? .2 : 1;
  const dispatch=recordPressDispatch(s,'issue-'+now,topic,reports,receipts,w,factor);
  const v=factor*cap(editing)*cap(reports/cfg.press.reviewTarget)*cap(receipts/cfg.press.receiptTarget)*(previous?.topicId===topic?cfg.press.repeatPenalty:1);
  const draft=resolveEditorialDraft(s,topic,agenda);
  const reach=v*(draft.recommended?1.35:1);
  if(topic==='p2_youth_tech_night_school')recordPractice(s,topic,Math.min(reach,w.specialist_oversight));
  const prepare=(line:keyof typeof p.preparedness,n:number)=>{p.preparedness[line]=score(p.preparedness[line]+n*reach);};
  const reinforce=(id:DomainId,key:'legitimacy'|'continuity'|'confidence',n:number)=>{
    const d=s.climax?.domains[id];
    if(d)d[key]=score(d[key]+n*reach);
  };
  const support=(id:PopGroupId,n:number)=>{const g=s.popGroups[id];g.support=clamp(g.support+n*reach,-100);};
  const inform=(n:number)=>{p.systemIllusion=score(p.systemIllusion-n*reach);};
  const educate=(n:number)=>{p.consciousness=score(p.consciousness+n*reach*(1-p.consciousness/100));};
  switch(topic){
    case 'offshore_debt_parasites': inform(1+p.debtStress/50);break;
    case 'gig_algorithm_exploitation':support('gig_service_migrant_workers',4);break;
    case 'bank_bailout_hospital_cuts':inform(p.regimeTactic==='pseudo_reform'?5:1.75);break;
    case 'clergy_capital_ledgers':for(const id of workerIds)shift(s.popGroups[id].ideology,'feudal_religious',-reach*(p.regimeTactic==='divide_hate'?3:1));break;
    case 'military_graft_vs_soldiers':p.soldierAlienation=score(p.soldierAlienation+reach*(1+p.internationalTurmoil/25));support('rank_file_soldiers_aux',2);break;
    case 'centrist_voting_betrayal':inform((p.regimeTactic==='pseudo_reform'?4:1)+s.parliament.factions.centrist_reformists.promiseDebt/40);break;
    case 'kulak_usury_grain_hoarding':support('middle_small_farmers',3);support('rural_poor_laborers',4);break;
    case 'ai_layoffs_ceo_options':support('white_collar_intelligentsia',2+5*(1-p.employmentRate));support('hub_industrial_workers',2);break;
    case 'rental_abs_mortgage_trap':support('white_collar_intelligentsia',3);inform(4*(1-s.strategicNetwork.serviceLevels.housing_rent));break;
    case 'astroturf_shadowban_leaks':if(c){c.botNoise=score(c.botNoise-9*reach);c.censorshipWall=score(c.censorshipWall-5*reach);}break;
    case 'labor_dispatch_shell_maze':support('gig_service_migrant_workers',3);support('hub_industrial_workers',3);educate(1);break;
    case 'ml_surplus_value_crisis':educate(1+p.economicCrisis/45);break;
    case 'ml_state_machine_illusion':inform(3);break;
    case 'ml_trade_union_ceiling':educate(1+Math.max(0,p.spontaneity-p.consciousness)/25);break;
    case 'ml_imperialism_parasitism':p.internationalProletariatSupport=score(p.internationalProletariatSupport+2*reach);break;
    case 'act1_craft_to_scaffold':
      p.undergroundResilience=score(p.undergroundResilience+3*reach);prepare('political_exposure',2);break;
    case 'act1_worker_correspondence_net':
      p.intelAccuracy=score(p.intelAccuracy+3*reach);prepare('hub_factory_cells',3);break;
    case 'act1_company_union_anatomy':
      support('hub_industrial_workers',3);inform(2);break;
    case 'act1_surveillance_dragnet_guide':
      if(c)c.opsecHygiene=score(c.opsecHygiene+4*reach);
      prepare('underground_network',3);break;
    case 'act1_predatory_microcredit_trap':
      support('gig_service_migrant_workers',3);educate(1+p.debtStress/50);break;
    case 'act2_anti_strike_bill_expose':
      prepare('economic_agitation',4);inform(2);p.policeStingMeter=score(p.policeStingMeter+reach);break;
    case 'act2_austerity_budget_rollcall': {
      const cabinet=s.parliament.factions.establishment_liberals;
      cabinet.credibility=score(cabinet.credibility-3*reach);inform(2);break;
    }
    case 'act2_press_ban_relaunch':
      prepare('political_exposure',4);p.peripheralCoverage=score(p.peripheralCoverage+2*reach);
      if(c)c.meshResilience=score(c.meshResilience+2*reach);break;
    case 'act2_frozen_relief_fund_trail':
      prepare('peripheral_mutual_aid',4);support('self_employed',2);inform(1);break;
    case 'act2_provocateur_sting_warning':
      s.enemyOps.provocateurDepth=score(s.enemyOps.provocateurDepth-4*reach);prepare('intel_audit_discipline',3);break;
    case 'act2_zubatov_aristocracy_bribe':
      support('labor_aristocracy',2);support('gig_service_migrant_workers',2);p.partyUnity=score(p.partyUnity+2*reach);break;
    case 'act2_public_utility_rate_heist':
      support('hub_industrial_workers',2);support('self_employed',2);inform(1+2*(1-s.strategicNetwork.serviceLevels.power_cloud));break;
    case 'act2_regional_strike_relay': {
      const weak=(s.regions??[]).slice().sort((a,b)=>a.workerOrg-b.workerOrg).slice(0,2);
      const targets = new Set(weak.map(r => r.role));
      for (const n of s.strategicNetwork.nodes) if (targets.has(n.regionId)) {
        n.institutionalTrust = score(n.institutionalTrust + 4 * reach);
      }
      prepare('hub_factory_cells',3);
      p.fatigue=score(p.fatigue+reach);break;
    }
    case 'act2_petty_shopkeeper_tax_squeeze':
      support('small_employers',3);support('self_employed',4);break;
    case 'act2_imperial_tariff_chauvinism':
      for(const id of workerIds)shift(s.popGroups[id].ideology,'nationalist',-2*reach);
      p.internationalProletariatSupport=score(p.internationalProletariatSupport+reach);break;
    case 'act3a_martial_law_leak':
      p.coupClock=score(p.coupClock-2*reach);prepare('underground_network',4);
      p.policeStingMeter=score(p.policeStingMeter+1.5*reach);break;
    case 'act3a_soldiers_family_letters':
      support('rank_file_soldiers_aux',4);p.soldierAlienation=score(p.soldierAlienation+2*reach);break;
    case 'act3a_dual_power_factory_committees':
      prepare('hub_factory_cells',4);support('hub_industrial_workers',3);educate(1);break;
    case 'act3a_capital_flight_airport_watch':
      p.bourgeoisChaos=score(p.bourgeoisChaos+2*reach);inform(2+(p.capitalFlight??0)/50);break;
    case 'act3a_compromise_cabinet_trap':
      inform(4);p.legalBaggage=score(p.legalBaggage-2*reach);prepare('interparty_diplomacy',2);break;
    case 'act3a_hub_picket_discipline':
      prepare('intel_audit_discipline',4);p.undisciplinedRiotRisk=score(p.undisciplinedRiotRisk-4*reach);
      support('self_employed',2);break;
    case 'act3a_debt_moratorium_manifesto':
      support('middle_small_farmers',2);support('self_employed',3);support('white_collar_intelligentsia',2);break;
    case 'act3a_crisis_ripeness_call':
      educate(3);p.spontaneity=score(p.spontaneity+2*reach);p.fatigue=score(p.fatigue+reach);break;
    case 'uprising_grid_port_handover':reinforce('energy_transport','continuity',5);break;
    case 'uprising_clearing_bank_seal':reinforce('payment_administration','continuity',3);reinforce('payment_administration','confidence',3);break;
    case 'uprising_garrison_fraternization':
      reinforce('public_institutions','legitimacy',3);support('rank_file_soldiers_aux',4);break;
    case 'uprising_municipal_bread_medical':reinforce('public_institutions','continuity',4);reinforce('public_institutions','confidence',2);break;
    case 'uprising_communications_tower_guard':reinforce('communication','continuity',4);reinforce('communication','legitimacy',2);break;
    case 'uprising_final_transfer_decree':
      if(s.climax)for(const d of Object.values(s.climax.domains)){
        d.legitimacy=score(d.legitimacy+reach*(s.climax.round>=3?3:1));
        if(s.climax.round<3)d.confidence=score(d.confidence-reach);
      }
      break;
    case 'uprising_all_power_call':if(s.climax)s.climax.momentum=score(s.climax.momentum+3*reach);break;
    case 'uprising_anti_rumor_front':if(s.climax)for(const d of Object.values(s.climax.domains))d.confidence=score(d.confidence+2*reach);break;
    case 'commune_anti_privilege':q.postWinRelaxation=score(q.postWinRelaxation-3*reach);break;
    case 'p2_model_grid_shift':q.newLaborDiscipline=score(q.newLaborDiscipline+2*reach);break;
    case 'p2_commune_theory_school':q.postWinRelaxation=score(q.postWinRelaxation-2*reach);educate(2);break;
    case 'p2_open_audit_blacklist':q.specialistSabotageRisk=score(q.specialistSabotageRisk-3*reach);break;
    case 'p2_urban_rural_exchange':support('middle_small_farmers',4);support('rural_poor_laborers',2);break;
    case 'p2_intl_solidarity_breakout':if(s.international)s.international.foreignLaborWave=score(s.international.foreignLaborWave+3*reach);break;
    case 'p2_sabotage_scada_foiled':
      q.specialistSabotageRisk=score(q.specialistSabotageRisk-4*reach);prepare('specialist_oversight',3);break;
    case 'p2_saturday_subbotnik_dispatch':
      q.newLaborDiscipline=score(q.newLaborDiscipline+3*reach);q.postWinRelaxation=score(q.postWinRelaxation-2*reach);
      p.fatigue=score(p.fatigue+reach);break;
    case 'p2_speculator_hoard_tribunal':
      q.oldRemnantCounterattack=score(q.oldRemnantCounterattack-3*reach);prepare('city_supply_defense',2);break;
    case 'p2_expert_cooperation_compact':
      q.specialistUsability=score(q.specialistUsability+3*reach);support('white_collar_intelligentsia',3);break;
    case 'p2_housing_empty_tower_reclaim':
      for(const node of s.strategicNetwork.nodes)if(node.serviceId==='housing_rent')node.institutionalTrust=score(node.institutionalTrust+4*reach);
      support('gig_service_migrant_workers',3);support('white_collar_intelligentsia',2);break;
    case 'p2_red_tape_recall_hearing':
      q.cadreCorruption=score(q.cadreCorruption-3*reach);p.intelAccuracy=score(p.intelAccuracy+2*reach);break;
    case 'p2_breathing_room_trade_debate':
      if(s.international)s.international.hegemonPressure=score(s.international.hegemonPressure-reach*(1+s.international.greatPowerRivalry/50));
      prepare('interparty_diplomacy',3);break;
    case 'p2_rural_coop_credit_station':
      prepare('rural_outreach',4);support('middle_small_farmers',3);support('rural_poor_laborers',3);break;
    case 'p2_youth_tech_night_school':
      q.specialistUsability=score(q.specialistUsability+2*reach);q.newLaborDiscipline=score(q.newLaborDiscipline+reach);educate(3);break;
    case 'p2_two_year_consolidation_ledger':
      q.cadreCorruption=score(q.cadreCorruption-2*reach);
      p.partyUnity=score(p.partyUnity+3*reach);break;
    default: topic satisfies never;
  }
  p.peripheralCoverage=score(p.peripheralCoverage+v*cap(w.peripheral_mutual_aid)*2);
  if(channel==='legal_tech_shell')p.legalBaggage=score(p.legalBaggage+v);
  for(const n of s.strategicNetwork.nodes)n.institutionalTrust=score(n.institutionalTrust+v*cap(delivery));
  const history=s.editorialHistory??=[];
  const issueNumber=(history.at(-1)?.issueNumber??0)+1;
  const {headline,subhead,leadBody,regimeCounterSpin}=draft;
  const issue={...dispatch,turn:s.turn,issueNumber,topicId:topic,headline,subhead,leadBody,regimeCounterSpin,
    impactNote:sealed?'渠道遭查封，仅少量私下传阅。':receipts&&reports?'地方读报组寄回签收单，已转交各线核对。':'稿件已发，地方签收或交叉核验尚缺。'};
  history.push(issue);s.lastEditorialTopic=topic;s.lastEditorialChannel=channel;
  return issue;
}
