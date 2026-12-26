// ============================================================================
// 火种终端 (ISKRA-OS) 前后端与数据表共享契约 (Single Source of Truth)
// 严格遵循：后台全数值精密演变 + 前台定性文字翻译（含失真与延迟）+ 绝不锁死选项
// ============================================================================

export type CountryArchetypeId =
  | 'financial_hegemon'
  | 'welfare_industrial'
  | 'emerging_bureaucratic'
  | 'middle_income_semi_periphery'
  | 'rentier_theocracy'
  | 'dependent_comprador'
  | 'sanctioned_fortress';

export type ClassCategoryId =
  | 'bourgeoisie'
  | 'petty_bourgeoisie'
  | 'proletariat'
  | 'feudal_remnants';

export type OccupationCategoryId =
  | 'workers'
  | 'farmers'
  | 'small_business'
  | 'white_collar'
  | 'military_police'
  | 'capitalists_bureaucrats'
  | 'traditional_clergy';

export type PopGroupId =
  | 'finance_comprador_capital'
  | 'domestic_industrial_capital'
  | 'top_bureaucrats'
  | 'senior_officers'
  | 'rural_big_farmers'
  | 'small_employers'
  | 'self_employed'
  | 'middle_small_farmers'
  | 'white_collar_intelligentsia'
  | 'hub_industrial_workers'
  | 'labor_aristocracy'
  | 'gig_service_migrant_workers'
  | 'rank_file_soldiers_aux'
  | 'rural_poor_laborers'
  | 'landlords_clergy_clans';

// 最终锁定的6组意识形态（预留扩展接口）
export type IdeologyId =
  | 'socialist'        // 社会主义/阶级独立意识
  | 'bourgeois'        // 资产阶级主流意识（私有制神圣、选举换人、福利幻想）
  | 'petty_bourgeois'  // 小资产阶级意识（含冷漠利己、中产幻觉、温和改良）
  | 'nationalist'      // 民族意识（强国偏排外沙文，弱国可反外资但易被本国富人带偏）
  | 'anarchist'        // 无政府/破坏想法（排斥组织与纪律，盲目打砸泄愤）
  | 'feudal_religious';// 封建传统（宗法等级与宗教信仰合一，按国情权重变化）

export type IndustryId =
  | 'primary_agri_mining'
  | 'core_heavy_energy'
  | 'general_mfg_construction'
  | 'vital_hubs_grid_port_net'
  | 'virtual_finance_realestate'
  | 'services_public_security';

export type WorklineId =
  | 'political_exposure'
  | 'economic_agitation'
  | 'underground_network'
  | 'legal_platform'
  | 'hub_factory_cells'
  | 'rural_outreach'
  | 'military_infiltration'
  | 'peripheral_mutual_aid'
  | 'intel_audit_discipline'
  | 'interparty_diplomacy'
  | 'specialist_oversight' // Phase 2 解锁
  | 'city_supply_defense'; // Phase 2 解锁

export type FundraisingMethod =
  | 'mass_dues'
  | 'sympathizer_bequest'
  | 'armed_expropriation'
  | 'legal_front_business'
  | 'foreign_covert_aid';

export type StruggleStance =
  | 'clandestine_buildup'
  | 'legal_public_agitation'
  | 'sector_strikes'
  | 'general_political_strike'
  | 'armed_uprising'
  | 'strategic_retreat';

export type PurgeAction =
  | 'none'
  | 'frontline_probation'
  | 'grassroots_review'
  | 'top_down_cleanse';

export type PartyRuleMode = 'formal_centralism' | 'factional_autonomy';

export type ExternalFactionId =
  | 'hard_right_oligarchs'
  | 'establishment_liberals'
  | 'centrist_reformists'
  | 'petty_left_democrats'
  | 'street_anarchists'
  | 'church_clan_network';

export type RelationMode = 'hostile' | 'independent' | 'tactical_alliance' | 'unprincipled_merger';

export type GameAct = 1 | 2 | 3 | 4;
export type GamePhase = 1 | 2;

export type EndingId =
  | 'total_victory'        // 彻底胜利（打赢并熬过二阶段巩固期）
  | 'coopted_pseudo_win'   // 妥协分赃/伪胜利（被温和派或旧精英招安收编）
  | 'adventurist_defeat'   // 盲动败亡（条件未熟强行发动被粉碎）
  | 'missed_window_coup'   // 错失窗口/政变清场（拖延犹豫或打砸失控逼出戒严政变）
  | 'internal_collapse'    // 内讧泄密瓦解（纯洁/团结崩塌，提前败露）
  | 'post_takeover_restoration'; // 接管后崩溃复辟（二阶段断供、专家叛变、腐化或农商反水）

export type ContradictionEngineId =
  | 'regime_carrot_stick'
  | 'spontaneity_consciousness_fatigue'
  | 'petty_wave_party_purity'
  | 'international_hegemony_crisis'
  | 'base_religion_experts_rot'
  | 'fundraising_blowback';

import type editorialIssues from '../narrative/editorial_issues.json';
export type EditorialTopicId = keyof typeof editorialIssues.topics;
export type EditorialStage = 'p1' | 'uprising' | 'p2';
export type EditorialKind = 'exposure' | 'theory' | 'wartime_extra' | 'construction' | 'supervision';
export interface EditorialTopicMeta { stage: EditorialStage; kind: EditorialKind }
export interface EditorialDraftView {
  id: EditorialTopicId;
  stage: EditorialStage;
  kind: EditorialKind;
  eraLabel: string;
  situationTag: string;
  name: string;
  targetCounter: string;
  dynamicHint: string;
  headline: string;
  subhead: string;
  leadBody: string;
  regimeCounterSpin: string;
  recommended: boolean;
  recentlyPublished: boolean;
  inPrimarySlate: boolean;
}

export type CyberOpId =
  | 'passive_opsec'
  | 'osint_doxx_oligarchs'
  | 'mesh_offline_deploy'
  | 'counter_astroturf'
  | 'financial_anonymize'
  | 'scada_audit';

export type ModernLifelineId =
  | 'power_cloud'
  | 'payment_clearing'
  | 'port_coldchain'
  | 'gig_delivery'
  | 'housing_rent'
  | 'medical_food';

export interface CyberWarfareState {
  scadaSovereignty?:number; clearingAutonomy?:number; counterDisinfoResilience?:number; digitalAuditCoverage?:number;
  auditQueue?:number; testedPipeline?:number;
  surveillanceHeat: number; // 0..100 大数据画像/基站/资金风控告警热度
  censorshipWall: number;   // 0..100 公域封杀与算法限流墙厚度
  meshResilience: number;   // 0..100 蓝牙Mesh/P2P离线网与端到端加密通道韧性
  opsecHygiene: number;     // 0..100 全党数字反侦察纪律（无实名账本/冷签名/防社工）
  botNoise: number;         // 0..100 资本水军矩阵与娱乐热搜洗地噪声
}

