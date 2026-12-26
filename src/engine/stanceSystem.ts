import balance from '../../data/balance/v4_balance.json';
import type { LineEffort, StanceId, StanceOutcome, StancePlan, V4State, V4TurnOrders } from '../../data/schema/data_contract';
import {cap, unique, count, hours, ensure, sum} from './simulationClock';
export function assertWorkforceReservations(s:V4State){
  const p=s.workforcePlan;if(!p)return;
  unique(p.reservations.map(r=>r.id));unique(p.reservations.flatMap(r=>r.centralIds));
  const events = p.reservations.filter(r => r.id.startsWith('event:'));
  const central = sum(events.map(r => r.centralIds.length));
  if (p.eventCentralUsed !== undefined) ensure(central === count(p.eventCentralUsed), '急件中央骨干数不符');
  if (p.eventLocalUsed !== undefined) ensure(central + count(p.eventLocalUsed) === sum(events.map(r=>r.professionalStaff)), '急件地方专职数不符');
  ensure(count(p.startsAtHour)+hours(p.hours)===s.clock.elapsedHours,'排班时间与结转日期不符');
  for(const k of ['members','helpers','professionalStaff'] as const){
    if (p.eventLocked) ensure(sum(events.map(r=>r[k])) === count(p.eventLocked[k]), '急件锁定与实派人数不符');
    ensure(sum([...p.reservations.map(r=>r[k]),p.remaining[k]])===count(p.available[k]),'排班账不平');
  }
  for(const r of p.reservations){
    ensure(hours(r.hours)<=p.hours&&count(r.newcomers)<=r.members&&r.centralIds.length<=r.professionalStaff,'当班人数或时长有误');
    ensure(r.centralIds.every(id=>s.cadreRoster.some(c=>c.id===id)),'排班中有未知姓名');
  }
}
const cfg = balance.work;
import type {WorklineId,WorkforcePlan,StancePreviewItem,StanceIntensity} from '../../data/schema/data_contract';
import {teamQualityMultiplier,teamDynamics} from './cadreRoster';
import {modifiers} from './policyModifiers';
import {dispatchText,PHASE2_WORKLINE_IDS} from './metadata';
import type {StandingOrders} from '../../data/schema/data_contract';
export const worklines=Object.keys(balance.finance.lineWeights) as WorklineId[];
export function byLine<T>(fn:(id:WorklineId)=>T):Record<WorklineId,T>{
  return Object.fromEntries(worklines.map(id=>[id,fn(id)])) as Record<WorklineId,T>;
}
// 两对旧线只归并一次。原始排班凭据不改，同一中央成员不能在两线重复占位。
export function bridgePhase2StandingOrders(standing:StandingOrders):StandingOrders{
  const r=structuredClone(standing);
  r.cadreTeamAssignments??={};
  const ids=(id:WorklineId)=>[...new Set([...(r.cadreTeamAssignments?.[id]??[]),...(r.cadreAssignments[id]?[r.cadreAssignments[id]!]:[])])];
  for(const [from,to] of [['legal_platform','political_exposure'],['military_infiltration','underground_network']] as const){
    const old=r.allocations[from], target=r.allocations[to];
    const used=new Set(PHASE2_WORKLINE_IDS.filter(k=>k!==to).flatMap(ids));
    const team=[...new Set([...ids(to),...ids(from)])].filter(id=>!used.has(id));
    if(old.hours!==undefined && (old.members||old.helpers||old.localStaff||old.cadreAssigned))
      target.hours=Math.min(target.hours??old.hours,old.hours);
    target.members+=old.members;
    target.helpers+=old.helpers;
    target.localStaff=(target.localStaff??0)+(old.localStaff??0);
    target.cadreAssigned=team.length>0;
    r.cadreTeamAssignments[to]=team;
    r.cadreAssignments[to]=team[0]??null;
    r.allocations[from]={members:0,helpers:0,localStaff:0,cadreAssigned:false};
    r.cadreTeamAssignments[from]=[];
    r.cadreAssignments[from]=null;
    if(r.worklineFocusRegions){
      if(from==='military_infiltration'&&r.worklineFocusRegions[from])r.worklineFocusRegions[to]??=r.worklineFocusRegions[from];
      delete r.worklineFocusRegions[from];
    }
  }
  r.diplomacyTargetFaction=null;
  return r;
}

