import type {
  ClassCategoryId,
  ContradictionEngineId,
  ExternalFactionId,
  GamePhase,
  IdeologyId,
  OccupationCategoryId,
  PopGroupId,
  PopGroupMeta,
  StruggleStance,
  WorklineId,
} from '../../data/schema/data_contract';
import templates from '../../data/narrative/translator_templates.json';

// 外来稿件、旧档和急件在呈现时统一校对，协议标识符不改写。
export function dispatchText(text: string) {
  return text.replace(/【(?:单一事件|已登记故事后续|已核日历|当事方说法|议案与议程|领域来报|已核局势)】/g,'')
    .replace(/(危机读数为|供给|物价压力|财政缺口|资本外逃|封锁压力为|戒严压力达到|外部施压|列强裂痕|记为)\s+(\d+)(?![\d万亿人元%％])/g,
      (_,name,n)=>name.replace('危机读数为','危机程度')+(+n<35?'偏低':+n<65?'中等':'偏高'))
    .replace(/累计 \d+ 点让步/g,'接连让步')
    .replace(/第三幕B交接之夜|交接之夜|第三幕B/g,'起义之夜').replace(/第[一二三四]幕[AB]?\s*·\s*/g,'')
    .replace(/全新 AI 排班系统/g, '全自动排班表').replace(/系统性公共利益/g, '关乎国计的公共利益')
    .replace(/系统提示/g, '柜台挂出告示').replace(/系统日志/g, '值班记录').replace(/系统架构师/g, '调度工程师')
    .replace(/系统隔三差五/g, '机房隔三差五').replace(/清算系统/g, '清算网').replace(/支付系统/g, '支付网')
    .replace(/硬按了起义开关/g, '仓促下达起义令').replace(/王室作为奢华地标修建的/g, '王室耗资兴建的')
    .replace(/欢迎作为普通外围帮手协作/g, '欢迎参加外围互助').replace(/测试建制内讧/g, '探明建制派裂痕')
    .replace(/第?二阶段/g, '接管后').replace(/第?一阶段/g, '接管前').replace(/回合/g, '周期')
    .replace(/原型/g, '旧例').replace(/测试/g, '核验')
    .replace(/参数/g, '账目').replace(/MVP/g, '首选').replace(/AI/g, '自动化')
    .replace(/[+-]?\d+(?:\.\d+)?\s*(?:[%％]|\/\s*100\b)/g, raw => {
      const n = Math.abs(parseFloat(raw));
      return (raw.startsWith('-')?'减少':raw.startsWith('+')?'增加':'')+(n < 10 ? '少许' : n < 35 ? '一部分' : n < 65 ? '近半' : '大半');
    }).replace(/玩家/g,'值班员').replace(/游戏提示/g,'值班通告').replace(/油印/g,'印刷')
    .replace(/发传单/g,'分送简报').replace(/军列/g,'军需列车').replace(/[%％]|\/\s*100\b/g,'');
}


export const CLASS_LABELS: Record<ClassCategoryId, string> = {
  bourgeoisie: '资产阶级',
  petty_bourgeoisie: '小资产阶级',
  proletariat: '无产阶级',
  feudal_remnants: '封建残余',
};

export const OCCUPATION_LABELS: Record<OccupationCategoryId, string> = {
  workers: '工人',
  farmers: '农民',
  small_business: '中小工商业者',
  white_collar: '白领与知识界',
  military_police: '军警',
  capitalists_bureaucrats: '资本家与官僚',
  traditional_clergy: '传统宗教与宗族',
};

export const IDEOLOGY_LABELS: Record<IdeologyId, string> = {
  ...(templates.ideologyLabels as Record<IdeologyId, string>),
};

export const ENGINE_LABELS: Record<ContradictionEngineId, string> = {
  regime_carrot_stick: '统治层的软硬两手',
  spontaneity_consciousness_fatigue: '街头怒火与群众疲惫',
  petty_wave_party_purity: '小业主浪潮与党内纪律',
  international_hegemony_crisis: '国际危机与工人声援',
  base_religion_experts_rot: '基层生计、技术与权力',
  fundraising_blowback: '筹款反噬',
};