export interface LifelineNodeState {
  id: ModernLifelineId;
  name: string;
  stability: number;        // 0..100 当前平稳度（一阶段低=社会痛点爆发；二阶段低=城市濒临瘫痪）
  workerLeverage: number;   // 0..100 我方在该现代命脉中的组织渗透与停摆筹码
  oligarchStrikeRisk: number; // 0..100 资本外逃/断供/远程锁死/停摆反制威胁
}

export interface ChronicleEntry {
  turn: number;
  act: GameAct;
  tag: 'crisis' | 'exposure' | 'cyber' | 'cadre' | 'uprising' | 'consolidation';
  text: string;
}

export type RegionHubStatus =
  | 'regime_held'
  | 'contested'
  | 'strike_paralyzed'
  | 'committee_controlled';

export type RegionRoleTag =
  | 'capital_admin'
  | 'port_logistics'
  | 'heavy_energy'
  | 'rural_granary'
  | 'suburban_gig'
  | 'garrison_rail';

export interface RegionNodeState {
  id: string;
  name: string;
  role: RegionRoleTag;
  description: string;
  workerOrg: number;      // 0..100 基层支部与工团扎根度（后台）
  unrest: number;         // 0..100 动荡与抗争烈度（后台）
  regimeControl: number;  // 0..100 旧政权治安与戒严控制度（后台）
  hubStatus: RegionHubStatus;
  supplyHealth: number;   // 0..100 Phase 2 区域保供健康度
}

export type CadreStatus = 'active' | 'hiding' | 'arrested' | 'expelled' | 'defected';

export interface CadreProfile {
  id: string;
  codename: string;
  title: string;
  background: string;
  specialty: WorklineId;
  secondarySpecialty?: WorklineId;
  ideologyLean: 'orthodox' | 'mass_organizer' | 'militant_underground' | 'intellectual_critic';
  competence: number;     // 40..98（后台）
  loyalty: number;        // 20..100（后台）
  exposureHeat: number;   // 0..100 暴露热度（过高易遭抓捕或被迫转入深度潜伏）
  corruptionDrift: number;// 0..100 Phase 2 特权腐化倾向
  status: CadreStatus;
  assignedWorkline: WorklineId | null;
  bioNote: string;
}

export interface InternationalState {
  shock?: 'normal'|'demand'|'supply'|'credit';
  shockUntil?: number;
  shockStrength?: number;
  globalCapitalCycle: number; // -50(深度衰退)..+50(短暂繁荣)
  hegemonPressure: number;    // 0..100 外部霸权金融/制裁/干涉压力
  foreignLaborWave: number;   // 0..100 国际无产阶级声援浪潮
  greatPowerRivalry: number;  // 0..100 帝国主义列强内部撕咬程度（高则可利用“强盗互斗”换喘息）
}

export interface EditorialIssueRecord {
  turn: number;
  issueNumber: number;
  topicId: EditorialTopicId;
  headline: string;
  subhead: string;
  leadBody: string;
  regimeCounterSpin: string;
  impactNote: string;
}

export interface CadreDirective {
  cadreId: string;
  action: 'protect_hide' | 'return_duty' | 'internal_audit' | 'expel_cadre';
}

// ----------------------------------------------------------------------------
// 国家模板与人口静态配置
// ----------------------------------------------------------------------------
export interface PopGroupMeta {
  id: PopGroupId;
  name: string;
  classCategory: ClassCategoryId;
  occupationCategory: OccupationCategoryId;
  chokeWeight: number; // 0.1 - 3.5，枢纽命脉工人极高
  description: string;
}

export interface PopGroupState {
  id: PopGroupId;
  popShare: number; // 0..1，全表加总为1
  support: number;  // -100..+100（后台隐藏）
  ideology: Record<IdeologyId, number>; // 各项 0..100，加总 100
}

export interface NationalParameters {
  creditorDebtorIndex: number; // G1: -100(深债附庸) .. +100(资本输出债权国)
  foreignPenetration: number;  // G2: 0..100 外资命脉渗透度
  monopolyConcentration: number; // G3: 0..100 国内企业与银行集中度（前难打、后易接管）
  imperialStatus: number;      // G4: -100(被压迫附庸) .. +100(帝国霸主，决定民族意识方向)
  laborAristocracyPool: number;// G5: 0..100 超额利润收买池
  capitalDominance: number;    // G6: 0..100 首都对全国支配度
  stateSurveillance: number;   // G7: 0..100 国家监控与镇压完整度
  externalInterventionRisk: number; // G8: 0..100 外部干预/禁运/抽资风险
  ethnicRegionalCleavage: number;   // G9: 0..100 族群/移民/地区裂痕
  educationDiscipline: number; // G10: 0..100 全民文教与大工业纪律
  foodSelfSufficiency: number; // 粮食自给率 0..100
}

export interface CountryTemplate {
  nationalDemographics: import('../../src/engine/nationalProfile').NationalDemographics;
  industryResources: import('../../src/engine/nationalProfile').IndustryResource[];
  id: CountryArchetypeId;
  codeName: string;       // 架空国名
  archetypeLabel: string; // 7类现代国家类型名
  mvpRecommended?: boolean;
  difficultyNote: string; // 轻度难度提示 + 主导策略方向
  briefing: string;       // 开局讽刺简报
  industryShares: Record<IndustryId, number>; // 总和100
  params: NationalParameters;
  initialPop: Record<PopGroupId, {
    popShare: number;
    support: number;
    ideology: Record<IdeologyId, number>;
  }>;
  initialMacro: {
    economicCrisis: number;
    wageShare: number;         // Goodwin u (0.25..0.75)
    employmentRate: number;    // Goodwin v (0.55..0.96)
    capitalOutputRatio: number;// Marx σ (1.8..4.5)
    profitRate: number;        // r = (1 - u) / σ
    debtStress: number;        // 0..100 Minsky金融脆弱度
    internationalTurmoil: number;
    internationalProletariatSupport: number;
    spontaneity: number;
    consciousness: number;
    fatigue: number;
    soldierAlienation: number;
    officerLoyalty: number;
    bourgeoisChaos: number;
    rivalPartyChaos: number;
    enemyPanicUnity: number;
  };
  initialResources: PlayerResources;
}

