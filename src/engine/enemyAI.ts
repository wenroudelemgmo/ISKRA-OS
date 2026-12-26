import type { ExternalFactionId, SimulationState } from '../../data/schema/data_contract';
import { FACTION_META } from './metadata';
import { shift, workerIds } from './classMatrix';
import { plant } from './contradictionEngines';
import { clamp, fiscalCapacity, unit, type Effort } from './politicalEconomy';

export const factions = Object.keys(FACTION_META) as ExternalFactionId[];
import { draw } from './prng';
import type {V4State,V4TurnOrders} from '../../data/schema/data_contract';
import { DAY, QUARTER, probForHours } from './simulationClock';
import { applyEffects,reportCounter } from './eventResolver';
import { pressSeizure } from './propagandaDesk';
import { secretCoreCoverage, syncCadres, adjustPopulation, changeCadres } from './cadreRoster';
import { registerCommitment, relationFromStanceScore, syncFactionRelationDefaults } from './factionDynamics';
import type {EnemyCounterState} from '../../data/schema/data_contract';
export function enemyState(s:SimulationState):EnemyCounterState {
  return s.enemyOps??={sealedPressChannels:{},publicAccountBanUntilHour:0,provocateurDepth:0,recentActions:[]};
}
export function diplomacy(s:V4State,o:V4TurnOrders,w:Effort,dt:number,priorRelations?:Record<ExternalFactionId,V4State['p1']['factionRelations'][ExternalFactionId]>){
  const p=s.p1, h=dt/QUARTER;
  // 正常游玩由急件抉择双向驱动 p.factionRelations；仅当调用方显式传入与期初不同的覆盖值时，才保持向后兼容。
  if (o.factionRelations) {
    for (const id of factions) {
      const requested = o.factionRelations[id];
      const baseline = priorRelations ? priorRelations[id] : p.factionRelations[id];
      if (requested && requested !== baseline) {
        p.factionRelations[id] = requested;
        const f = s.parliament.factions[id];
        syncFactionRelationDefaults(f, requested);
        f.ourStanceScore = requested === 'hostile' ? -45 : requested === 'tactical_alliance' ? 40 : requested === 'unprincipled_merger' ? 78 : 0;
      }
    }
  } else {
    for (const id of factions) {
      const f = s.parliament.factions[id];
      if (f.ourStanceScore !== undefined) p.factionRelations[id] = relationFromStanceScore(f.ourStanceScore);
    }
  }
  const sum=(mode:string)=>factions.reduce((n,id)=>n+(p.factionRelations[id]===mode?s.parliament.factions[id].strength:0),0);
  const merged=factions.filter(k=>p.factionRelations[k]==='unprincipled_merger').length;
  if(merged){
    p.partyPurity=clamp(p.partyPurity-h*(6*merged+sum('unprincipled_merger')/12));
    p.partyUnity=clamp(p.partyUnity-h*7*merged);
    s.cooptedPoints=(s.cooptedPoints??0)+h*(merged+Number(p.factionRelations.centrist_reformists==='unprincipled_merger'));
  }
  const allied=sum('tactical_alliance');
  p.peripheralCoverage=clamp(p.peripheralCoverage+4*h*w.interparty_diplomacy*allied/(70+allied));
  p.enemyPanicUnity=clamp(p.enemyPanicUnity+h*(Math.min(180,sum('hostile'))/115 - 0.8*Math.min(1,w.interparty_diplomacy)));
}
export function counterActions(s: V4State, w: Effort, dt: number, previousChannel: V4State['lastEditorialChannel'] | null = s.lastEditorialChannel) {
  const ops=enemyState(s),p=s.p1,now=s.clock.elapsedHours,end=now+dt;
  const hit=(risk:number)=>draw(s,'enemy')<probForHours(risk,dt);
  pressSeizure(s, dt, previousChannel);
  // 季度搜查概率随监控、公开足迹与内线深度变化，按实际小时换算生存率。
  const pressure = .35*s.params.stateSurveillance + .22*p.legalPresence + .25*p.policeStingMeter +
    .18*ops.provocateurDepth + (p.regimeTactic==='repression'?20:p.regimeTactic==='wait_and_trap'?10:0);
  const shield = .45*unit(w.intel_audit_discipline) + .55*p.undergroundResilience/100;
  const sweepRisk = Math.min(.93, (.37 + pressure*.009)*(1-.35*shield));
  if (hit(sweepRisk)) {
    const severe = pressure >= 52;
    const local = s.organization.local.active > s.organization.centralActive * 2 &&
      draw(s,'enemy') < (severe ? .65 : .25)*(1-.7*shield);
    const before = s.resources.members;
    adjustPopulation(s,'members',-Math.min(severe?8:3,Math.floor(before*(severe?.009:.004)*(1-.55*shield))));
    if (local) changeCadres(s,-1);
    reportCounter(s,end,'local_sweep',severe?'多地突击搜查':'基层联络点遭盘查',
      '基层党员失联 '+(before-s.resources.members)+' 人，地方专职被捕 '+Number(local)+' 人。',
      '轮换公开岗位，加强地下备份和情报审查。');
  }
  if(p.legalPresence>=25&&['repression','wait_and_trap'].includes(p.regimeTactic)&&ops.publicAccountBanUntilHour<=now&&hit(.57)){
    ops.publicAccountBanUntilHour=end+DAY*(30+Math.floor(draw(s,'enemy')*16));
    applyEffects(s,{legalPresence:-9,...(s.cyber?{censorshipWall:12}:{})});
    reportCounter(s,end,'account_ban','公域账号遭封禁','多处账号停用，公开阵地收缩。','核实各地读报组的签收情况。');
  }
  const free=s.resources.funds-s.finance.restrictedCash;
  if(free>0&&p.legalBaggage>=24&&w.intel_audit_discipline<.42&&hit(.52)){
    const n=Math.ceil(free*.16);
    s.finance.restrictedCash+=n;
    reportCounter(s,end,'fund_freeze','银行锁卡',n.toLocaleString('zh-CN')+' 元资金遭冻结。','加强账目审查，复核款项归属。');
  }
  if(ops.provocateurDepth>=55&&hit(.64)){
    const c=s.cadreRoster.filter(x=>x.status==='active').sort((a,b)=>b.exposureHeat-a.exposureHeat)[0];
    const craftDragnet = secretCoreCoverage(s).covered <= 1;
    if(c){c.status='arrested';syncCadres(s);}else applyEffects(s,{members:-3});
    if(craftDragnet){
      applyEffects(s,{members:-Math.min(8,Math.max(2,Math.floor(s.resources.members*0.03))),helpers:-Math.min(40,Math.floor(s.resources.helpers*0.04))});
    }
    p.policeStingMeter=clamp(p.policeStingMeter+(craftDragnet?16:12));
    ops.provocateurDepth-=20;
    reportCounter(s,end,'provocateur_raid','内线引发收网',(c?.codename??'支部成员')+'被捕'+(craftDragnet?'，手工业式单线关联牵连多处外围据点。':'。'),'安排职业核心接手秘密联络，查清扩员中的疏漏。');
  }
  if(p.economicCrisis>32&&hit(.30*fiscalCapacity(s))){
    const f=s.parliament.factions.centrist_reformists;
    f.strength=p.factionStrength.centrist_reformists=clamp(f.strength+3);
    registerCommitment(f,'split-'+end,end,Math.max(1,Math.ceil(f.organizedMembers*.02)));
    applyEffects(s,{support_labor_aristocracy:-4,systemIllusion:3});
    reportCounter(s,end,'zubatov_split','御用工会争取熟练工','中派向议会提交补贴妥协议案。','追踪拨款兑现与受益范围。');
  }
}
export function advanceEnemy(s: V4State, w: Effort, dt: number, previousChannel: V4State['lastEditorialChannel'] | null = s.lastEditorialChannel) {
  const p=s.p1,g=s.params,h=dt/QUARTER, upd=(x:number,d:number)=>clamp(x+h*d);
  const riot=p.undisciplinedRiotRisk, stress=unit((p.economicCrisis-30)/50), solidarity=p.internationalProletariatSupport/100;
  const threat=.65*p.effectiveOrgPower+.22*p.spontaneity+.18*p.legalPresence+.34*riot;
  const hostility=-(s.parliament.factions.hard_right_oligarchs.attitudeTowardUs??0)/100;
  const crackdown=threat+.32*p.policeStingMeter+.12*p.factionStrength.hard_right_oligarchs+1.5*hostility;
  if(crackdown>63||riot>60)p.regimeTactic='repression';
  else if(p.legalPresence>35||p.policeStingMeter>23||stress<.25)p.regimeTactic='wait_and_trap';
  else if(draw(s,'enemy')<(g.ethnicRegionalCleavage+p.factionStrength.church_clan_network)/215)p.regimeTactic='divide_hate';
  else p.regimeTactic='pseudo_reform';
  counterActions(s, w, dt, previousChannel);
  if(p.regimeTactic==='repression'){
    const force=fiscalCapacity(s)*(.5+g.stateSurveillance/100)*(1-.0075*p.undergroundResilience);
    p.policeStingMeter=upd(p.policeStingMeter,10*force);p.legalPresence=upd(p.legalPresence,-8*force);
    p.partyUnity=upd(p.partyUnity,-p.legalBaggage*.13*force);p.fatigue=upd(p.fatigue,1.5*force);
  }else if(p.regimeTactic==='wait_and_trap')p.policeStingMeter=upd(p.policeStingMeter,(p.legalPresence/8+2)*g.stateSurveillance/65);
  else if(p.regimeTactic==='divide_hate'){
    for(const id of workerIds)shift(s.popGroups[id].ideology,'nationalist',2.5*h*(1-unit(w.political_exposure)));
    p.enemyPanicUnity=upd(p.enemyPanicUnity,1.2);
  }else{
    const deal=fiscalCapacity(s)*stress*(1+p.factionStrength.centrist_reformists/70);
    p.systemIllusion=upd(p.systemIllusion,2*deal*(1-unit(w.political_exposure)));p.spontaneity=upd(p.spontaneity,-deal);p.fatigue=upd(p.fatigue,-.7*deal);
  }
  if(p.policeStingMeter>=80){plant(s,'police_sting',48+p.legalBaggage/2,1);p.policeStingMeter=24;}
  const peak=s.act===3, coalition=peak?1.12:.48+.38*stress;
  p.enemyPanicUnity=upd(p.enemyPanicUnity,Math.max(0,threat-44)*.19*coalition+Math.max(0,riot-33)*.22-.65);
  p.bourgeoisChaos=clamp(upd(p.bourgeoisChaos,5.4*stress+2*solidarity+w.political_exposure-p.enemyPanicUnity/42-g.monopolyConcentration/120)+3*Math.sqrt(h)*(draw(s,'enemy')-.5));
  p.rivalPartyChaos=upd(p.rivalPartyChaos,4*stress+2.5*solidarity-p.enemyPanicUnity/30);
  p.soldierAlienation=upd(p.soldierAlienation,8.8*w.military_infiltration+2.6*stress-p.officerLoyalty/125);
  p.officerLoyalty=upd(p.officerLoyalty,p.enemyPanicUnity/90-2.0*w.military_infiltration-stress);
  const pressure=Math.max(0,p.enemyPanicUnity-45)/3.4+Math.max(0,p.economicCrisis-56)/9;
  const panicCoupSurge = (p.enemyPanicUnity >= 76 && p.officerLoyalty >= 48) ? 160 * ((p.enemyPanicUnity - 72) / 24) : 0;
  p.coupClock=upd(p.coupClock,(peak?180+g.capitalDominance*1.0:0)+(peak?2.3:.48+.54*stress)*pressure+panicCoupSurge+Math.max(0,riot-35)/2.1);
}
