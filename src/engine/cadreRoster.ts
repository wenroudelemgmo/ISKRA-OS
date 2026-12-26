import type { CadreProfile, SimulationState, WorklineId } from '../../data/schema/data_contract';
import { clamp } from './politicalEconomy';
import balance from '../../data/balance/v4_balance.json';
import { profilingRisk } from './cyberSurveillance';
import { reportCounter } from './counterReport';

const profiles: [string,string,string,string,WorklineId,WorklineId,CadreProfile['ideologyLean'],number,number,string][] = [
  ['martin','继电器','马丁','前特高压电网自动化技师，劳务派遣转正后带过跨省检修班。','hub_factory_cells','city_supply_defense','orthodox',89,92,'手机里还留着第一次大停电的录波图。遇到有人砸设备，他会先冲上去护住值班员。最怕新人质疑他的排班。'],
  ['sofia','底稿','索菲亚','前财经数据调查记者，追查上市公司救市款后被整组裁撤。','political_exposure','legal_platform','intellectual_critic',94,81,'能从两份年报里认出同一个隐名股东。几年前直播听证会的截图至今还在平台流传。'],
  ['colin','静默','科林','前网络安全红队工程师，父母在外包呼叫中心轮夜班。','underground_network','intel_audit_discipline','militant_underground',91,89,'一场客户资料泄露让他丢了工作。他坚持逐项复核授权，常和赶截稿的编辑争到天亮。'],
  ['alexei','温标','阿列克谢','农贸冷链与合作社调查员，家里经营的小冷库曾被平台扣光保证金。','rural_outreach','peripheral_mutual_aid','mass_organizer',84,88,'能把批发市场的损耗单追到每一辆冷藏车。碰到老乡求情，总想再宽限一次。'],
  ['viktor','夜班','维克多','前武警防暴勤务班长，退伍后在城市轨道交通公司做调度。','military_infiltration','hub_factory_cells','militant_underground',87,83,'退伍同事愿意把欠薪通知转给他。开社区联席会时，他总忘了先让别人把话说完。'],
  ['irina','函证','伊琳娜','前四大会计师事务所离岸审计师，因拒签关联交易底稿离职。','intel_audit_discipline','specialist_oversight','orthodox',93,91,'曾替合同工追回被截留的社保款。救济站拿不出电子回单，她连紧急拨款也要退回重审。'],
];
const intakeSpecialties: [WorklineId, WorklineId][] = [
  ['hub_factory_cells', 'city_supply_defense'],
  ['hub_factory_cells', 'economic_agitation'],
  ['peripheral_mutual_aid', 'city_supply_defense'],
  ['underground_network', 'political_exposure'],
  ['rural_outreach', 'peripheral_mutual_aid'],
  ['military_infiltration', 'underground_network'],
  ['economic_agitation', 'hub_factory_cells'],
  ['hub_factory_cells', 'military_infiltration'],
  ['economic_agitation', 'peripheral_mutual_aid'],
  ['intel_audit_discipline', 'specialist_oversight'],
  ['peripheral_mutual_aid', 'rural_outreach'],
  ['city_supply_defense', 'rural_outreach'],
  ['political_exposure', 'legal_platform'],
  ['hub_factory_cells', 'economic_agitation'],
  ['interparty_diplomacy', 'legal_platform'],
  ['military_infiltration', 'intel_audit_discipline'],
  ['rural_outreach', 'city_supply_defense'],
  ['underground_network', 'specialist_oversight'],
  ['peripheral_mutual_aid', 'economic_agitation'],
  ['interparty_diplomacy', 'hub_factory_cells'],
  ['city_supply_defense', 'specialist_oversight'],
  ['political_exposure', 'specialist_oversight'],
];
const intakeLeans: CadreProfile['ideologyLean'][] = [
  'mass_organizer', 'orthodox', 'mass_organizer', 'intellectual_critic', 'mass_organizer',
  'militant_underground', 'orthodox', 'militant_underground', 'mass_organizer', 'intellectual_critic',
  'mass_organizer', 'orthodox', 'intellectual_critic', 'militant_underground', 'intellectual_critic',
  'militant_underground', 'mass_organizer', 'intellectual_critic', 'mass_organizer', 'orthodox',
  'intellectual_critic', 'orthodox',
];
for (const [i,row] of balance.cadreIntake.entries()) {
  const [id,code,name,job,note] = row.split(' ');
  const [spec, sec] = intakeSpecialties[i % intakeSpecialties.length];
  const lean = intakeLeans[i % intakeLeans.length];
  profiles.push([id,code,name,job,spec,sec,lean,76+i*7%21,80+i*5%17,note+'。']);
}
const profileById = new Map(profiles.map(p => [p[0], p]));
export function createRoster(count: number): CadreProfile[] {
  return profiles.slice(0,Math.max(6,count)).map(([id,codename,title,background,specialty,secondarySpecialty,ideologyLean,competence,loyalty,bioNote], i) => ({
    id,codename,title,background,specialty,secondarySpecialty,ideologyLean,competence,loyalty,bioNote, onReserve: i >= count,
    exposureHeat: 0, corruptionDrift: 0, status: i < count ? 'active' : 'hiding', assignedWorkline: null,
  }));
}
export function backfillLegacyCadreLeans(s: SimulationState) {
  const roster = s.cadreRoster;
  if (!roster) return;
  for (const c of roster) {
    const def = profileById.get(c.id);
    if (def && c.ideologyLean === 'mass_organizer' && def[6] !== 'mass_organizer') {
      c.ideologyLean = def[6];
    }
  }
}
export function syncCadres(s: SimulationState) {
  const roster = s.cadreRoster ??= createRoster(s.resources.cadres);
  for (const c of roster) {
    const def = profileById.get(c.id);
    if (!c.specialty) c.specialty = def?.[4] ?? 'underground_network';
    if (!c.secondarySpecialty && def?.[5]) c.secondarySpecialty = def[5];
    if (c.status !== 'active') c.assignedWorkline = null;
  }
  if(s.schemaVersion===4) reconcileCentralRoster(s as V4State);
  else s.resources.cadres=roster.filter(c=>c.status==='active').length;
}
import type { V4State, V4TurnOrders, StanceOutcome } from '../../data/schema/data_contract';
import { reconcileCentralRoster, syncOrganization, trainees, dilutedQuality, totalMembers } from './organizationGrowth';
import { probForHours, QUARTER } from './simulationClock';
import { draw } from './prng';
export function changeCadres(s:V4State,delta:number){
  const o=s.organization;
  if(delta<0){
    const lost=Math.min(o.local.active,-delta); o.local.active-=lost; o.local.unavailable+=lost;
    for(const c of s.cadreRoster.filter(x=>x.status==='active').sort((a,b)=>b.exposureHeat-a.exposureHeat).slice(0,-delta-lost)) c.status='arrested';
  }else{
    const back=Math.min(o.local.unavailable,delta); o.local.active+=back;o.local.unavailable-=back;
    for(const c of s.cadreRoster.filter(x=>x.status==='hiding'&&x.onReserve).slice(0,Math.min(delta-back,o.veterans-trainees(o,'branch')))) {c.status='active';c.onReserve=false;}
  }
  syncCadres(s);
}
export function adjustPopulation(s:V4State,key:'members'|'helpers',delta:number){
  const o=s.organization, a=s.parliament;
  if(key==='helpers'){
    const n=Math.max(-o.helpers,Math.min(a.nonaligned,Math.round(delta))); o.helpers+=n;a.nonaligned-=n;
  }else if(delta>0){
    const n=Math.min(o.helpers,Math.round(delta));
    if(n){s.p1.partyPurity=dilutedQuality(s.p1.partyPurity,totalMembers(o),n);o.helpers-=n;o.newcomers.push({count:n,eligibleAtHour:s.clock.elapsedHours+balance.organization.observationDays*24});}
  }else{
    let left=-Math.round(delta);
    for(const cohort of o.newcomers){const n=Math.min(left,cohort.count);cohort.count-=n;left-=n;a.nonaligned+=n;}
    o.newcomers=o.newcomers.filter(x=>x.count);
    const n=Math.min(left,o.veterans-trainees(o,'branch'));o.veterans-=n;a.nonaligned+=n;
  }
  syncOrganization(s);
}
export function promote(s:V4State,n:number){
  const o=s.organization,r=s.cadreRoster;
  if (!Number.isSafeInteger(n) || n < 0 || n > o.branchLeaders) throw new RangeError('提拔人数超出支部名册');
  o.branchLeaders-=n;
  // 先为每个新增中央席位配齐地方网络。潜伏和被捕者仍占编制，复岗不会挤掉地方名额。
  const core = o.centralActive + o.centralUnavailable;
  const room = Math.floor((o.local.active + n - balance.organization.localRatio * core) / (1 + balance.organization.localRatio));
  const central = Math.max(0, Math.min(n, room, 28 - core));
  o.local.active += n - central;
  n = central;
  for (const c of r) {
    if (!n || o.centralActive >= 28) break;
    if (!c.onReserve || c.status !== 'hiding') continue;
    c.onReserve = false;
    c.status = 'active';
    o.centralActive++;
    n--;
    (s.lastPromotionNames ??= []).push(c.codename);
  }
  for(const c of createRoster(28)){
    if(!n||r.length>=28)break;
    if(r.some(x=>x.id===c.id))continue;
    r.push(c);o.centralActive++;n--;
    (s.lastPromotionNames??=[]).push(c.codename);
  }
  o.local.active+=n;
}
export function applyDirectives(s:V4State,o:V4TurnOrders){
  const seen=new Set<string>();
  for(const d of o.cadreDirectives??[]){
    const c=s.cadreRoster.find(x=>x.id===d.cadreId);
    if(!c||seen.has(c.id)||!['active','hiding'].includes(c.status))throw new Error('人事签批重复或已离岗');
    seen.add(c.id);
    switch(d.action){
      case 'protect_hide': if(c.status==='active'){c.status='hiding';c.onReserve=false;}break;
      case 'return_duty':c.status='active';c.onReserve=false;break;
      case 'internal_audit':break;
      case 'expel_cadre':c.status='expelled';c.onReserve=false;s.p1.partyUnity=clamp(s.p1.partyUnity-4);break;
      default:throw new Error('人事签批有误');
    }
  }
  syncCadres(s);
}
export function competenceMultiplier(c:CadreProfile, line?:WorklineId){
  const base = 1.06 + Math.max(0, c.competence - 60) * .005;
  if (!line) return base;
  const bonus = c.specialty === line ? 0.20 : c.secondarySpecialty === line ? 0.10 : 0;
  return base + bonus;
}
export const specialtyMultiplier = competenceMultiplier;
export function teamQualityMultiplier(team: CadreProfile[], line: WorklineId, discipline: number): number {
  if (!team.length) return 0;
  const weights = [1, 0.28, 0.17, 0.10, 0.06];
  const ranked = team.map(c => competenceMultiplier(c, line)).sort((a, b) => b - a);
  let total = ranked[0];
  for (let i = 1; i < ranked.length; i++) {
    const w = weights[Math.min(i, weights.length - 1)];
    total += w * Math.max(0.25, ranked[i] - 0.55);
  }
  return Math.min(2.05, total) * (0.8 + 0.2 * discipline);
}
import {modifiers} from './policyModifiers';
const affinity:Record<CadreProfile['ideologyLean'],WorklineId[]>={
  orthodox:['hub_factory_cells','intel_audit_discipline','political_exposure'],
  mass_organizer:['peripheral_mutual_aid','economic_agitation','rural_outreach','legal_platform'],
  militant_underground:['military_infiltration','underground_network','city_supply_defense'],
  intellectual_critic:['specialist_oversight','interparty_diplomacy','intel_audit_discipline','political_exposure']
};
export function idealTeamCap(s:V4State,line:WorklineId){
  if(s.phase===1)return 2;
  const busy=s.nationalScale.adultPopulation>=80000000||s.p2.cityMaintenance<70||s.p2.oldRemnantCounterattack>55;
  if(['city_supply_defense','hub_factory_cells','rural_outreach','peripheral_mutual_aid'].includes(line))return busy?4:3;
  return ['political_exposure','interparty_diplomacy'].includes(line)?2:busy?3:2;
}
export function teamDynamics(s:V4State,line:WorklineId,team:CadreProfile[]){
  const n=team.length,leans=new Set(team.map(c=>c.ideologyLean)),p=s.p1;
  const excess=Math.max(0,n-idealTeamCap(s,line));
  const mismatch=team.filter(c=>c.specialty!==line&&c.secondarySpecialty!==line).length;
  const weak=Math.max(0,1-Math.min(p.partyUnity/80,p.partyPurity/75))+(p.partyRuleMode==='factional_autonomy'?.4:0);
  const conflict=weak*((leans.has('militant_underground')&&leans.has('intellectual_critic')?1:0)+.5*(n-leans.size));
  const crowded=excess**1.5*(s.phase===1?(.45+s.params.stateSurveillance/100)*(1-.004*p.undergroundResilience-.003*(s.cyber?.opsecHygiene??0)):1);
  const misfit=n>1&&mismatch===n?n-1:0;
  const friction=-Math.expm1(-(.19*crowded+.28*conflict+.15*misfit)*modifiers(s).friction);
  const coverage=1-team.reduce((v,c)=>v*(1-(affinity[c.ideologyLean].includes(line)?.62:.09)*c.competence/100),1);
  const trust=team.reduce((v,c)=>v+c.loyalty,0)/Math.max(1,n);
  const synergy=leans.size>=2&&n>mismatch&&friction<.04;
  const quality=1+.045*coverage+(synergy?.035:0)+.0009*(trust-80)-.22*Math.max(0,1-trust/55);
  const warning=friction<.09?null:excess?(s.phase===1?'联络过密，交叉暴露风险上升。':'超出本线承载，重复签批拖慢交接。'):
    misfit?'多人均非对口专长，返工增加。':'路线分歧拖慢协商，需恢复集体议事。';
  return {friction,quality,warning,synergy};
}
export const SECRET_CORE_LINES: readonly WorklineId[] = [
  'underground_network',
  'political_exposure',
  'intel_audit_discipline',
  'military_infiltration',
];
export function getWorklineTeamIds(s: V4State, line: WorklineId, standingOverride?: V4State['standingOrders']): string[] {
  const standing = standingOverride ?? s.standingOrders;
  if (!standing) return [];
  const list = standing.cadreTeamAssignments?.[line];
  if (Array.isArray(list)) return list.filter(Boolean);
  const single = standing.cadreAssignments?.[line];
  return single ? [single] : [];
}
export function secretCoreCoverage(s: V4State, standingOverride?: V4State['standingOrders']): { covered: number; total: number; ratio: number } {
  const activeIds = new Set(s.cadreRoster.filter(c => c.status === 'active').map(c => c.id));
  const standing = standingOverride ?? s.standingOrders;
  if (!standing) {
    const initialCovered = Math.min(SECRET_CORE_LINES.length, activeIds.size);
    return { covered: initialCovered, total: SECRET_CORE_LINES.length, ratio: initialCovered / SECRET_CORE_LINES.length };
  }
  let covered = 0;
  for (const line of SECRET_CORE_LINES) {
    const team = getWorklineTeamIds(s, line, standing).filter(id => activeIds.has(id));
    if (team.length > 0) covered++;
  }
  return { covered, total: SECRET_CORE_LINES.length, ratio: covered / SECRET_CORE_LINES.length };
}
export function advanceCadres(s:V4State,o:V4TurnOrders,a:StanceOutcome,dt:number,audit:number){
  const h=dt/QUARTER,p=s.p1,q=s.p2, roster=s.cadreRoster;
  const seizure=o.emergencyFunding?.some(x=>x.kind==='armed_expropriation');
  const reviews=o.cadreDirectives?.filter(d=>d.action==='internal_audit')??[];
  const jobByCadre = new Map<string, WorklineId>();
  const teamSizeByLine = new Map<WorklineId, number>();
  if (s.standingOrders) {
    for (const [wl, arr] of Object.entries(s.standingOrders.cadreTeamAssignments ?? {})) {
      const list = (arr ?? []).filter(Boolean);
      teamSizeByLine.set(wl as WorklineId, list.length);
      for (const id of list) jobByCadre.set(id, wl as WorklineId);
    }
    for (const [wl, id] of Object.entries(s.standingOrders.cadreAssignments ?? {})) {
      if (id && !jobByCadre.has(id)) {
        jobByCadre.set(id, wl as WorklineId);
        teamSizeByLine.set(wl as WorklineId, (teamSizeByLine.get(wl as WorklineId) ?? 0) + 1);
      }
    }
  }
  const searched:string[]=[];
  let activeDrift=0, activeReviews=0;
  const costs=new Map<WorklineId,number>();
  for(const line of teamSizeByLine.keys()){
    const team=roster.filter(c=>c.status==='active'&&jobByCadre.get(c.id)===line);
    const {friction}=teamDynamics(s,line,team);
    costs.set(line,friction);
    if(friction>.2)p.partyUnity=clamp(p.partyUnity-h*.6*friction);
  }
  const policy=modifiers(s), route=s.production;
  const resonance={
    orthodox:(route?.accumulation??p.consciousness/100)-(route?.nep??0)+policy.equality,
    mass_organizer:p.peripheralCoverage/100-p.fatigue/80+policy.rural*.5,
    intellectual_critic:audit+1-policy.errors-(route?.accumulation??0),
    militant_underground:p.undergroundResilience/100-(s.cooptedPoints??0)*.4-(route?.nep??0)
  };
  const breadth = new Set(jobByCadre.values()).size;
  for(const c of roster){
    c.assignedWorkline=null;
    if(c.status==='hiding'){if(s.phase===1)c.exposureHeat=clamp(c.exposureHeat-24*h);continue;}
    if(c.status!=='active')continue;
    const job=jobByCadre.get(c.id);
    c.assignedWorkline=job??null;
    if(job)c.loyalty=clamp(c.loyalty+h*(1.6*resonance[c.ideologyLean]-.8*(s.cooptedPoints??0)-2*(costs.get(job)??0)));
    if(s.phase===2){
      if(job)c.loyalty=clamp(c.loyalty+h*((q.cityMaintenance-80)/20-q.cadreCorruption/36));
      // 个人账务偏差为连续的游戏假设值；独立复核减轻偏差，不直接处分。
      const reviewed=reviews.some(d=>d.cadreId===c.id)?Math.min(1,audit)/Math.max(1,reviews.length):0;
      c.loyalty=clamp(c.loyalty+5*h*reviewed);
      c.corruptionDrift=clamp(c.corruptionDrift+h*(q.postWinRelaxation/14*(1.3-c.loyalty/200)+(job==='specialist_oversight'?1:0)-4*Math.min(1,audit)-8*reviewed));
      activeDrift+=Math.max(0,c.corruptionDrift-15);activeReviews++;
      continue;
    }

    const visible=job==='legal_platform'||job==='political_exposure';
    const crowdingPenalty=job?(costs.get(job)??0)*(visible?22:15):0;
    const surveillance=s.params.stateSurveillance/100;
    const risk=job ? (visible?19:3)+8*a.exposure+p.policeStingMeter*.11+6*profilingRisk(s)+crowdingPenalty+
      surveillance*(visible?10:5)+Math.max(0,breadth-3) : 0;
    const review=reviews.some(d=>d.cadreId===c.id)?audit/reviews.length:0;
    const cooling = p.undergroundResilience*.07+4*Math.min(1,audit)+8*review+(job?1:14);
    const priorHeat=c.exposureHeat;
    c.exposureHeat=clamp(priorHeat+(seizure?16:0)+h*(risk/(job?competenceMultiplier(c,job):1)-cooling));
    c.loyalty=clamp(c.loyalty+h*((p.partyPurity-60)*.045-Math.max(0,p.legalBaggage-38)*.08+8*review));
    if(c.loyalty<=28&&draw(s,'cadres')<probForHours(.38,dt)){c.status='defected';p.policeStingMeter=clamp(p.policeStingMeter+24);p.partyUnity=clamp(p.partyUnity-9);}
    else if (s.phase===1 && (job || priorHeat>0)) {
      // 用班次中点热度估计累计危险度。审查与地下韧性只衰减风险，不产生免疫线。
      const heat=(priorHeat+c.exposureHeat)/200;
      const protection=(1-.72*p.undergroundResilience/100)*(1-.52*Math.min(1,audit));
      // 日常盘查随热度近似线性增长，集中搜捕在高热度区加速。
      const hazard=(.003 + .25*heat + heat**3)*(.55+surveillance+p.policeStingMeter/160)*protection;
      if (draw(s,'cadres') < -Math.expm1(-hazard*h)) {
        c.status=draw(s,'cadres')<.25+.55*surveillance?'arrested':'hiding';
        searched.push(c.codename+(c.status==='arrested'?'被捕':'被迫潜伏'));
      }
    }

  }
  // 同一批相同偏差的干部人数翻倍，不会把全国偏差翻倍。
  if(s.phase===2&&activeReviews>0)q.cadreCorruption=clamp(q.cadreCorruption+h*(activeDrift/activeReviews)/72);
  if (searched.length) reportCounter(s,s.clock.elapsedHours+dt,'cadre_search','骨干遭追查',searched.join('、')+'。','轮换岗哨，让高暴露者暂时隐蔽。');
  syncCadres(s);
}