// ----------------------------------------------------------------------------
// 4项硬资源与玩家单回合指令
// ----------------------------------------------------------------------------
export interface PlayerResources {
  cadres: number;  // 核心骨干（坐镇统筹，决定工作线上限与保密/效率上限，不派去一线跑腿）
  members: number; // 正式党员（派去执行具体任务的主力）
  helpers: number; // 外围帮手（非党热心人，公开杂活与风险缓冲）
  funds: number;   // 经费
}

export interface WorklineAllocation {
  cadreAssigned: boolean; // 是否安排1名核心骨干坐镇该线
  members: number;
  helpers: number;
  funds?: number; // 仅旧指令使用，自动预算不读取此值
  localStaff?: number;
  hours?: number;
}

export interface TurnOrders {
  allocations: Record<WorklineId, WorklineAllocation>;
  primaryFundraising?: FundraisingMethod;
  riskyFundraising?: FundraisingMethod | null; // 可同时开启一项高风险筹款（如武装强征/外部暗援）
  stance: StruggleStance;
  partyRuleMode: PartyRuleMode;
  purgeAction: PurgeAction;
  factionRelations: Record<ExternalFactionId, RelationMode>;
  eventChoices: Record<string, string>; // eventId -> choiceId（本回合对右侧待办急件的拍板）
  // v2/v3 深度指令（全部可选向后兼容）
  priorityRegionId?: string | null;
  cadreAssignments?: Partial<Record<WorklineId, string | null>>;
  editorialTopic?: EditorialTopicId;
  editorialChannel?: PressChannelId;
  cadreDirectives?: CadreDirective[];
  cyberOp?: CyberOpId;
  priorityLifelineId?: ModernLifelineId | null;
}

// ----------------------------------------------------------------------------
// 后台完整隐藏状态（严禁在游戏进行中直接向前端暴露精确数值！）
// ----------------------------------------------------------------------------
export interface DelayedTag {
  id: string;
  label: string;
  turnsRemaining: number;
  sourceTurn: number;
  payloadType:
    | 'police_sting'
    | 'frozen_dirty_money'
    | 'foreign_agent_scandal'
    | 'insider_leak'
    | 'small_owner_panic'
    | 'reformist_trap_backfire'
    | 'expert_sabotage'
    | 'grain_hoarding';
  severity: number; // 1..100
}

export interface Phase1State {
  // 马克思主义政治经济学宏观状态（Goodwin + 利润率趋向下降 + Minsky债务危机 + v2通胀/外逃/财政）
  wageShare: number;          // u (0.20..0.85)
  employmentRate: number;     // v (0.40..0.98)
  capitalOutputRatio: number; // σ (1.5..6.0)
  profitRate: number;         // r = (1 - u) / σ
  debtStress: number;         // 0..100
  economicCrisis: number;     // E1: 0..100
  inflationRate?: number;     // 0..100 物价与房租通胀压力
  capitalFlight?: number;     // 0..100 跨国与本土资本外逃烈度
  fiscalDeficit?: number;     // 0..100 旧政府财政赤字（过高时无力收买工人贵族与按时发兵饷）

  // 群众状态
  spontaneity: number;        // P1: 0..100 群众自发性
  consciousness: number;      // P2: 0..100 群众自觉性
  fatigue: number;            // P3: 0..100 群众疲惫度（拔河机制）
  systemIllusion: number;     // S6: 0..100 对现体制/温和派的改良幻想

  // 军警与敌对阵营
  soldierAlienation: number;  // S5a: 0..100 基层士兵/辅警离心度（拒开枪≠听指挥）
  officerLoyalty: number;     // S5b: 0..100 高层军官忠诚度
  bourgeoisChaos: number;     // E2: 0..100 资产阶级混乱度
  rivalPartyChaos: number;    // E3: 0..100 敌对政党混乱度
  enemyPanicUnity: number;    // E4: 0..100 敌方恐慌抱团度
  regimeTactic: 'repression' | 'pseudo_reform' | 'divide_hate' | 'wait_and_trap';
  coupClock: number;          // 0..100 错失窗口/戒严政变倒计时压力

  // 国际环境
  internationalTurmoil: number;            // 0..100 国际混乱度（双面）
  internationalProletariatSupport: number; // 0..100 国际无产阶级支持率（慢变、高精神权重）

  // 己方政党与组织
  partyPurity: number;        // O1: 0..100 党内纯洁度（纯正面）
  partyUnity: number;         // O2: 0..100 党内团结度（纯正面）
  partyRuleMode: PartyRuleMode;
  peripheralCoverage: number; // O4: 0..100 外围非党组织覆盖率
  legalPresence: number;      // O5a: 0..100 合法公域阵地
  undergroundResilience: number; // O5b: 0..100 地下备份存活率
  legalBaggage: number;       // 0..100 合法包袱（摊子越肥、越怕封号抓人没收钱）
  intelAccuracy: number;      // 0..100 情报真实度（决定前台汇报是否失真/吹牛/延迟）
  rhetoricHypocrisy: number;  // 0..100 “口号最响行动最软”免疫惩罚累计
  policeStingMeter: number;   // 0..100 警方“放长线钓大鱼”收网蓄力

  // 外部独立势力势力值与关系
  factionStrength: Record<ExternalFactionId, number>;
  factionRelations: Record<ExternalFactionId, RelationMode>;

  // 第一阶段自动计算衍生结果
  effectiveOrgPower: number;  // X1: 0..100 真正能调动的组织力
  undisciplinedRiotRisk: number; // X2: 0..100 无纪律与乱打砸风险
  leakBetrayalRisk: number;   // X4: 0..100 泄密与背叛风险

  // 累积事前布局准备度（用于事件不锁死选项的动态验卷）
  preparedness: Record<WorklineId, number>; // 0..100 每条工作线的近期熟练与基础设施沉淀
}

// 第二阶段变量：夺权成功后才解锁
export interface Phase2State {
  unlocked: boolean;
  takeoverTurn: number | null;
  consolidationTurnsSurvived: number;
  consolidationTargetTurns: number; // 例如熬过 8 回合算彻底胜利
  specialistUsability: number;      // X3: 0..100 技术专家可用度
  specialistSabotageRisk: number;   // X3b: 0..100 技术专家怠工/叛变风险
  cityMaintenance: number;          // X5: 0..100 城市基础维持率（水电粮医交通支付）
  oldRemnantCounterattack: number;  // 0..100 旧势力残余反扑（资金、关系网、境外靠山、富农囤粮）
  cadreCorruption: number;          // 0..100 干部特权腐化度
  postWinRelaxation: number;        // 0..100 “想舒口气”的松懈心态
  newLaborDiscipline: number;       // 0..100 新劳动纪律
  breathingRoomUsed: number;        // 喘息退让次数/空间
}