function indexed<K extends string, T extends object>(rows: Record<K, T>): Record<K, T & { id: K }> {
  return Object.fromEntries((Object.keys(rows) as K[]).map((id) => [id, { id, ...rows[id] }])) as Record<
    K,
    T & { id: K }
  >;
}

function group(
  name: string,
  classCategory: ClassCategoryId,
  occupationCategory: OccupationCategoryId,
  chokeWeight: number,
  description: string,
) {
  return { name, classCategory, occupationCategory, chokeWeight, description };
}

export const POP_GROUP_META: Record<PopGroupId, PopGroupMeta> = indexed({
  finance_comprador_capital: group('金融买办资本', 'bourgeoisie', 'capitalists_bureaucrats', 2.8, '掌握跨境信贷和结算。'),
  domestic_industrial_capital: group('本土工业资本', 'bourgeoisie', 'capitalists_bureaucrats', 2.4, '控制工厂订单与固定资本。'),
  top_bureaucrats: group('上层官僚', 'bourgeoisie', 'capitalists_bureaucrats', 2.2, '支配预算与行政任命。'),
  senior_officers: group('高级军官', 'bourgeoisie', 'military_police', 2.7, '指挥层与旧秩序利益相连。'),
  rural_big_farmers: group('农村大农场主', 'bourgeoisie', 'farmers', 1.6, '雇工经营，控制粮仓和批发。'),
  small_employers: group('小雇主', 'petty_bourgeoisie', 'small_business', 0.8, '雇佣少量工人，担心街面失序。'),
  self_employed: group('个体经营者', 'petty_bourgeoisie', 'small_business', 0.6, '靠自身劳动经营，难以承受长时间停业。'),
  middle_small_farmers: group('中小自耕农', 'petty_bourgeoisie', 'farmers', 1.3, '依靠家庭经营，关心粮价与农资。'),
  white_collar_intelligentsia: group('白领与知识分子', 'petty_bourgeoisie', 'white_collar', 1.4, '拥有专业知识，也受裁员与房贷挤压。'),
  hub_industrial_workers: group('枢纽产业工人', 'proletariat', 'workers', 3.5, '维持能源、交通、通信与大工业运转。'),
  labor_aristocracy: group('工人贵族', 'proletariat', 'workers', 1.5, '稳定岗位与优厚福利使其偏向既有工会。'),
  gig_service_migrant_workers: group('零工、服务业与流动工人', 'proletariat', 'workers', 1.0, '分散在外包和平台岗位，缺乏保障。'),
  rank_file_soldiers_aux: group('基层士兵与辅警', 'proletariat', 'military_police', 2.1, '服从命令与家庭生计之间矛盾日深。'),
  rural_poor_laborers: group('农村贫雇农', 'proletariat', 'farmers', 1.1, '依靠短工与租地维生。'),
  landlords_clergy_clans: group('地主、教权与宗族上层', 'feudal_remnants', 'traditional_clergy', 0.5, '凭地租、宗族与教权维系依附。'),
});

function line(name: string, shortDesc: string, costHint: string, phase: GamePhase = 1) {
  return { name, shortDesc, costHint, phase };
}

