import balance from '../../data/balance/v4_balance.json';
import { readyForUprising } from './phaseAndEndings';
import { beginClimax } from './climaxStateMachine';
import type { BudgetPreview, BudgetSettlement, EmergencyFundingKind, EmergencyFundingOrder, EventCashLogItem, EventResourceDemand, FinanceState, V4State, V4TurnOrders, WorkforceReservation } from '../../data/schema/data_contract';
import { activeProfessionals, enrollTraining, professionals, totalMembers, trainees } from './organizationGrowth';
import { cap, count, DAY, decayForHours, MONTH, score, STAGE_HOURS, stepHours } from './simulationClock';
import { byLine, computeWorklineEffectiveness, effectiveServiceRegister, initializeServiceRegister, planWorkforce, worklines } from './workforcePlanner';
import { evaluateStances, deploymentStances } from './stanceSystem';
import { settleTags } from './contradictionEngines';
import { applyDirectives } from './cadreRoster';
import { deploymentRequests, eventCatalog, periodDemand, type EventCatalog } from './eventDeployment';
const cfg = balance.finance;
const sum = (values: number[]) => count(values.reduce((a,b) => a + count(b),0));
export const currencyBase = (s: Pick<V4State, 'nationalScale'>) => Math.max(100, count(Math.round(s.nationalScale.medianMonthlyIncome)));
export function createFinance(now = 0): FinanceState {
  return { restrictedCash:0, obligations:[], usedAuthorizations:[], nextFundingHour:{}, donationAdvance:0, carry:{}, settledThroughHour:count(now), recurringGrants:[] };
}
const debt = (f: FinanceState) => sum(f.obligations.map(o => o.amount));
/** A contribution base is a legacy modeled subscription ceiling, not proof of the entire public budget. */
export function contributionBase(s: V4State) {
  const org=s.organization, payers=totalMembers(org)-professionals(org);
  const service=effectiveServiceRegister(s);
  const roster={members:service.members,helpers:service.helpers};
  const cap=s.phase===2?(s.finance.confirmedContributors??roster):roster;
  return {members:Math.min(payers,count(cap.members)),helpers:Math.min(org.helpers,count(cap.helpers))};
}
/** No historical charges or credits: only register the existing opening bases once. */
export function initializeConsolidationRegisters(s: V4State) {
  if(s.phase!==2) return;
  initializeServiceRegister(s);
  const contributors=contributionBase(s); // validate existing cap on load as well
  if(!s.finance.confirmedContributors) s.finance.confirmedContributors=contributors;
}
// 收入向下、支出向上取整至整元，零头结转下期。六小时的小额费用亦会留账。
function accrue(f: FinanceState, key: string, amountInWage: number, wageBase: number, income = false) {
  if (!Number.isFinite(amountInWage) || amountInWage < 0) throw new RangeError('账款有误');
  const raw = amountInWage * wageBase + (f.carry[key] ?? 0);
  const n = Math.max(0, income ? Math.floor(raw + 1e-9) : Math.ceil(raw - 1e-9));
  f.carry[key] = raw - n; return count(n);
}
export function resolveStepHours(s: V4State, o: V4TurnOrders): number {
  const requested = o.transitionRequest === 'begin_climax' || o.stance === 'armed_uprising';
  return requested && s.phase === 1 && s.clock.stage === 'act3a' && readyForUprising(s)
    ? STAGE_HOURS.act3b : stepHours(s.clock);
}

function collectionRate(s: V4State) {
  // 固定工、零工与高收入认捐户分别按收入档和就业波动折算。
  const employed=cap(s.p1.employmentRate);
  const incomeMix=.55*employed+.3*.65*employed**2+.15*1.7;
  return cap(incomeMix*(.96 - .35*s.p1.fatigue/100 - .23*cap((s.p1.inflationRate??0)/100)
    - .10*Number(!!s.lastBudget?.unpaidObligations)));
}

// Opening balances govern authorization. Dues collected this period cannot reopen a donation advance.
export function fundingLimits(s: V4State): Record<EmergencyFundingKind, number> {
  const f = s.finance, org = s.organization, W = currencyBase(s);
  const contributors=contributionBase(s);
  const helperCov = 0.55 + 0.45 * cap(s.p1.peripheralCoverage / 60);
  const limit = (kind: EmergencyFundingKind, capacity = Infinity) => s.clock.elapsedHours < (f.nextFundingHour[kind] ?? 0)
    ? 0 : Math.max(0, Math.floor(Math.min(cfg.fundingCaps[kind] * W, capacity)));
  return {
    armed_expropriation: limit('armed_expropriation'),
    foreign_covert_aid: limit('foreign_covert_aid'),
    crisis_donation: limit('crisis_donation', f.donationAdvance > 0 ? 0 : W * cfg.gift * contributors.helpers * helperCov * collectionRate(s) * 2),
    wartime_voucher: limit('wartime_voucher', ['act3b','act4'].includes(s.clock.stage)
      ? Math.floor((contributors.members+professionals(org)) * cfg.voucherLimit * W) - debt(f) : 0),
  };
}