export interface TurnHistoryPoint {
  turn: number;
  act: GameAct;
  phase: GamePhase;
  economicCrisis: number;
  profitRate: number;
  spontaneity: number;
  consciousness: number;
  fatigue: number;
  partyPurity: number;
  partyUnity: number;
  effectiveOrgPower: number;
  undisciplinedRiotRisk: number;
  leakBetrayalRisk: number;
  enemyPanicUnity: number;
  internationalProletariatSupport: number;
  cityMaintenance: number; // Phase 1 时为 null/0，Phase 2 启用
  socialistAvg: number;
  keyEventTitles: string[];
}

export interface DelayedReportBuffer {
  deliverOnTurn: number;
  report: IntelReportItem;
}

export interface SimulationState {
  dispatchFairness?: Partial<Record<DispatchTrack, {
    deficit: Record<'A'|'I'|'S'|'M'|'G',number>;
    age: Record<'A'|'I'|'S'|'M'|'G',number>;
    recent: string[][];
  }>>;
  demographics?: import('../../src/engine/demographics').Demographics;
  cooptedPoints?: number; // 跨回合累计的招安让步，旧存档按零处理
  lostContactCount?: number; // 已确认失联的联络点，独立于主观情报
  seed: number;
  rngState: number;
  turn: number;
  act: GameAct;
  phase: GamePhase;
  countryId: CountryArchetypeId;
  countryName: string;
  archetypeLabel: string;
  params: NationalParameters;
  industryShares: Record<IndustryId, number>;
  popGroups: Record<PopGroupId, PopGroupState>;
  resources: PlayerResources;
  p1: Phase1State;
  p2: Phase2State;
  lastStance: StruggleStance;
  lastFundraising: FundraisingMethod;
  delayedTags: DelayedTag[];
  activeEventIds: string[];
  triggeredEventHistory: Record<string, number>; // eventId -> last triggered turn
  recentResolvedLogs: ResolvedEventRecord[];
  reportHistory: IntelReportItem[];
  delayedReportQueue: DelayedReportBuffer[];
  history: TurnHistoryPoint[];
  ending: PostGameDebrief | null;
  // v2/v3 深度系统状态
  regions?: RegionNodeState[];
  priorityRegionId?: string | null;
  cadreRoster?: CadreProfile[];
  international?: InternationalState;
  storyFlags?: Record<string, number | boolean | string>;
  editorialHistory?: EditorialIssueRecord[];
  lastEditorialTopic?: EditorialTopicId;
  lastEditorialChannel?: PressChannelId;
  cyber?: CyberWarfareState;
  lastCyberOp?: CyberOpId;
  lifelines?: Record<ModernLifelineId, LifelineNodeState>;
  priorityLifelineId?: ModernLifelineId | null;
  chronicle?: ChronicleEntry[];
}

// ----------------------------------------------------------------------------
// 事件总表结构（由 data/events/events_master.csv 自动编译生成）
// ----------------------------------------------------------------------------
export interface EventTriggerCondition {
  metric: string;      // 如 'economicCrisis', 'undisciplinedRiotRisk', 'legalBaggage', 'turn'
  op: '>=' | '<=' | '>' | '<' | '==';
  value: number;
}

export interface EventOutcomeRule {
  // 事前准备评估维度（不锁死按钮！只决定点下去之后走“准备充分”还是“裸奔翻车”分支）
  checkWorkline?: WorklineId;
  checkMetric?: string;
  threshold?: number;
  successNarrative: string;
  failureNarrative: string;
  successEffects: Record<string, number>; // 变量增量表
  failureEffects: Record<string, number>;
  plantTagOnFail?: DelayedTag['payloadType'];
  plantTagOnSuccess?: DelayedTag['payloadType'];
  setFlagsOnSuccess?: Record<string, number | boolean | string>;
  setFlagsOnFail?: Record<string, number | boolean | string>;
}

export interface EventChoiceDef {
  id: string;          // 'A' | 'B' | 'C'
  label: string;       // 按钮标题（简洁有力）
  stanceHint: string;  // 政治立场/风险风格提示（不给精确数字）
  rule: EventOutcomeRule;
}

export interface CompiledEventDef {
  id: string;
  title: string;
  phase: GamePhase;
  minAct: GameAct;
  maxAct: GameAct;
  engine: ContradictionEngineId;
  category: string;
  cooldownTurns: number;
  weight: number;
  summary: string;       // 讽刺现实的急件正文
  sourceSender: string;  // 加密频道发件代号
  triggers: EventTriggerCondition[];
  countryFilter?: CountryArchetypeId[]; // 若存在则仅在指定国家触发
  requireFlags?: string[];              // 跨回合剧情链前置旗标（支持 "flag" 或 "!flag"）
  choices: EventChoiceDef[];
}

export interface ResolvedEventRecord {
  turn: number;
  eventId: string;
  title: string;
  choiceId: string;
  choiceLabel: string;
  outcomeGrade: 'prepared_win' | 'partial_tradeoff' | 'unprepared_backfire' | 'declined';
  narrative: string;
}

// ----------------------------------------------------------------------------
// 前台可见视图（严格隔离！绝不向活局前台泄漏后台百分比数字）
// ----------------------------------------------------------------------------
export interface IntelReportItem {
  id: string;
  turn: number;
  channel: 'grassroots' | 'hard_ledger' | 'public_news' | 'security_alert' | 'international' | 'event_outcome';
  sender: string;
  title: string;
  body: string;
  reliabilityNote: string; // 如 “实地复核” / “线人可能偏乐观” / “延迟2回合送达” / “公开可验硬账”
  severity: 'info' | 'warn' | 'critical' | 'positive';
}

export interface QualitativeDossierEntry {
  id: string;
  name: string;
  tierLabel: string;       // 定性档位，如 “冰冷敌视 / 观望摇摆 / 暗流涌动 / 坚定靠拢”
  moodLevel: 1 | 2 | 3 | 4 | 5; // 仅用于色条档位指示，绝非精确百分比
  dominantIdeologyLabel: string;
  narrativeNote: string;
  freshnessNote: string;
}

export interface QualitativeStatusLamp {
  group?: 'masses'|'economy'|'regime'|'party'|'international'|'consolidation'|'climax';
  trend?: 'up'|'down'|'flat';
  key: string;
  label: string;
  tierText: string;
  tone: 'calm' | 'amber' | 'danger' | 'bright';
  briefNote: string;
}

export interface ActiveEventCardView {
  track?: DispatchTrack; trackLabel?: string; isPoliticalStance?: boolean;
  id: string;
  title: string;
  engineLabel: string;
  sender: string;
  summary: string;
  choices: Array<{
    id: string;
    label: string;
    stanceHint: string;
    prepAssessment: string; // 定性准备提示（绝不禁用按钮！）
    prepSourceLabel?: string;
    hasCashReward?: boolean;
    hasCashPenalty?: boolean;
  }>;
}