export const WORKLINE_META: Record<WorklineId, ReturnType<typeof line> & { id: WorklineId }> = indexed({
  political_exposure: line('全面政治揭露', '把孤立遭遇与官商/司法/债务制度黑幕联系起来，是拉起政治自觉的核心管道。', '需要党员核实和传播经费'),
  economic_agitation: line('经济维权与民生鼓动', '争取工资、工时与房租让步，易攒人气但单靠它会撞上工联主义天花板。', '帮手可分担走访'),
  underground_network: line('地下加密网与安全备份', '隔离核心名单与公域账号，防封号、防抄家、对冲合法包袱。', '缺骨干时暴露风险高'),
  legal_platform: line('合法公域阵地与刊物', '扩大公开声势和外围触达，但摊子做太肥会滋生怕封号丢饭碗的合法包袱。', '需要运营经费'),
  hub_factory_cells: line('枢纽与产业工厂建线', '深耕电力、港口、铁路、通信与核心工业工人，形成真正停摆杠杆与纠察纪律。', '需要党员长期投入'),
  rural_outreach: line('农村与城乡联络线', '发动贫雇农建立独立小组，争取自营中农中立、警惕富农反扑。', '需要走访人手和路费'),
  military_infiltration: line('基层兵运与军警联络', '把军官喝兵血与士兵家庭处境联系起来，瓦解开枪意愿。', '依赖骨干和正式党员'),
  peripheral_mutual_aid: line('外围互助站与工会覆盖', '广泛联系非党普通大众、接住失业家庭、替代教会慈善救济。', '帮手和经费并重'),
  intel_audit_discipline: line('情报核实与党内审查', '交叉核账纠正报喜不报忧与滞后，查内鬼、防官僚化与流氓化。', '骨干坐镇更可靠'),
  interparty_diplomacy: line('外部派别统战与交涉', '与小资左翼有限结盟保持独立，揭穿中派假团结、利用敌营裂痕。', '需要有经验的党员'),
  specialist_oversight: line('技术专家监督与全民核算', '接管后配工农监督员与透明账本，逼旧技术专家老实运转、压制怠工叛变。', '需要专业人手和经费', 2),
  city_supply_defense: line('城市命脉保供与反破坏', '接管后稳住水电粮医交通支付，打击富农囤粮与旧势力残余破坏。', '需要大量帮手和调度经费', 2),
});

/** P2 使用独立文案，保留旧 ID 以兼容工作线、事件及存档协议。 */
export const PHASE2_WORKLINE_IDS: WorklineId[] = [
  'city_supply_defense','specialist_oversight','intel_audit_discipline','hub_factory_cells',
  'economic_agitation','peripheral_mutual_aid','rural_outreach','underground_network',
  'political_exposure','interparty_diplomacy',
];
const phase2Lines: Record<WorklineId, ReturnType<typeof line>> = {
  city_supply_defense: line('城市命脉保供与应急抢修','保水电粮医、交通支付，排除断供破坏。','轮班与抢修物资',2),
  specialist_oversight: line('留用技术专家监督与技工培养','高薪留用旧专家，公开监督、带徒传艺与自主攻关。','专业人员及培训费',2),
  intel_audit_discipline: line('工农检察院与清党纪检','全民审计与公开清党，甄别入党申请，纠正官僚特权。','专职复核人员',2),
  hub_factory_cells: line('国有核心产业与统一经济计划','推进大工业、能源和港口国有化，核算成本与计划增产。','驻厂专职与轮班',2),
  economic_agitation: line('新工会与劳动保护','维护劳动权益，调解国企官僚摩擦，组织劳动竞赛。','工会代表与调解员',2),
  peripheral_mutual_aid: line('全民社保与民生互助网','托幼、医疗与困难家庭兜底，支持社区互助。','社区服务人员',2),
  rural_outreach: line('工农联盟与农业合作','协调土地改造与粮食税，组织农资下乡和自愿合作。','合作社与乡镇人员',2),
  underground_network: line('人民武装与国家安全防线','抵御旧势力反扑，保卫主权数字设施。','地方值守与中央骨干',2),
  political_exposure: line('苏维埃政务与公开宣教','基层议事、政务公开、公有出版与文化教育革命。','议事代表与编辑人员',2),
  interparty_diplomacy: line('对外外交、外贸垄断与国际声援','维护外贸国家垄断，协商租让与易货，联络国际工运。','外贸与联络人员',2),
  military_infiltration: line('原兵运工作线','并入人民武装与国家安全防线。','合并线',2),
  legal_platform: line('原公域工作线','并入苏维埃政务与公开宣教。','合并线',2),
};
export function phaseWorklineMeta(id:WorklineId,phase:GamePhase) {
  return phase===2 ? {id,...phase2Lines[id]} : WORKLINE_META[id];
}


function brief(name: string, shortDesc: string) {
  return { name, shortDesc };
}