function authorizedFunding(s: V4State, orders: V4TurnOrders, limits: ReturnType<typeof fundingLimits>, errors?: string[]) {
  const ids = new Set(s.finance.usedAuthorizations), kinds = new Set<EmergencyFundingKind>();
  const accepted: EmergencyFundingOrder[] = [];
  const reject = (message: string) => {
    if (!errors) throw new Error(message);
    errors.push(message);
  };
  const entries = orders.emergencyFunding === undefined ? [] : orders.emergencyFunding;
  if (!Array.isArray(entries)) reject('筹款清单格式有误');
  else for (const a of entries) {
    if (!a || typeof a.id !== 'string' || !a.id.trim() || ids.has(a.id) || typeof a.kind !== 'string' || !Object.hasOwn(limits,a.kind) || kinds.has(a.kind)) {
      reject('筹款授权无效或重复'); continue;
    }
    if (!Number.isSafeInteger(a.amount) || a.amount <= 0 || a.amount > limits[a.kind]) {
      reject(limits[a.kind] ? '款项超过授权额度或金额无效' : '筹款尚未开放、未到期或已无额度'); continue;
    }
    ids.add(a.id); kinds.add(a.kind); accepted.push(a);
  }
  return accepted.sort((a,b) => a.kind < b.kind ? -1 : 1);
}