export interface QualitativeLifelineView {
  id: ModernLifelineId;
  name: string;
  stabilityTier: string;
  stabilityTone: 'calm' | 'amber' | 'danger' | 'bright';
  leverageTier: string;
  sabotageTier: string;
  briefNote: string;
}

export interface EndingPredicateMatch {
  id: string;
  factor: string;
  actual: number;
  threshold: number;
  explanation: string;
}

export interface PostGameDebrief {
  endingId: EndingId;
  title: string;
  subtitle: string;
  epilogue: string;
  turnsPlayed: number;
  finalAct: GameAct;
  finalPhase: GamePhase;
  matchedPredicates?: EndingPredicateMatch[];
  causalAutopsy: Array<{
    factor: string;
    verdict: 'decisive_asset' | 'fatal_drag' | 'turning_point';
    explanation: string;
  }>;
  declassifiedMetrics: {
    economicCrisis: number;
    profitRate: number;
    spontaneity: number;
    consciousness: number;
    fatigue: number;
    partyPurity: number;
    partyUnity: number;
    effectiveOrgPower: number;
    undisciplinedRiotRisk: number;
    leakBetrayalRisk: number;
    internationalProletariatSupport: number;
    cityMaintenance: number | null;
    specialistUsability: number | null;
    cadreCorruption: number | null;
  };
  history: TurnHistoryPoint[];
  chronicle?: ChronicleEntry[];
}

export interface QualitativeRegionView {
  id: string;
  name: string;
  roleLabel: string;
  description: string;
  statusLabel: string;
  hubStatus: RegionHubStatus;
  orgTier: string;
  unrestTier: string;
  regimeTier: string;
  supplyTier?: string; // 仅 Phase 2 显示
}

export interface QualitativeCadreView {
  specialty: WorklineId;
  secondarySpecialty?: WorklineId;
  specialtyLabel: string;
  leanLabel?: string;
  secondarySpecialtyLabel?: string;
  id: string;
  codename: string;
  title: string;
  background: string;

  status: CadreStatus;
  statusLabel: string;
  isReserve?: boolean;
  assignedWorkline: WorklineId | null;
  competenceTier: string;
  loyaltyTier: string;
  heatTier: string;
  heatTone: 'calm' | 'amber' | 'danger';
  corruptionTier?: string; // 仅 Phase 2 显示
  bioNote: string;
}

export interface ClientViewModel {
  nationalProfile: import('../../src/engine/nationalProfile').NationalProfile;
  turn: number;
  dateLabel: string;
  act: GameAct;
  actLabel: string;
  phase: GamePhase;
  countryId: CountryArchetypeId;
  countryName: string;
  archetypeLabel: string;
  resources: PlayerResources;
  maxRecommendedWorklines: number; // 由核心骨干数量决定
  channelFeed: IntelReportItem[];
  hardLedger: {
    ourDonorGroups: number;
    rivalCentristDonorGroups: number;
    ourUndergroundNodes: number;
    lostContactCount: number;
    ledgerComment: string;
  };
  dualDossier: {
    byClass: QualitativeDossierEntry[];
    byOccupation: QualitativeDossierEntry[];
  };
  situationLamps: QualitativeStatusLamp[];
  phase2Lamps: QualitativeStatusLamp[]; // Phase 1 时为空数组！
  activeEvents: ActiveEventCardView[];
  factionBriefs: Array<{
    id: ExternalFactionId;
    name: string;
    relation: RelationMode;
  }>;
  lastStance: StruggleStance;
  lastFundraising: FundraisingMethod;
  partyRuleMode: PartyRuleMode;
  ending: PostGameDebrief | null;
  // v2 深度前台视图（同样严格零后台百分比泄露！）
  regions?: QualitativeRegionView[];
  priorityRegionId?: string | null;
  cadreRoster?: QualitativeCadreView[];
  latestEditorial?: EditorialIssueRecord | null;
  editorialArchive?: EditorialIssueRecord[];
  lastEditorialTopic?: EditorialTopicId;
  lastEditorialChannel?: PressChannelId;
  internationalLamps?: QualitativeStatusLamp[];
  activeStoryLines?: string[];
  cyberLamps?: QualitativeStatusLamp[];
  lastCyberOp?: CyberOpId;
  lifelines?: QualitativeLifelineView[];
  priorityLifelineId?: ModernLifelineId | null;
}