export const STANCE_META: Record<StruggleStance, ReturnType<typeof brief> & { id: StruggleStance }> = indexed({
  clandestine_buildup: brief('潜伏蓄力建网', '压低公域暴露、沉淀地下联络与情报核实。'),
  legal_public_agitation: brief('合法舆论与议会斗争', '借公开渠道扩散揭露与吸纳外围，同时警惕合法包袱。'),
  sector_strikes: brief('行业经济抗争与局部罢工', '在具体车间和节点练兵、争取局部小胜提振信心。'),
  general_political_strike: brief('全面政治停摆与积极抵制', '跨行业政治施压，极度考验自觉纪律与外围承接。'),
  armed_uprising: brief('发动武装起义与命脉夺权', '条件齐备时接管要地，仓促行事会让各区陷入孤立。'),
  strategic_retreat: brief('战略退却与喘息整顿', '公开承认困难保存主力、缓解疲惫，但可能错失敏感窗口。'),
});

/** 旧五槽仅作 P2 展示摘要，不写回 P1 姿态行为量。 */
const phase2StanceLabels: Partial<Record<StruggleStance, ReturnType<typeof brief>>> = {
  clandestine_buildup: brief('铁腕保供与专政御敌','稳固命脉，抵御反扑，持续值守会增加疲惫。'),
  legal_public_agitation: brief('国有化剥夺与全民核算','加速国有化改制、技术留用与监督。'),
  sector_strikes: brief('社会主义劳动竞赛与民主管理','以工会和群众管理保障劳动纪律。'),
  general_political_strike: brief('工农联盟与喘息调适（新经济政策）','以农业合作和外贸缓解断供，容纳小生产。'),
  strategic_retreat: brief('整风清党与工农群众监督','监督干部、甄别投机，守住纯洁度。'),
};
export function phaseStanceMeta(id:StruggleStance,phase:GamePhase) {
  return phase===2&&phase2StanceLabels[id] ? { id,...phase2StanceLabels[id]! } : STANCE_META[id];
}

export const FACTION_META: Record<ExternalFactionId, ReturnType<typeof brief> & { id: ExternalFactionId }> = indexed({
  hard_right_oligarchs: brief('硬核右翼寡头党', '鼓吹强硬戒严、民族排外与铁腕清场。'),
  establishment_liberals: brief('建制自由派', '借议会换届与金融秩序叙事延续既有产权。'),
  centrist_reformists: brief('温和“中派”社民党', '嘴上高喊大团结、危机时刻替资本签字卖队友。'),
  petty_left_democrats: brief('左翼小资民主派', '代表小农与城市底层，可有限结盟但须保持独立。'),
  street_anarchists: brief('街头无政府派', '痛恨一切纪律与组织，热衷盲目打砸泄愤。'),
  church_clan_network: brief('教会与宗族网络', '借慈善救济、乡绅关系与传统等级维系地方依附。'),
});

export const EMERGENCY_FUNDING_META = {
  crisis_donation: {
    id: 'crisis_donation' as const,
    name: '危机紧急认捐预支',
    shortDesc: '向热心外围发起专项认捐，解燃眉之急，但会提前透支后续常规会费并增加基层疲劳。',
    riskHint: '须待预支额在后续会费中补齐后方可再次动用。',
  },
  armed_expropriation: {
    id: 'armed_expropriation' as const,
    name: '武装强征 / 截留黑金',
    shortDesc: '突击截获权贵地下钱庄或贪腐专款，立见大额现款。',
    riskHint: '近半数款项会被追踪冻结成为受限款，并显著拉高警务盯梢与腐化风险。',
  },
  foreign_covert_aid: {
    id: 'foreign_covert_aid' as const,
    name: '境外暗援拨款',
    shortDesc: '通过境外同情渠道转入应急款项与通信物资。',
    riskHint: '易引发外援风波，削弱党内一致并加重情报盯防。',
  },
  wartime_voucher: {
    id: 'wartime_voucher' as const,
    name: '应急承兑凭单',
    shortDesc: '仅限起义之夜与接管巩固期发行，由工农互助账本背书，到期须全额兑付。',
    riskHint: '逾期未能兑付将计入欠账并动摇基层信任。',
  },
} as const;

export const EDITORIAL_KIND_LABELS = {
  exposure: '政治揭露',
  theory: '理论专栏',
  wartime_extra: '战时号外',
  construction: '建设报道',
  supervision: '公开监督',
} as const;