function fieldAllowanceWages(r: Pick<WorkforceReservation,'members'|'helpers'|'professionalStaff'>, duration: number, price: number) {
  return (r.members * cfg.memberAllowance + r.helpers * cfg.helperAllowance + r.professionalStaff * cfg.staffAllowance) * (duration / MONTH) * price;
}
function materialsWages(r: Pick<WorkforceReservation,'members'|'helpers'|'professionalStaff'>, duration: number, price: number) {
  return (r.members * cfg.memberMaterials + r.helpers * cfg.helperMaterials + r.professionalStaff * cfg.memberMaterials) * (duration / MONTH) * price;
}
function eventMobilizationWages(r: Pick<WorkforceReservation,'members'|'helpers'|'professionalStaff'>, duration: number, price: number) {
  return (r.members * cfg.eventMemberDaily + r.helpers * cfg.eventHelperDaily + r.professionalStaff * cfg.eventMemberDaily) * (duration / DAY) * price;
}
export function responseCost(d: EventResourceDemand, price: number, wageBase = 4600) {
  return d.fixedCost + Math.ceil(eventMobilizationWages(d, d.durationHours, price) * wageBase);
}
import {controlWeights} from './politicalEconomy';
import {modifiers} from './policyModifiers';
import {blockadePressure} from './internationalSystem';
import {council} from './factionDynamics';
import type {StateBudget,LineEffort} from '../../data/schema/data_contract';
function publicBudget({investmentRatio,...posted}:StateBudget){return posted}
// 用上期交货结算本期实收，新增建设必须先有拨款。粮食税仅在已售部分确认现金。
function treasury(s:V4State,months:number,W:number,party:number,work:LineEffort):StateBudget{
  const old=s.finance.stateBudget,opening=old?.cash??0,openingDebt=old?.debt??0;
  const [a,b,c]=controlWeights(s),v=s.production,q=s.p2,policy=modifiers(s);
  const net=s.strategicNetwork.serviceLevels,i=s.industryShares;
  const base=months*W*s.nationalScale.adultPopulation/10000;
  const money=(x:number)=>Math.round(Math.max(0,x)*base);
  const publicSales=(v?.public??a*.78)*net.power_cloud;
  const surplus=publicSales*.44-a*(.14+.001*i.core_heavy_energy+.05*(1-net.port_coldchain));
  const trade=net.port_coldchain*(1-blockadePressure(s)/100)*policy.trade*(1+.002*(s.international?.greatPowerRivalry??0));
  const receipts={
    dividend:money(surplus),grainSales:money(.045*net.medical_food*(s.strategicNetwork.materials?.[0].fill??1)*s.params.foodSelfSufficiency/100),
    businessTax:money(.14*(v?.private??c*.8)+.08*(v?.cooperative??b*.8)),
    trade:money(.046*trade*(1+.12*policy.autonomy)*net.payment_clearing)
  };
  const income=sum(Object.values(receipts));
  const spending={
    maintenance:money(.034+.03*(1-q.cityMaintenance/100)+.012*cap(work.city_supply_defense)),
    construction:0,defense:money(.018+.035*q.oldRemnantCounterattack/100),
    welfare:money(.036+.025*(1-s.p1.employmentRate)),experts:money(.016*policy.pay*(1-.6*(v?.skills??0))),
    party,interest:Math.round(openingDebt*months*.004),subsidy:money(-surplus),
    errors:money(.012*policy.errors*(1-(s.cyber?.digitalAuditCoverage??0)/120))
  };
  const requested=money(.066*cap(work.hub_factory_cells)+.01*policy.school+.04*(policy.grid-1));
  const room=opening+income-sum(Object.values(spending));
  spending.construction=Math.min(requested,Math.round((.65+.35*council(s))*Math.max(0,room+.026*base)));
  const expenses=sum(Object.values(spending)),netCash=opening+income-expenses;
  const principal=Math.min(openingDebt,Math.floor(.6*Math.max(0,netCash))),bonds=Math.max(0,-netCash);
  return {opening,openingDebt,cash:netCash+bonds-principal,debt:openingDebt+bonds-principal,bonds,principal,receipts,spending,
    income,expenses,investmentRatio:requested?spending.construction/requested:0};
}
function calculate(s: V4State, orders: V4TurnOrders, dt: number, catalog: EventCatalog, errors?: string[]) {
  const now = s.clock.elapsedHours, end = count(now + dt), months = dt / MONTH, W = currencyBase(s);
  const f = structuredClone(s.finance), p = s.p1, org = s.organization, g = s.params;
  if (f.settledThroughHour !== now) throw new Error('本期账目已结转或缺期');
  const plan = planWorkforce(s,orders,dt,catalog), openingCash = count(s.resources.funds), openingDebt = debt(f);
  if (count(f.restrictedCash) > openingCash) throw new Error('受限款项超过账面余额');
  const full = { ...byLine(() => 1), infrastructure:1 }, planned = computeWorklineEffectiveness(s,plan,full);
  const activity = evaluateStances(s,orders,planned), byId = new Map(plan.reservations.map(r => [r.id,r]));
  const hardship = cap((p.inflationRate ?? 0) / 100), scarcity = s.phase === 2 ? cap(1 - s.p2.cityMaintenance / 100) : cap(p.economicCrisis / 100);
  const price = 1 + cfg.pricePressure * hardship + cfg.scarcity * scarcity;
  const contributors=contributionBase(s), service=effectiveServiceRegister(s);
  if(s.phase===2 && !f.confirmedContributors) f.confirmedContributors=contributors;
  const payers=contributors.members;
  const reach = Math.sqrt(s.nationalScale.adultPopulation / balance.organization.referenceAdults);
  // 接管后征收半径随人口扩大，超过服务容量后边际回款递减，折算人数始终不超过实有人数。
  const collectible = (heads: number, reference: number) => {
    const capacity = (s.phase===1 ? reference*.37 : reference*.5) * reach;
    return heads <= capacity ? heads : Math.round(capacity * (2 * Math.sqrt(heads / capacity) - 1));
  };
  const effectivePayers = collectible(payers, 12000);
  const effectiveHelpers = collectible(contributors.helpers, 60000);
  // 接管后地方直接留用部分捐款与党费重建，账簿只计汇入中央的实收款。
  // 多地重建由各地留用部分缴款，工资高的地区按封顶缴费基数征收。
  const collection = collectionRate(s) * (s.phase === 2 ? cfg.reconstructionCollection*Math.min(1,(11000/W)**.37) : 1), limits = fundingLimits(s);
  const helperCov = 0.55 + 0.45 * cap(p.peripheralCoverage / 60);
  const reserveRatio=s.lastBudget?cashRunway(f,openingCash,now,s.lastBudget.monthlyCommitments):0;
  const remittance=s.phase===2?1/(1+Math.max(0,reserveRatio-3)**1.45*.56):1-.26*cap((reserveRatio-3.5)/2.5);
  const rawDues = accrue(f,'income.dues',months * cfg.dues * effectivePayers * collection * remittance,W,true);
  // 储备充裕时，新增认捐优先留给基层互助站。只影响当期汇入，不改旧余额。
  const priorFloor=s.lastBudget?.monthlyCommitments;
  const reserve=priorFloor?cashRunway(f,openingCash,now,priorFloor):0;
  const regionalShare=.65*cap((reserve-3.2)/2.2);
  // 高工资大区自办服务的份额随站点成熟而增加，缩短集中上缴的链条。
  const localServices=(.58+.13*cap((reserve-3)/1.5))*cap((W-9500)/4000)
    *cap((contributors.helpers-21000)/28000)*cap((reserve-2.1)/1.1);
  const localRetention=s.act===1?regionalShare*cap((contributors.helpers-30000)/30000)
    :Math.max(regionalShare*cap((contributors.helpers-18000)/22000),localServices);
  // 互助站代收的订阅款不完全依赖当期外勤，减轻疲劳对实收和可到岗人数的双重冲击。
  const renewals=collection*(1+(s.phase===1?.62:0)*cap(p.fatigue/100)*cap((contributors.helpers-10000)/20000)*cap(p.peripheralCoverage/60));
  const rawHelperGifts = accrue(f,'income.gifts',months * cfg.gift * effectiveHelpers * helperCov * Math.min(1,renewals)*(1-localRetention)*(s.phase===2?Math.sqrt(remittance):1),W,true);
  // 危机紧急认捐预支从后续党员党费与群众小额捐款中逐期冲抵。
  const recoveredDues = Math.min(rawDues, f.donationAdvance); f.donationAdvance -= recoveredDues;
  const recoveredGifts = Math.min(rawHelperGifts, f.donationAdvance); f.donationAdvance -= recoveredGifts;
  const legal = byId.get('legal_platform')!;
  const audience = cap((s.popGroups.white_collar_intelligentsia.support + s.popGroups.self_employed.support + 100) / 200);
  const activeGrants = (f.recurringGrants ?? []).filter(gr => gr.expiresAtHour === undefined || gr.expiresAtHour > now);
  const grantUnits = activeGrants.reduce((acc, gr) =>
    acc + gr.monthlyWageUnits * (Math.min(end, gr.expiresAtHour ?? end) - now) / MONTH, 0);
  const eventGrants = grantUnits > 0 ? accrue(f, 'income.grants', grantUnits, W, true) : 0;
  f.recurringGrants = activeGrants.filter(gr => gr.expiresAtHour === undefined || gr.expiresAtHour > end);
  // 公有单位按获批常设专业岗位拨付月度保供费，与党员申请人数无关。
  const publicAppropriation = s.phase===2 && s.p2.unlocked
    ? accrue(f,'income.public',months * Math.min(90*reach,activeProfessionals(org))*.35,W,true) : 0;
  if(s.phase===2&&s.p2.unlocked)f.stateBudget=treasury(s,months,W,publicAppropriation,planned);
  const income = {
    publicAppropriation,
    dues: rawDues - recoveredDues,
    helperDonations: rawHelperGifts - recoveredGifts,
    legalBusiness: 0,
    emergency: 0,
    eventGrants,
    // 已订阅刊物的团体按期续订，摊位数量有限，不随外围名册倍增。
    sympathizers: accrue(f,'income.sympathy',months * (cfg.subscriptionBase*cap(payers/300)*cap(p.partyUnity/65)
      + cfg.sympathizerMax * audience * cap(p.partyUnity / 100) * cap(p.preparedness.political_exposure / 60)),W,true),
  };
  let issued = 0, fundingHeat = 0, fundingFatigue = 0, fundingTrust = 0, fundingUnity = 0;
  for (const a of authorizedFunding(s,orders,limits,errors)) {
    const amount = a.amount;
    if (a.kind === 'wartime_voucher') {
      f.obligations.push({ id:'voucher:' + a.id, kind:'voucher', amount, dueAtHour:end + cfg.debtTermDays * DAY }); issued += amount;
    } else if (a.kind === 'crisis_donation') {
      f.donationAdvance += amount; fundingFatigue += 6;
    } else if (a.kind === 'armed_expropriation') {
      f.restrictedCash += Math.ceil(amount * .45); fundingHeat += 24; fundingTrust += 9;
    } else { fundingHeat += 10; fundingUnity += 5; }
    income.emergency += amount; f.usedAuthorizations.push(a.id); f.nextFundingHour[a.kind] = end + cfg.fundingCooldownDays * DAY;
  }
  const due: Record<string,number> = {}, paid: Record<string,number> = {}, paidRatio: Record<string,number> = {};
  const staff = activeProfessionals(org), supported = professionals(org) - staff;
  // 1. 脱产人员生活费  2. 被捕与潜伏家属补助
  due.professionalStaff = accrue(f,'staff',months * price * (org.centralActive * cfg.staff + org.local.active * cfg.localStaff),W);
  due.supportedStaff = accrue(f,'supported',months * price * supported * cfg.supported,W);
  const reliefCount = count(orders.reliefRecipients ?? 0), reliefHours = Math.min(dt,count(orders.reliefHours ?? dt));
  if (reliefCount > s.nationalScale.adultPopulation) throw new RangeError('救济登记超出人口');
  // 罢工强制救济按占空比折算实际停工时长，且外围基数随正式党员规模封顶，避免扩员后局部罢工直接拖垮财政。
  // P2 public aid requires its own verified appropriation or an explicit organization relief order.
  // Do not construe governance postures as strike commitments charged to this ledger.
  const strikeDuty = s.phase===1 ? 0.073*activity.levels.sector_strikes + 0.09*activity.levels.general_political_strike : 0;
  const strikeBaseHeads = byId.get('economic_agitation')!.members + byId.get('hub_factory_cells')!.members + Math.min(service.helpers*.02,(service.members+professionals(org))*.30);
  // 大站可代办配送与照护。仅按急件锁定后的实际人手和当期工作强度分担。
  const stationCapacity=cap((byId.get('peripheral_mutual_aid')!.helpers-800)/700);
  const localShare=.20+.21*cap(p.peripheralCoverage/100)+(.19+.15*stationCapacity)*cap(planned.peripheral_mutual_aid);
  const obligatoryHeads = Math.ceil(strikeDuty * strikeBaseHeads*(1-localShare));
  const requestedHouseholdHours=reliefCount*reliefHours, obligatoryHouseholdHours=obligatoryHeads*dt;
  const billedHouseholdHours=Math.max(requestedHouseholdHours,obligatoryHouseholdHours);
  due.relief=accrue(f,'relief',cfg.reliefDaily*price*billedHouseholdHours/DAY,W);
  const matured = f.obligations.filter(o => o.dueAtHour <= end).sort((a,b) => a.dueAtHour - b.dueAtHour || (a.id < b.id ? -1 : 1));
  due.debtService = sum(matured.map(o => o.amount));
  // 3. 秘密据点与通联固定运维（按自然时长持续计费，随监控强度上浮）
  const billable=byLine(k=>{
    const r=byId.get(k)!;
    return balance.work.profiles[k].helperRequired?r:{...r,helpers:0};
  });
  const activeLineCount = Object.values(billable).filter(r=>r.members+r.helpers+r.professionalStaff>0).length;
  const survMult = 0.75 + 0.55 * (g.stateSurveillance / 100);
  const distribution=service.helpers*.00022 + Math.min(org.branchLeaders,Math.ceil(service.members/24))*cfg.infraPerBranch;
  due.infrastructure = accrue(f,'fixed',months * price * survMult * (cfg.infraBase + staff * cfg.infraPerStaff + activeLineCount * cfg.infraPerLine + distribution),W);
  // 4. 急件专项处置费（固定器材费 + 短期脱岗食宿误工补助）
  let emergencyResponses = 0, campaigns = 0;
  for (const req of deploymentRequests(s,orders,catalog)) {
    const r = byId.get(req.id)!;
    const scaled = periodDemand(s, req.demand, dt);
    due[req.id] = responseCost({ ...r, durationHours:r.hours, fixedCost:scaled.fixedCost },price,W);
    emergencyResponses += due[req.id];
  }
  for (const r of plan.reservations) if (r.id.startsWith('campaign:')) {
    due[r.id] = accrue(f,r.id,fieldAllowanceWages(r,r.hours,price) + materialsWages(r,r.hours,price),W);
    campaigns += due[r.id];
  }
  // 5. 各工作线：一线出勤食宿路费 + 各线器材印务与物料（合计记入 due[k]，总账只计一次）
  let fieldAllowance = 0, worklineMaterials = 0;
  const lineCosts = byLine(k => {
    const r = billable[k];
    if (r.members + r.helpers + r.professionalStaff === 0) return 0;
    // 千人以上的集中班次使用集体交通，超出部分的报销按共享座次结算。
    const excess=Math.max(0,r.helpers-1000);
    const seats=r.helpers-excess+350*Math.log1p(excess/350);
    const allow = accrue(f,'allow:' + k,fieldAllowanceWages({...r,helpers:seats},r.hours,price),W);
    const survLine = k === 'underground_network' ? (0.85 + 0.45 * g.stateSurveillance / 100) : 1;
    // 每月共享器材按常规容量计价，分班只改变使用时间，不重置边际价格。
    const K=2.5,alpha=.72,x=materialsWages({...r,helpers:seats},MONTH,1);
    const shared=K*Math.expm1(alpha*Math.log1p(x/K))/alpha;
    // 集中采购超过常备批量后，只对新增物料议价，不倒扣此前的采购额。
    const bulk=shared-.48*Math.max(0,shared-2.65);
    const mat = accrue(f,'mat:' + k,bulk*r.hours/MONTH*price * cfg.lineWeights[k] * survLine * Math.sqrt(activity.costFactor),W);
    fieldAllowance += allow;
    worklineMaterials += mat;
    return allow + mat;
  });
  Object.assign(due,lineCosts);
  // 6. 骨干与支部轮训费（脱产专职班与在职支部班分轨核算）
  const profTrainees = trainees(org, 'professional'), branchTrainees = trainees(org, 'branch');
  due.training = accrue(f,'training',months * price * (profTrainees * cfg.traineeProf + branchTrainees * cfg.traineeBranch),W);
  const expenses = {
    professionalStaff: due.professionalStaff,
    supportedStaff: due.supportedStaff,
    fieldAllowance,
    worklineMaterials,
    worklines: lineCosts,
    infrastructure: due.infrastructure,
    relief: due.relief,
    emergencyResponses,
    campaigns,
    training: due.training,
    debtService: due.debtService,
  };
  // 经营回款期末到账，不能用未开展的业务垫付其自身成本。
  let available = count(openingCash + sum(Object.values(income)) - f.restrictedCash);
  let responseCash = 0;
  for (const [key,amount] of Object.entries(due)) {
    paid[key] = Math.min(available,count(amount)); available -= paid[key];
    paidRatio[key] = amount ? paid[key] / amount : 1;
    // Cash left at the response priority, before campaigns and ordinary worklines.
    if (key === 'infrastructure' || key.startsWith('event:')) responseCash = available;
    // 未付款的服务不能把向上取整的差额变成下一期的预付余额。
    if (paid[key] < amount) {
      const ledgerKeys = key === 'professionalStaff' ? ['staff'] : key === 'supportedStaff' ? ['supported'] : key === 'infrastructure' ? ['fixed'] : worklines.includes(key as typeof worklines[number]) ? ['allow:' + key, 'mat:' + key] : [key];
      for (const lk of ledgerKeys) if ((f.carry[lk] ?? 0) < 0) f.carry[lk] *= paidRatio[key];
    }
  }
  const legalScale = (legal.members + .48 * legal.helpers) / cfg.legalScale;
  const access = cap(1 - (s.cyber?.censorshipWall ?? 0) / 140) * (p.regimeTactic === 'repression' ? .55 : 1);
  const bannedHours = Math.max(0, Math.min(legal.hours,(s.enemyOps?.publicAccountBanUntilHour ?? 0) - now));
  const businessFactor = 1 - .5 * bannedHours / legal.hours;
  const turnover=cfg.legalMax*(.55+.45*Math.sqrt(legalScale/4))*(.58+.42*cap(legalScale/6));
  income.legalBusiness = accrue(f,'income.legal',businessFactor * turnover * -Math.expm1(-legalScale) * access * legal.hours / MONTH * Math.min(paidRatio.legal_platform,paidRatio.infrastructure),W,true);
  let repayments = paid.debtService;
  let principalRepaid=0;
  for (const claim of matured) {
    const payment = Math.min(claim.amount,repayments);
    if(claim.kind==='voucher')principalRepaid+=payment;
    claim.amount -= payment; repayments -= payment;
  }
  f.obligations = f.obligations.filter(c => c.amount > 0);
  const arrears = (due.professionalStaff - paid.professionalStaff) + (due.supportedStaff - paid.supportedStaff) + (due.relief - paid.relief);
  if (arrears) f.obligations.push({ id:'arrears:' + end, amount:arrears, dueAtHour:end, kind:'arrears' });
  const payableTotal = sum(Object.values(due)), plannedPayment = sum(Object.values(paid)), unpaidObligations = arrears + due.debtService - paid.debtService;
  const lostServices = payableTotal - plannedPayment - unpaidObligations;
  const warnings: string[] = [...(errors ?? [])];
  if(localRetention>0)warnings.push('自由储备充足，本期部分新增认捐由基层互助站留用，账面仅列实收。');
  if (arrears) warnings.push('脱产生活费、家属补助或救济款未能付清，未结欠款已转入下期账簿。');
  if (lostServices) warnings.push('经费吃紧，部分工作线物料、出勤报销或专项任务无法足额落实。');
  if (due.debtService > paid.debtService) warnings.push('到期互助承兑凭单或欠账仍未兑付。');
  if (plan.shortfalls.length) warnings.push('机动人手不足，部分任务只能缺员进行。');
  const projectedClosingCash = count(available + f.restrictedCash + income.legalBusiness);
  const periodDays = dt >= DAY ? Math.round(dt / DAY) : 0;
  const monthlyStipendPerStaff = staff > 0 && months > 0
    ? Math.round(due.professionalStaff / (staff * months))
    : Math.round(price * cfg.staff * W);
  const priceTierLabel = price >= 1.38 ? '危机高物价' : price >= 1.20 ? '物价通胀抬升' : price >= 1.08 ? '物价略涨' : '物价平稳';
  const upfrontIncome = income.dues + income.helperDonations + income.sympathizers + income.eventGrants + income.publicAppropriation + income.emergency;
  const meta = {
    periodDays,
    staffCount: staff,
    centralCount: org.centralActive,
    localCount: org.local.active,
    monthlyStipendPerStaff,
    profTrainees,
    branchTrainees,
    obligatoryReliefHeads: obligatoryHeads,
    priceTierLabel,
    upfrontIncome,
    deferredIncome: income.legalBusiness,
    activeGrantLabels: activeGrants.map(gr => gr.label),
    ...(s.phase===2?{
      treasury:f.stateBudget&&publicBudget(f.stateBudget),
      publicTreasuryStatus:publicAppropriation?'appropriated' as const:'unverified' as const,
      registerAccounting:{rosterMembers:totalMembers(org),rosterHelpers:org.helpers,serviceMembers:service.members,serviceHelpers:service.helpers,contributionMembers:contributors.members,contributionHelpers:contributors.helpers},
    }:{}),
    reliefAccounting:{requestedHouseholdHours,obligatoryHouseholdHours,billedHouseholdHours,paid:paid.relief},
  };
  const preview: BudgetPreview = { openingCash, income, expenses, restrictedCash:f.restrictedCash, payableTotal, plannedPayment, unpaidObligations,
    principalRepaid, openingRestricted:s.finance.restrictedCash,
    operatingNet:projectedClosingCash-openingCash-income.emergency+principalRepaid,
    monthlyCommitments:Math.ceil((due.professionalStaff+due.supportedStaff+due.infrastructure+due.training+due.relief)/months),
    runwayMonths:cashRunway(s.finance,openingCash,now,Math.ceil((due.professionalStaff+due.supportedStaff+due.infrastructure+due.training+due.relief)/months)),
    projectedClosingCash, warnings, fundingLimits:limits, spendableCash:openingCash - s.finance.restrictedCash,
    projectedSpendableCash:available + income.legalBusiness, meta, ...(errors?.length ? { previewErrors:errors } : {}) };
  // Full-period household equivalents. Mandatory strike coverage earns no voluntary bonus.
  const deliveredReliefHouseholds = Math.max(0, reliefCount * reliefHours / dt - obligatoryHeads) * paidRatio.relief;
  const pendingTags = (s.finance as FinanceState & { _pendingTagCashLogs?: EventCashLogItem[] })._pendingTagCashLogs ?? [];
  const bill: BudgetSettlement = { ...preview, deliveredReliefHouseholds, startsAtHour:now, endsAtHour:end, paidRatio,paid,due,openingDebt,newDebt:issued + arrears,closingDebt:debt(f),debtRepaid:paid.debtService,lostServices, eventCashLogs:[], tagCashLogs:[...pendingTags] };
  delete (f as FinanceState & { _pendingTagCashLogs?: EventCashLogItem[] })._pendingTagCashLogs;
  f.settledThroughHour = end;
  return { preview,bill,finance:f,plan,price,responseCash,fundingHeat,fundingFatigue,fundingTrust,fundingUnity };
}