// v4 扩展。旧存档在迁移前仍可由 SimulationState 表示。
export type SimulationStage = 'act1' | 'act2' | 'act3a' | 'act3b' | 'act4';
export interface SimulationClock {
  elapsedHours: number; decisionIndex: number; stage: SimulationStage;
  stageEnteredAtHour: number; lastStepHours: number;
}
export interface NationalScale {
  adultPopulation: number; laborForce: number; urbanLaborForce: number;
  strategicWorkforce: number; administrativeRegions: number; medianMonthlyIncome: number;
}
export interface InitialOrganization {
  members: number; helpers: number; localStaff: number; branchLeaders: number; startingCash: number;
}
export interface CountryTemplate { nationalScale: NationalScale; initialOrg: InitialOrganization }
export interface MembershipCohort { count: number; eligibleAtHour: number }
export interface TrainingCohort {
  track: 'branch' | 'professional'; count: number; startedAtHour: number; creditedHours: number;
}
export interface LocalCadrePool { active: number; unavailable: number }
/** P2 service register: a subset of the nominal membership, not another population stock. */
export interface ServiceRegister {
  verificationBacklog?:number; lastSyncedHour?:number;
  attendance?:{members:number;helpers:number;newcomers:number};
  /** Non-professional members registered for service, including eligible newcomers. */
  members: number;
  /** Ceiling for newcomers within members; transfers to the mature service list require registration. */
  newcomers: number;
  helpers: number;
}
export interface OrganizationState {
  serviceRegister?: ServiceRegister;
  centralActive: number; centralUnavailable: number; local: LocalCadrePool;
  branchLeaders: number; veterans: number; newcomers: MembershipCohort[]; helpers: number;
  training: TrainingCohort[]; remainder: Record<'outreach' | 'exit' | 'join' | 'review', number>;
  lastUpdatedHour: number; regionalCoverage: number;
}
export type StanceId = Exclude<StruggleStance, 'armed_uprising'>;
export type StanceIntensity = 1 | 2 | 3;
export interface StancePlan {
  clandestineBuildup: boolean; legalPublicActivity: boolean; sectorAction: boolean;
  generalPoliticalStrike: boolean; strategicRetreat: boolean;
  intensity?: Partial<Record<StanceId, StanceIntensity>>;
}
export type DispatchTrack = 'parliament'|'crackdown'|'crisis'|'policy';
export type PressChannelId = 'encrypted_mirror'|'factory_pamphlet'|'legal_tech_shell';
export interface EnemyCounterAction {
  id:string; kind:'press_seizure'|'account_ban'|'fund_freeze'|'provocateur_raid'|'zubatov_split'|'local_sweep'|'cadre_search';
  title:string; detail:string; counterHint:string; atHour:number;
}
export interface EnemyCounterState {
  sealedPressChannels:Partial<Record<PressChannelId,number>>; publicAccountBanUntilHour:number;
  provocateurDepth:number; recentActions:EnemyCounterAction[];
}
export interface WorklinePreviewItem {
  profileLabel:string;
  staffingGuide:string;
  helperWarning:string|null;
  localEfficiency: string;
  regionalBreadth: string;
  sustainedDepth: string;
  powerLevel:0|1|2|3|4; powerLabel:string; effectSummary:string; bottleneckWarning:string|null; focusRegionLabel:string|null;
  cadreCount?: number; matchedSpecialtyCount?: number; crowdingWarning?: string | null;
  synergy?:string;
  deployedMembers?: number; deployedHelpers?: number; deployedLocalStaff?: number;
}
export interface StancePreviewItem {
  id: StanceId;
  triggerBasis: string;
  nextCondition: string;
  active: boolean;
  intensity: StanceIntensity;
  effectNote: string;
  riskNote: string;
  dependencyWarning: string | null;
}
export interface PressChannelStatus {channel:PressChannelId; sealed:boolean; sealNote:string}
export interface TurnSummaryReport {
  turn:number; resourceLine:string; worklineLine:string; pressLine:string; enemyActionLines:string[]; shiftLine:string;
  manpowerLine?: string; eventDigestLine?: string;
}
export interface StandingOrders {
  worklineFocusRegions?: Partial<Record<WorklineId,RegionRoleTag|null>>;
  diplomacyTargetFaction?: ExternalFactionId | null;
  allocations: Record<WorklineId, WorklineAllocation>;
  cadreAssignments: Partial<Record<WorklineId, string | null>>;
  cadreTeamAssignments?: Partial<Record<WorklineId, string[]>>;
  reserveMembers: number; reserveHelpers: number;
}
export interface WorkforceAvailability { professionalStaff: number; members: number; helpers: number }
export interface WorkforceReservation extends WorkforceAvailability {
  id: string; centralIds: string[]; hours: number; newcomers: number;
}
export interface AllocationShortfall { id: string; missing: WorkforceAvailability }
export interface WorkforcePlan {
  available: WorkforceAvailability; remaining: WorkforceAvailability; standing: StandingOrders;
  reservations: WorkforceReservation[]; shortfalls: AllocationShortfall[];
  eventLocked?: WorkforceAvailability;
  eventCentralUsed?: number;
  eventLocalUsed?: number;
  worklineOverbooked?: WorkforceAvailability;
  startsAtHour: number; hours: number;
}
export type LineEffort = Record<WorklineId, number>;
export interface StanceOutcome {
  levels: Record<StanceId, number>; coordination: number; pressure: number;
  fatigue: number; exposure: number; mobilization: number; costFactor: number;
}
export type EmergencyFundingKind = 'armed_expropriation' | 'foreign_covert_aid' | 'crisis_donation' | 'wartime_voucher';
export interface EmergencyFundingOrder { id: string; kind: EmergencyFundingKind; amount: number }
export interface FinancialObligation { id: string; amount: number; dueAtHour: number; kind: 'arrears' | 'voucher' }
export interface RecurringGrant {
  id: string; label: string; monthlyWageUnits: number; expiresAtHour?: number;
}
export interface EventCashLogItem {
  title: string; choiceLabel: string; amount: number; source: 'event' | 'seizure' | 'tag';
}
export interface StateBudget {
  opening:number; openingDebt:number; cash:number; debt:number; bonds:number; principal:number;
  receipts:{dividend:number;grainSales:number;businessTax:number;trade:number};
  spending:{maintenance:number;construction:number;defense:number;welfare:number;experts:number;party:number;interest:number;subsidy:number;errors:number};
  income:number; expenses:number; investmentRatio:number;
}
export interface FinanceState {
  stateBudget?:StateBudget;
  /** Legacy contribution-base ceiling carried forward at transition. New names alone cannot authorize higher receipts. */
  confirmedContributors?: { members: number; helpers: number };
  // 全部金额均以最小记账单位表示。冻结额包含在现金中。
  restrictedCash: number; obligations: FinancialObligation[]; usedAuthorizations: string[];
  nextFundingHour: Partial<Record<EmergencyFundingKind, number>>;
  donationAdvance: number; carry: Record<string, number>; settledThroughHour: number;
  recurringGrants?: RecurringGrant[];
}
export interface BudgetExpenses {
  professionalStaff: number;
  supportedStaff?: number;
  fieldAllowance?: number;
  worklineMaterials?: number;
  worklines: Record<WorklineId, number>;
  infrastructure: number;
  relief: number;
  emergencyResponses: number;
  training: number;
  debtService: number;
  campaigns: number;
}
export interface BudgetMeta {
  periodDays: number;
  staffCount: number;
  centralCount: number;
  localCount: number;
  monthlyStipendPerStaff: number;
  profTrainees: number;
  branchTrainees: number;
  obligatoryReliefHeads: number;
  priceTierLabel: string;
  upfrontIncome: number;
  deferredIncome: number;
  activeGrantLabels: string[];
  /** 组织账只列已核定拨入的公共预算。 */
  publicTreasuryStatus?: 'unverified' | 'appropriated';
  treasury?:Omit<StateBudget,'investmentRatio'>;
  registerAccounting?: { rosterMembers: number; rosterHelpers: number; serviceMembers: number; serviceHelpers: number; contributionMembers: number; contributionHelpers: number };
  reliefAccounting?: { requestedHouseholdHours: number; obligatoryHouseholdHours: number; billedHouseholdHours: number; paid: number };
}
export interface BudgetPreview {
  operatingNet: number;
  runwayMonths: number;
  monthlyCommitments: number;
  openingRestricted: number;
  principalRepaid: number;
  fundingLimits?: Record<EmergencyFundingKind, number>;
  spendableCash?: number;
  projectedSpendableCash?: number;
  previewErrors?: string[];
  meta?: BudgetMeta;
  openingCash: number;
  income: { dues: number; helperDonations?: number; legalBusiness: number; sympathizers: number; eventGrants?: number; publicAppropriation?: number; emergency: number };
  expenses: BudgetExpenses; restrictedCash: number; payableTotal: number; plannedPayment: number;
  unpaidObligations: number; projectedClosingCash: number; warnings: string[];
}
export interface BudgetSettlement extends BudgetPreview {
  eventAdjustment?: number;
  deliveredReliefHouseholds: number;
  startsAtHour: number; endsAtHour: number; paidRatio: Record<string, number>;
  paid: Record<string, number>; due: Record<string, number>; openingDebt: number;
  newDebt: number; closingDebt: number; debtRepaid: number; lostServices: number;
  eventCashLogs?: EventCashLogItem[];
  tagCashLogs?: EventCashLogItem[];
}
export interface LastBudgetSummaryView {
  operatingNet: number;
  runwayMonths: number;
  restrictedCash: number;
  spendableCash: number;
  principalRepaid: number;
  turn: number;
  periodDays: number;
  openingCash: number;
  totalIncome: number;
  eventGrants: number;
  payableTotal: number;
  plannedPayment: number;
  unpaidObligations: number;
  lostServices: number;
  eventAdjustment: number;
  closingCash: number;
  eventCashLogs: EventCashLogItem[];
  tagCashLogs: EventCashLogItem[];
}
export interface WorkforceBreakdownView {
  rosterMembers: number;
  rosterHelpers: number;
  rosterCentral: number;
  rosterLocal: number;
  availableMembers: number;
  availableHelpers: number;
  availableCentral: number;
  availableLocal: number;
  standingMembers: number;
  standingHelpers: number;
  standingCentral: number;
  standingLocal: number;
  standingDeployedMembers: number;
  standingDeployedHelpers: number;
  standingDeployedLocal: number;
  eventLockedMembers: number;
  eventLockedHelpers: number;
  eventLockedCentral: number;
  eventLockedLocal: number;
  freeCentral: number;
  freeLocal: number;
  mobileMembers: number;
  mobileHelpers: number;
}
export interface StrategicNodeState {
  regionId: RegionRoleTag; serviceId: ModernLifelineId; workforce: number; organizedParticipants: number;
  serviceCapacity: number; serviceDemand: number; inventoryDays: number; institutionalTrust: number;
  disruption: number; recoveryProgress: number;
}
export interface StrategicCampaign extends WorkforceAvailability {
  id: string; regionId: RegionRoleTag; serviceId?: ModernLifelineId; startedAtHour: number;
  plannedDurationHours: number; completedWorkHours: number; requiredWorkHours: number;
  status: 'planned' | 'active' | 'suspended' | 'completed';
}
export type ServiceDependency = Partial<Record<ModernLifelineId, number>>;
export interface StrategicNetworkState {
  materials?:{opening:number;arrivals:number;used:number;closing:number;inTransit:number;fill:number}[];
  transit?:number[];
  nodes: StrategicNodeState[]; campaigns: StrategicCampaign[];
  serviceLevels: Record<ModernLifelineId, number>; lastUpdatedHour: number;
}
export interface PoliticalCommitment {
  id: string; madeAtHour: number; dueAtHour: number; promised: number; delivered: number;
  status: 'open' | 'kept' | 'broken';
}
export type FactionSplitState = 'stable' | 'dissent' | 'debate' | 'breakaway' | 'reorganizing';
export interface FactionState {
  id: ExternalFactionId; strength: number; credibility: number; cohesion: number;
  governingResponsibility: number; promiseDebt: number; grassrootsDiscontent: number;
  internalLeftShare: number; organizedMembers: number; splitStage: FactionSplitState;
  stageSinceHour: number; splitCooldownUntilHour: number; commitments: PoliticalCommitment[];
  attitudeTowardUs?: number;
  ourStanceScore?: number;
  recentInteraction?: string;
}
export interface ParliamentaryState {
  parliamentaryArenaHeat: number; factions: Record<ExternalFactionId, FactionState>;
  independentMembers: number; nonaligned: number; lastUpdatedHour: number;
  notices: Array<{ id: string; faction: ExternalFactionId; atHour: number; text: string }>;
}
export type DomainId = 'communication' | 'energy_transport' | 'payment_administration' | 'public_institutions';
export interface InstitutionalDomainState {
  legitimacy: number; continuity: number; disruption: number; confidence: number; peak: number;
}
export interface ClimaxRoundRecord { round: number; atHour: number; progress: number; disruption: number; momentum: number }
export interface ClimaxState {
  startedAtHour: number; round: number; maxRounds: number; momentum: number;
  domains: Record<DomainId, InstitutionalDomainState>; rounds: ClimaxRoundRecord[];
  outcome: 'ongoing' | 'transferred' | 'failed'; accumulatedDisruption: number;
  unresolvedCommitments: number; inheritedLoss: number;
}
export interface ClimaxOrder { domain: DomainId; focus: 'handover' | 'continuity' | 'confidence' }
export type EventDemandTier = 'micro' | 'political_small' | 'political_big' | 'technical' | 'field_normal' | 'field_intense' | 'public_forum' | 'community_service' | 'city_service';
export type EventDeclineSeverity = 'mild' | 'moderate' | 'severe';
export interface EventResourceDemand extends WorkforceAvailability { scope?: EventDemandTier; durationHours: number; fixedCost: number }
export interface EventResponsePlan { choiceIds: string[]; priority?: number; declined?: boolean }
export type ResolutionGrade = 'full_success' | 'partial_success' | 'failed' | 'backfire' | 'expired' | 'declined' | 'superseded';
export interface EventExpirationRule { effects: Record<string, number>; narrative: string; flags?: Record<string, boolean | number | string> }
export interface EventInstance { id: string; eventId: string; openedAtHour: number; expiresAtHour: number }
export interface EventDeploymentResult {
  rawFundsDelta?: number;
  instanceId: string; choiceId: string | null; fulfillment: number; execution: number;
  grade: ResolutionGrade; narrative: string;
}
export interface DeploymentBatch {
  results: EventDeploymentResult[]; effects: Record<string, number>;
  flags: Record<string, boolean | number | string>; tags: DelayedTag['payloadType'][]; closedIds: string[];
}
export interface EventChoiceDef {
  demand?: EventResourceDemand; demandTier?: EventDemandTier; exclusionGroups?: string[]; requiresChoices?: string[];
  incompatibleChoices?: string[]; sharedBenefitGroup?: string;
}
export interface CompiledEventDef {
  durationHours?: number; cooldownHours?: number; declineSeverity?: EventDeclineSeverity;
  onTimeout?: EventExpirationRule; onDecline?: EventExpirationRule;
}
export interface DelayedTag { dueAtHour?: number }
export interface DelayedReportBuffer { deliverAtHour?: number }
export interface CausalRecord { id: string; occurredAtHour: number; category: string; causeIds: string[]; consequenceIds: string[]; summary: string }
export interface ChronicleEntry { occurredAtHour?: number; causeIds?: string[] }
export interface EditorialIssueRecord { stage?: EditorialStage; kind?: EditorialKind; publishedAtHour?: number; verifiedReports?: number }
export interface Phase2State { consolidationHours?: number; targetHours?: number }
export interface TurnHistoryPoint { indicators?: Record<string,number>; centralActive?: number; elapsedHours?: number; stage?: SimulationStage; members?: number; helpers?: number; cash?: number }
export interface PostGameDebrief { causalRecords?: CausalRecord[]; elapsedHours?: number }
export interface TurnOrders {
  worklineFocusRegions?: Partial<Record<WorklineId,RegionRoleTag|null>>;
  diplomacyTargetFaction?: ExternalFactionId | null;
  cadreTeamAssignments?: Partial<Record<WorklineId, string[]>>;
  stancePlan?: StancePlan; emergencyFunding?: EmergencyFundingOrder[];
  eventResponses?: Record<string, EventResponsePlan>; reserveMembers?: number; reserveHelpers?: number;
  transitionRequest?: 'begin_climax' | 'none'; climaxOrders?: ClimaxOrder[];
  campaignOrders?: StrategicCampaign[]; reliefRecipients?: number; reliefHours?: number;
}
// 旧入口保留已编译调用方所需字段。新入口可省略旧单选项和手填经费。
export type V4TurnOrders = Partial<Omit<TurnOrders, 'allocations'>> & { allocations?: Partial<Record<WorklineId, WorklineAllocation>> };
export interface SimulationState {
  initialIndicators?: Record<string, number>;
  enemyOps?:EnemyCounterState; lastPromotionNames?:string[]; lastTurnSummary?:TurnSummaryReport;
  schemaVersion?: number; clock?: SimulationClock; nationalScale?: NationalScale; organization?: OrganizationState;
  finance?: FinanceState; standingOrders?: StandingOrders; workforcePlan?: WorkforcePlan; lastBudget?: BudgetSettlement;
  strategicNetwork?: StrategicNetworkState; parliament?: ParliamentaryState; climax?: ClimaxState;
  eventInstances?: EventInstance[]; resolvedInstanceIds?: string[]; causalRecords?: CausalRecord[];
}
export interface V4State extends SimulationState {
  policies?:import('../../src/engine/policyModifiers').PolicyState;
  production?:{public:number;cooperative:number;private:number;capital:number;skills:number;nep:number;accumulation:number;
    projects:{due:number;capital:number;skills:number}[]};
  enemyOps: EnemyCounterState;
  schemaVersion: 4; clock: SimulationClock; nationalScale: NationalScale; organization: OrganizationState;
  finance: FinanceState; strategicNetwork: StrategicNetworkState; parliament: ParliamentaryState;
  cadreRoster: CadreProfile[]; eventInstances: EventInstance[]; resolvedInstanceIds: string[];
  /** Last decision's distinct monthly settlements; lastBudget remains the last internal period. */
  decisionMonthlyBudgets?: BudgetSettlement[];
  pendingEventMilestones?: string[];
}
export interface ClientViewModel {
  clock?: SimulationClock; stage?: SimulationStage; timeStepLabel?: string;
  worklinePreviews?:Record<WorklineId,WorklinePreviewItem>; pressChannelStatus?:PressChannelStatus[]; lastTurnSummary?:TurnSummaryReport;
  stancePreviews?: Record<StanceId, StancePreviewItem>;
  mobileRemaining?: WorkforceAvailability;
  eventLockedWorkforce?: WorkforceAvailability;
  worklineOverbooked?: WorkforceAvailability;
  canPublishEditorial?: boolean;
  orgSummary?: {
    cellSubjectMembers:number; availablePromotionSeats:number; centralActive:number; localActive:number;
    trainingBranch:number; trainingProfessional:number; cellCapacityMembers:number; vettingCapacityPerPeriod:number;
    promotableLeaderPool:number; formalMembers: number; helpers: number; professionalStaff: number;
    branchLeaders: number; training: number; available: WorkforceAvailability;
    craftRiskLabel?: string; craftRiskTone?: 'calm' | 'amber' | 'danger'; craftRiskNote?: string;
    secretCoreLinesCovered?: number; secretCoreLinesTotal?: number;
  };
  budgetPreview?: BudgetPreview; standingOrders?: StandingOrders;
  lastBudgetSummary?: LastBudgetSummaryView;
  workforceBreakdown?: WorkforceBreakdownView;
  climaxView?: {
    round: number; momentumLabel: string;
    domains: Array<{
      id: DomainId; name: string; report: string;
      handoverTier?: string; continuityTier?: string; confidenceTier?: string;
      weakestFocus?: ClimaxOrder['focus'];
    }>;
  };
  factionOverview?: {
    arenaLabel:string; relationEffectNote:string; recentNotices:string[];
    factions: Array<{
      id: ExternalFactionId; relationEffectNote:string; credibility: string; split: string; commitments: string[];
      ourStanceLabel?: string; theirAttitudeLabel?: string; theirAttitudeTone?: 'calm' | 'amber' | 'danger' | 'bright';
      recentInteraction?: string;
    }>;
  };
  networkSummary?: Array<{ regionId: RegionRoleTag; serviceId: ModernLifelineId; serviceLabel: string; briefNote: string }>;
  editorialDrafts?: EditorialDraftView[];
  pressMasthead?: string; recommendedEditorialTopics?: EditorialTopicId[];
  stageLamps?: QualitativeStatusLamp[];
}
export interface PressDispatch {
  id: string; topicId: EditorialTopicId; verifiedReports: number; localReceipts: number; publishedAtHour: number;
}
export interface SimulationState {
  pressDispatches?: PressDispatch[];
}
export interface CadreProfile {
  onReserve?: boolean;
}
export interface ActiveEventCardView {
  instanceId?: string; deadlineLabel?: string;
  declinePreview?: { severity: EventDeclineSeverity; riskLabel: string; riskNote: string };
  responseRequirements?: Array<{
    canFulfill?: boolean; choiceId: string; isPoliticalStance?: boolean; demand: EventResourceDemand;
    estimatedCost?: number; shortMembers?: boolean; shortHelpers?: boolean; shortStaff?: boolean; shortCash?: boolean;
    exclusionGroups: string[]; requiresChoices: string[]; incompatibleChoices: string[];
  }>;
}
export interface Phase1State {
  parliamentaryArenaHeat?: number;
  capacityUtilization?: number;
}