export function phase2GovernanceEffort(w:LineEffort):Record<StanceId,number>{
  const e=(k:WorklineId)=>cap(w[k]);
  return {
    clandestine_buildup:.45*e('city_supply_defense')+.35*e('underground_network')+.20*e('peripheral_mutual_aid'),
    legal_public_agitation:.45*e('hub_factory_cells')+.30*e('specialist_oversight')+.25*e('intel_audit_discipline'),
    sector_strikes:.40*e('economic_agitation')+.35*e('hub_factory_cells')+.25*e('political_exposure'),
    general_political_strike:.45*e('rural_outreach')+.30*e('interparty_diplomacy')+.25*e('peripheral_mutual_aid'),
    strategic_retreat:.55*e('intel_audit_discipline')+.45*e('political_exposure'),
  };
}

export function compressAllocations(input:LineEffort,capacity:number):LineEffort{
  const total=sum(worklines.map(k=>input[k]));
  if(total<=count(capacity))return {...input};
  const raw=byLine(k=>input[k]/total*capacity),result=byLine(k=>Math.floor(raw[k]));
  const spare=capacity-sum(Object.values(result));
  const order=[...worklines].sort((a,b)=>(raw[b]-result[b])-(raw[a]-result[a])||(a<b?-1:1));
  for(const k of order.slice(0,spare))result[k]++;
  return result;
}
export function distributeLines(ids:WorklineId[],members:number,helpers:number,local:number,central:number){
  const result=byLine(()=>({members:0,helpers:0,localStaff:0,cadreAssigned:false}));
  for(const [key,n] of [['members',members],['helpers',helpers],['localStaff',local]] as const){
    const weights=ids.map(id=>{
      const p=cfg.profiles[id];
      const governing=ids.includes('city_supply_defense');
      const priority=governing&&['city_supply_defense','specialist_oversight','intel_audit_discipline','underground_network','rural_outreach','hub_factory_cells'].includes(id)?1.28:1;
      return priority*(key==='helpers'?p.helperScale:key==='members'?Math.sqrt(p.memberScale):Math.sqrt(p.localStaffScale));
    });
    const total=weights.reduce((n,w)=>n+w,0);
    if(!total)continue;
    let used=0;
    ids.forEach((id,i)=>{
      const before=Math.round(n*used/total);
      used+=weights[i];
      result[id][key]=Math.round(n*used/total)-before;
    });
  }
  ids.slice(0,central).forEach(id=>result[id].cadreAssigned=true);
  return result;
}
export function worklineDimensions(s:V4State,plan:WorkforcePlan,paid:Readonly<Record<string,number>>){
  const shares=s.demographics?.employmentSectorShares;
  const districts=Math.sqrt(s.nationalScale.administrativeRegions/24 * (s.regions?.length||6)/6);
  return byLine(id=>{
    const r=plan.reservations.find(a=>a.id===id);
    const sustainedDepth=cap(s.p1.preparedness[id]/80);
    if(!r)return {localEfficiency:0, regionalBreadth:0,sustainedDepth,effort:0};
    const profile=cfg.profiles[id];
    const sector=!shares?1:id==='rural_outreach'?shares.agriculture/.20:id==='hub_factory_cells'?shares.industry/.26:
      id==='economic_agitation'?(shares.services+s.nationalScale.urbanLaborForce/s.nationalScale.laborForce)/1.2:1;
    const size=(s.nationalScale.adultPopulation/balance.organization.referenceAdults)**profile.popExponent*Math.sqrt(.5+.5*sector);
    const labor=r.members-r.newcomers*(1-cfg.newcomerWeight)+r.helpers*profile.helperWeight*profile.helperCapRatio;
    const team = s.cadreRoster.filter(c => c.status === 'active' && r.centralIds.includes(c.id));
    const discipline = cap(Math.min(s.p1.partyPurity, s.p1.partyUnity) / 60);
    const dynamics=team.length?teamDynamics(s,id,team):undefined;
    const quality = dynamics ? teamQualityMultiplier(team, id, discipline)*dynamics.quality
      : r.professionalStaff ? cfg.deputy : cfg.unled;
    const funded=Math.min(cap(paid[id]??0),cap(paid.infrastructure??0))**balance.finance.paidExponent;
    const local=r.professionalStaff-r.centralIds.length;
    const diversion=id==='intel_audit_discipline'?modifiers(s).auditCost:1;
    const duty=funded*r.hours/plan.hours*(1-(dynamics?.friction??0))*diversion;
    const localEfficiency=-Math.expm1(-labor/profile.localTarget)*quality*(.91+.19*-Math.expm1(-local/profile.localStaffScale))*duty;
    // 并行承载需要驻地与正式联络人；群众/公开线另需外围梯队，秘密兵运/审查/地下核心线不要求把外围帮手塞进军营或内审组。
    const seats=-Math.expm1(-local/(profile.localStaffScale*districts));
    const members=-Math.expm1(-(r.members-.65*r.newcomers)/(profile.memberScale*size));
    const helpers=profile.helperRequired?-Math.expm1(-r.helpers/(profile.helperScale*size)):0;
    const regionalBreadth=(profile.helperRequired?Math.cbrt(seats*members*helpers):Math.sqrt(seats*members))*duty;
    const effort=localEfficiency*(.54+.34*regionalBreadth+.12*sustainedDepth);
    return {localEfficiency,regionalBreadth,sustainedDepth,effort};
  });
}
export function computeWorklineEffectiveness(s:V4State,plan:WorkforcePlan,paid:Readonly<Record<string,number>>):LineEffort{
  const details=worklineDimensions(s,plan,paid);
  return byLine(k=>details[k].effort);
}
import { cellAttendance } from './organizationGrowth';
const switches: Record<StanceId, Exclude<keyof StancePlan,'intensity'>> = {
  clandestine_buildup:'clandestineBuildup', legal_public_agitation:'legalPublicActivity', sector_strikes:'sectorAction',
  general_political_strike:'generalPoliticalStrike', strategic_retreat:'strategicRetreat',
};
const ids = Object.keys(switches) as StanceId[];
// 有效出勤按一条标准满编线折算。双线协同取短板，收缩则看公开与工运中最活跃的一线。
function stanceDrivers(s: V4State, w: LineEffort) {
  const p = s.p1;
  const defense = (w.underground_network + w.intel_audit_discipline) / 2;
  const visible = (w.legal_platform + w.political_exposure) / 2;
  const labor = (w.economic_agitation + w.hub_factory_cells) / 2;
  const peak = s.act === 3 || (p.economicCrisis >= 55 && p.spontaneity >= 55);
  const pressure = p.policeStingMeter >= 65 || p.fatigue >= 70;
  const shrinking = Math.max(w.legal_platform,w.political_exposure,w.hub_factory_cells,w.economic_agitation) < (pressure ? .55 : .2);
  const strikeReady = p.economicCrisis >= 40 || p.spontaneity >= 40;
  const action = s.phase === 1 && s.clock.stage !== 'act3b';
  const thresholds = (value:number, basis:string, need:string, gate = '', tiers = [.1,.35,.74]) => {
    const rank = gate ? 0 : tiers.filter(t=>value>=t).length;
    const next = gate || (rank===3 ? '已全力展开' : need+'，补充驻地专职与常班人手');
    return { active: rank>0, intensity:Math.max(1,rank) as StanceIntensity, basis, next };
  };
  const closed = action ? '' : '起义之夜与重建期间暂停';
  return {
    clandestine_buildup: thresholds(defense,'地下加密网、情报审查的平均出勤','提高两线平均出勤'),
    legal_public_agitation: thresholds(visible,'合法阵地、政治揭露的平均出勤','提高两线平均出勤'),
    sector_strikes: thresholds(labor,'经济维权、枢纽工厂平均出勤，危机或自发情绪升温','提高两线平均出勤',
      closed || (strikeReady ? '' : '等待危机或自发情绪升温')),
    general_political_strike: thresholds(Math.min(w.hub_factory_cells,w.peripheral_mutual_aid),'枢纽工厂、外围互助双线齐备，危机与自发情绪同时高涨或进入第三幕','提高较弱一线出勤',
      closed || (peak ? '' : '等待危机与自发情绪同时高涨或进入决断窗口'),[.8,1,1.2]),
    strategic_retreat: thresholds(defense,'地下与审查为主，公开与工运缩线'+(pressure?'，收网或疲惫告急':''),'提高防护平均出勤',
      closed || (shrinking ? '' : '收缩公开、揭露、维权和工厂线'),[.35,.65,1]),
  };
}
export function deriveStancePlan(s:V4State, w:LineEffort):StancePlan {
  if(s.phase===2)return {clandestineBuildup:false,legalPublicActivity:false,sectorAction:false,generalPoliticalStrike:false,strategicRetreat:false};
  const d = stanceDrivers(s,w);
  return {
    clandestineBuildup:d.clandestine_buildup.active, legalPublicActivity:d.legal_public_agitation.active,
    sectorAction:d.sector_strikes.active, generalPoliticalStrike:d.general_political_strike.active,
    strategicRetreat:d.strategic_retreat.active,
    intensity:Object.fromEntries(ids.map(id=>[id,d[id].intensity])),
  };
}
export function deploymentStances(s:V4State,o:V4TurnOrders,w:LineEffort) {
  const a=deriveStancePlan(s,w);
  if (o.transitionRequest==='begin_climax'||o.stance==='armed_uprising') a.strategicRetreat=false;
  return a;
}
// 仅供读取旧行动单时校验格式，不参与排班和实盘。
export function validateStances(o: V4TurnOrders): StancePlan {
  const selected: StancePlan = o.stancePlan ?? { clandestineBuildup:o.stance === 'clandestine_buildup',
    legalPublicActivity:o.stance === 'legal_public_agitation', sectorAction:o.stance === 'sector_strikes',
    generalPoliticalStrike:o.stance === 'general_political_strike', strategicRetreat:o.stance === 'strategic_retreat' };
  if (selected.strategicRetreat && (selected.generalPoliticalStrike || o.transitionRequest === 'begin_climax' || o.stance === 'armed_uprising')) throw new Error('退却令与全面动员令相冲突');
  for (const id of ids) if (typeof selected[switches[id]] !== 'boolean') throw new Error('行动单缺项');
  for (const [k,n] of Object.entries(selected.intensity ?? {})) if (!Object.hasOwn(switches,k) || typeof n !== 'number' || ![1,2,3].includes(n)) throw new RangeError('活动强度有误');
  return structuredClone(selected);
}
export const combinedGain = (...gains: number[]) => 1 - gains.reduce((remaining,v) => remaining * (1 - cap(v)),1);
export function coordinationFactor(load: number, capacity: number) {
  if (load <= 0) return 1;
  return capacity <= 0 ? 0 : 1 / (1 + cfg.coordinationLambda * Math.max(0,load / capacity - 1) ** 2);
}
export function evaluateStances(s: V4State, o: V4TurnOrders, w: LineEffort): StanceOutcome {
  const a = deploymentStances(s,o,w);
  const strength = (id: StanceId) => a[switches[id]] ? (a.intensity?.[id] ?? 2) / 3 : 0;
  const shared = Math.max(1,strength('sector_strikes') + strength('general_political_strike'));
  const levels: Record<StanceId,number> = {
    clandestine_buildup: strength('clandestine_buildup') * cap((w.underground_network+w.intel_audit_discipline)/2),
    legal_public_agitation: strength('legal_public_agitation') * cap((w.legal_platform + w.political_exposure) / 2),
    sector_strikes: strength('sector_strikes') * cap((w.economic_agitation + w.hub_factory_cells) / 2) / shared,
    general_political_strike: strength('general_political_strike') * cap(Math.min(w.hub_factory_cells,w.peripheral_mutual_aid)) / shared,
    strategic_retreat: strength('strategic_retreat') * cap((w.underground_network + w.intel_audit_discipline) / 2),
  };
  const load = ids.reduce((n,k) => n + 3 * levels[k],0);
  const capacity = s.organization.centralActive + s.organization.local.active + s.organization.branchLeaders * cfg.leaderCapacity;
  // 公共服务的实付班次与能力已经在 plan 中计算，无需沿用地下支部名册惩罚。
  const coordination = s.phase===2 ? 1 : coordinationFactor(load, capacity) * cellAttendance(s.organization);
  const { clandestine_buildup: internal, legal_public_agitation: visible, sector_strikes: sector, general_political_strike: general, strategic_retreat: retreat } = levels;
  return { levels, coordination, pressure:load, mobilization:coordination * combinedGain(visible,sector,general),
    exposure: visible + .6 * sector + 1.6 * general + .1 * internal,
    fatigue: Math.max(0,.4 * visible + sector + 2 * general - retreat * (1 - Math.max(visible,sector))),
    costFactor:1 + cfg.overhead * (internal + visible + sector + 2 * general + .25 * retreat) };
}
export function buildStancePreviews(s: V4State, o: V4TurnOrders, w: LineEffort): Record<StanceId, StancePreviewItem> {
  if(s.phase===2){
    const eff=phase2GovernanceEffort(w);
    const basis:Record<StanceId,string>={
      clandestine_buildup:'命脉保供、人民武装国安与社保互助',
      legal_public_agitation:'国企计划、专家监督与工农检察',
      sector_strikes:'新工会、国企计划与苏维埃政务',
      general_political_strike:'农业合作、对外贸易与民生互助',
      strategic_retreat:'工农检察与苏维埃公开监督',
    };
    const notes:Record<StanceId,string>={
      clandestine_buildup:'压制反扑、稳固城市命脉，全力值守会累积疲惫。',
      legal_public_agitation:'推进大资本改制、核算与技术留用，急进会增加磨合。',
      sector_strikes:'以民主管理提振产业工人支持与劳动纪律，克服松懈。',
      general_political_strike:'缓和封锁、通胀和农商摩擦，私营改造放缓，小生产波动增加。',
      strategic_retreat:'公开清党，甄别投机渗入，保护党内纯洁与廉政。',
    };
    return Object.fromEntries(ids.map(id=>{
      const rank=[.25,.5,.75].filter(x=>eff[id]>=x).length;
      return [id,{id,active:rank>0,intensity:Math.max(1,rank) as StanceIntensity,
        triggerBasis:basis[id],nextCondition:rank===3?'本期投入较充足':'补足服务缺口与实付班次',
        effectNote:notes[id],riskNote:'新增投入会占用其他服务的人员与经费。',dependencyWarning:null}];
    })) as Record<StanceId, StancePreviewItem>;
  }

  const plan = deploymentStances(s,o,w), drivers = stanceDrivers(s,w);
  const tierWords: Record<StanceIntensity, string> = { 1: '轻度', 2: '常规', 3: '全力' };
  const make = (id: StanceId, active: boolean, intensity: StanceIntensity, effect: string, risk: string, depWarn: string | null): StancePreviewItem => ({
    id, active, intensity,
    triggerBasis: dispatchText(drivers[id].basis),
    nextCondition: dispatchText(drivers[id].active && !active ? '起义决断令已下达，不能退却' : drivers[id].next),
    effectNote: dispatchText(effect),
    riskNote: dispatchText(risk),
    dependencyWarning: depWarn ? dispatchText(depWarn) : null,
  });
  const i1 = (plan.intensity?.clandestine_buildup ?? 2) as StanceIntensity;
  const i2 = (plan.intensity?.legal_public_agitation ?? 2) as StanceIntensity;
  const i3 = (plan.intensity?.sector_strikes ?? 2) as StanceIntensity;
  const i4 = (plan.intensity?.general_political_strike ?? 2) as StanceIntensity;
  const i5 = (plan.intensity?.strategic_retreat ?? 2) as StanceIntensity;
  return {
    clandestine_buildup: make(
      'clandestine_buildup', plan.clandestineBuildup, i1,
      `${tierWords[i1]}巩固地下备份韧性、隔离核心联络，暴露增幅极低。`,
      '几乎不直接推高街头热度，需搭配揭露或互助线才易扩员。',
      null,
    ),
    legal_public_agitation: make(
      'legal_public_agitation', plan.legalPublicActivity, i2,
      `${tierWords[i2]}放大合法公域阵地、提升外围触达与群众动员，拉动议场声势。`,
      '显著抬升暴露热度、警务盯梢与合法包袱，并增加疲劳与经费消耗。',
      (w.legal_platform + w.political_exposure) <= 0.02 ? '「合法公域阵地」与「全面政治揭露」均未出勤，此姿态无实效！' : null,
    ),
    sector_strikes: make(
      'sector_strikes', plan.sectorAction, i3,
      `${tierWords[i3]}拉动行业维权小胜与群众自发情绪，打击旧资本利润并锻炼工人骨干。`,
      '提高罢工救济硬开支、群众疲惫与暴露风险；若自觉偏低易撞工联天花板。',
      (w.economic_agitation + w.hub_factory_cells) <= 0.02 ? '「经济维权」与「枢纽工厂建线」均未出勤，局部罢工无法落地！' : null,
    ),
    general_political_strike: make(
      'general_political_strike', plan.generalPoliticalStrike, i4,
      `${tierWords[i4]}跨行业政治停摆，强力拉升全国群众动员并冲击统治层秩序。`,
      '极高暴露与疲惫消耗、巨额救济负担；若合法包袱重还会反噬口号公信力。',
      Math.min(w.hub_factory_cells, w.peripheral_mutual_aid) <= 0.02 ? '需同时在「枢纽工厂建线」与「外围互助站」配足人手才能撑住全面停摆！' : null,
    ),
    strategic_retreat: make(
      'strategic_retreat', plan.strategicRetreat, i5,
      `${tierWords[i5]}有序保存主力、大幅缓解群众疲惫、压低警方收网压力并加固地下韧性。`,
      '会主动压低街头自发热度，与全面政治停摆和起义决断令互斥。',
      (w.underground_network + w.intel_audit_discipline) <= 0.02 ? '「地下加密网」与「情报审查」均未出勤，退却易失控溃散！' : null,
    ),
  };
}