export function cashRunway(f:FinanceState,cash:number,now:number,monthly:number){
  const due=sum(f.obligations.filter(x=>x.dueAtHour<=now+MONTH).map(x=>x.amount));
  return +(Math.max(0,cash-f.restrictedCash-due)/Math.max(1,monthly)).toFixed(2);
}
export function preparePeriod(s:V4State,o:V4TurnOrders,dt=resolveStepHours(s,o),catalog:EventCatalog=eventCatalog){
  initializeConsolidationRegisters(s);
  const beforeTagsCash = s.resources.funds;
  const due=settleTags(s);
  const tagDelta = s.resources.funds - beforeTagsCash;
  if (tagDelta !== 0) {
    const ext = s.finance as FinanceState & { _pendingTagCashLogs?: EventCashLogItem[] };
    ext._pendingTagCashLogs = [...(ext._pendingTagCashLogs ?? []), { title: '经费遭追缴冻结（期初生效）', choiceLabel: '延迟追缴', amount: tagDelta, source: 'tag' }];
  }
  applyDirectives(s,o);
  const audit=o.allocations?.intel_audit_discipline??s.standingOrders?.allocations.intel_audit_discipline;
  const org=s.organization;
  if(s.clock.stage!=='act3b' && audit?.members && !s.lastBudget?.unpaidObligations){
    const {preview:b,price}=calculate(s,o,dt,catalog,[]);
    const margin=(sum(Object.values(b.income))-b.income.emergency-b.payableTotal)*MONTH/dt;
    // 余粮充足时允许动用一部分上期储备办班，避免一次性急件中断培养。
    const trainingReserve=Math.max(0,(b.spendableCash??0)-2.5*b.monthlyCommitments)*.18;
    const commitment=cap(b.runwayMonths/2.2)**2*(.5+.5*cap((b.runwayMonths-2.2)/1.3));
    let seats=Math.max(0,margin+trainingReserve)*commitment/(price*currencyBase(s));
    const registered=effectiveServiceRegister(s);
    const members=registered.members+professionals(org);
    // 随登记站扩充增加导师席位，仍由工资余量和真实支书约束。
    const professionalTarget = Math.min(Math.max(3, Math.ceil(members / 125)), Math.ceil(activeProfessionals(org) * .46),
      Math.max(0, Math.ceil(members / 68) + 15 - activeProfessionals(org)));
    const intake=Math.min(Math.floor(seats/cfg.traineeProf),Math.max(0, professionalTarget - trainees(org, 'professional')));
    enrollTraining(s, 'professional', intake);
    seats-=intake*cfg.traineeProf;
    const replacements = trainees(org, 'professional');
    // 备足下一批新党员的支部席位，同时补回转入脱产班的书记。
    const horizon = s.clock.stage === 'act1' ? 2.8 : 2.1;
    const uncovered=Math.ceil(Math.max(0,(s.phase===1?totalMembers(org):registered.members)-org.branchLeaders)*horizon/balance.organization.membersPerCell)-org.branchLeaders;
    const branchTarget = Math.min(Math.max(0, uncovered + replacements), Math.ceil(org.branchLeaders * .85));
    enrollTraining(s, 'branch', Math.max(0,Math.min(Math.floor(seats/cfg.traineeBranch),branchTarget - trainees(org, 'branch'))));
  }
  return due;
}
export function normalizeFundingOrders(s: V4State, orders: V4TurnOrders): V4TurnOrders {
  const kind = orders.riskyFundraising;
  if (orders.emergencyFunding !== undefined || (kind !== 'armed_expropriation' && kind !== 'foreign_covert_aid')) return orders;
  const amount = Math.floor(fundingLimits(s)[kind] / 2);
  return amount ? { ...orders, emergencyFunding:[{ id:`legacy:${kind}:${s.clock.elapsedHours}`, kind, amount }] } : orders;
}

export function previewPeriod(state: V4State, orders: V4TurnOrders = {}, dt = resolveStepHours(state,orders), catalog: EventCatalog = eventCatalog) {
  // Quarter decisions settle month by month. Do not present an inflated single-block
  // authorization as a budget the organization can safely spend immediately.
  if(state.phase===2)dt=Math.min(dt,MONTH);
  const draft = structuredClone(state), errors: string[] = [];
  const safe = normalizeFundingOrders(draft,orders);
  if (draft.clock.stage === 'act3a' && safe.climaxOrders?.length && resolveStepHours(draft,safe) === STAGE_HOURS.act3b) beginClimax(draft,true);
  preparePeriod(draft,safe,dt,catalog);
  const result = calculate(draft,safe,dt,catalog,errors);
  const activity = commitBudget(draft,safe,dt,result);
  return { preview:result.preview, bill:result.bill, plan:result.plan, ...activity, draft, price:result.price, responseCash:result.responseCash };
}
export function computeBudgetPreview(state:V4State,orders:V4TurnOrders={},dt=resolveStepHours(state,orders),catalog:EventCatalog=eventCatalog):BudgetPreview {
  return previewPeriod(state,orders,dt,catalog).preview;
}
export function settleBudget(s: V4State, orders: V4TurnOrders = {}, dt = resolveStepHours(s,orders), catalog: EventCatalog = eventCatalog): BudgetSettlement {
  const result = calculate(s,orders,dt,catalog);
  commitBudget(s,orders,dt,result);
  return structuredClone(result.bill);
}
function commitBudget(s: V4State, orders: V4TurnOrders, dt: number, result: ReturnType<typeof calculate>) {
  const { bill,preview,finance,plan,fundingHeat,fundingFatigue,fundingTrust,fundingUnity } = result;
  const openingRestricted = s.finance.restrictedCash;
  initializeServiceRegister(s);
  s.finance = finance; s.lastBudget = bill; s.workforcePlan = plan; s.standingOrders = structuredClone(plan.standing);
  s.resources.funds = bill.projectedClosingCash;
  const p = s.p1, m = dt / MONTH, W = currencyBase(s);
  p.policeStingMeter = score(p.policeStingMeter + fundingHeat);
  const staffGap = Math.max(1 - bill.paidRatio.professionalStaff, 1 - (bill.paidRatio.supportedStaff ?? 1));
  p.partyUnity = score(p.partyUnity - fundingUnity - 6 * m * staffGap);
  p.partyPurity = score(p.partyPurity - fundingTrust);
  p.fatigue = score(p.fatigue + fundingFatigue + 10 * m * (1 - bill.paidRatio.relief));
  p.undergroundResilience = score(p.undergroundResilience - 6 * m * (1 - bill.paidRatio.infrastructure));
  p.legalBaggage = score(p.legalBaggage + bill.income.legalBusiness / (W * 3));
  const activity = fundedActivity(s,orders);
  // Only previously frozen balances can clear at period end. No new income is created.
  const review = cap(activity.work.intel_audit_discipline), backup = cap(activity.work.underground_network);
  if (openingRestricted > 0 && p.policeStingMeter < 65 && review > 0 && backup > 0) {
    // 按未解冻余额衰减，分币尾差随余额结转，避免每个六小时班次都向上解冻一元。
    const retention = decayForHours(1 - (.08 + .09 * (review + backup)), dt);
    const frozen = (openingRestricted + (finance.carry.frozen ?? 0)) * retention;
    const remaining = Math.round(frozen);
    finance.carry.frozen = remaining ? frozen - remaining : 0;
    finance.restrictedCash -= openingRestricted - remaining;
    preview.restrictedCash = bill.restrictedCash = finance.restrictedCash;
    preview.projectedSpendableCash = bill.projectedSpendableCash = bill.projectedClosingCash - finance.restrictedCash;
  }
  return activity;
}

// 结算后供各条工作线共同使用，协调损耗只施加一次。
export function fundedActivity(s: V4State, orders: V4TurnOrders) {
  const plan = s.workforcePlan, bill = s.lastBudget;
  if (!plan || !bill || plan.startsAtHour !== s.clock.elapsedHours || bill.startsAtHour !== plan.startsAtHour || bill.endsAtHour !== plan.startsAtHour + plan.hours) throw new Error('当期排班或付款账缺失');
  const effective = computeWorklineEffectiveness(s,plan,bill.paidRatio);
  const stances = evaluateStances(s,orders,effective);
  const work = byLine(k => effective[k] * stances.coordination);
  return { work,stances,effective,stancePlan:deploymentStances(s,orders,effective) };
}
