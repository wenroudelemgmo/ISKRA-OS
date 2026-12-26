import tuning from '../../data/balance/v4_balance.json';
import { WORLD_BANDS } from './worldPremises';
import { buildNationalProfile } from './nationalProfile';
import { worklineDimensions } from './stanceSystem';
import { cashRunway } from './operatingBudget';
import templates from '../../data/narrative/translator_templates.json';
import type { ActiveEventCardView, ClientViewModel, IntelReportItem, QualitativeDossierEntry, QualitativeStatusLamp, SimulationState, V4State, V4TurnOrders } from '../../data/schema/data_contract';
import { aggregateByClass, aggregateByOccupation, ideologies } from './classMatrix';
import { dispatchText as qualitative, ENGINE_LABELS, FACTION_META, IDEOLOGY_LABELS, WORKLINE_META, phaseWorklineMeta } from './metadata';
import { factions } from './enemyAI';
import { donorGroups } from './partySystem';
import { uprisingChecks } from './phaseAndEndings';
import { eventAllowed, eventById, events } from './contradictionEngines';
import { prepScore } from './eventResolver';
import { clamp } from './politicalEconomy';
import { REGION_ROLE_LABELS, vital } from './regionalNodes';
import { createInternational } from './internationalSystem';
import { advanceCyber, cyberLamps } from './cyberSurveillance';
import { lifelineMeta, lifelineViews } from './modernSupplyChain';
import { currencyBase, previewPeriod, responseCost } from './operatingBudget';
import { classifyEventTrack,trackLabels } from './contradictionEngines';
import { declinePreviewFor, fulfillment, partialPrepGap, periodDemand, politicalStance } from './eventDeployment';
import { byLine } from './workforcePlanner';
import { buildStancePreviews } from './stanceSystem';
import { SECRET_CORE_LINES } from './cadreRoster';
import type {CompiledEventDef,LastBudgetSummaryView,PressChannelId,WorkforceBreakdownView,WorklineId,WorklinePreviewItem,TurnSummaryReport,LineEffort} from '../../data/schema/data_contract';
import { worklines } from './workforcePlanner';
import { stageView } from './climaxStateMachine';
import { clientEventKey, getEventChoiceDemand } from './eventDeployment';
import { canPublishEditorial, publishTurnEditorial } from './propagandaDesk';
import { DAY, stepHours, indicatorTrend } from './simulationClock';

const tier = (v: number, low: string, mid: string, high: string) => v < 33 ? low : v < 66 ? mid : high;
const statusNames = { regime_held: '旧署把持', contested: '双方拉锯', strike_paralyzed: '罢工停摆', committee_controlled: '委员会接管' };
const personnel = { active: '在岗', hiding: '潜伏', arrested: '被捕', expelled: '除名', defected: '变节' };
function signal(key: string, label: string, v: number, words: [string,string,string], briefNote: string, positive = false): QualitativeStatusLamp {
  const tierText = !positive && ['prices','outflow','treasury'].includes(key)
    ? (v < WORLD_BANDS.middle ? words[0] : v < WORLD_BANDS.high ? words[1] : words[2])
    : tier(v,...words);
  return { key, label, tierText, briefNote,
    tone: positive ? (v >= 66 ? 'bright' : v < 33 ? 'amber' : 'calm') : (v >= WORLD_BANDS.high ? 'danger' : v < WORLD_BANDS.middle ? 'calm' : 'amber') };
}
const flagLabels = new Map<string,string>();
for (const event of events) for (const c of event.choices) {
  for (const key of [...Object.keys(c.rule.setFlagsOnSuccess ?? {}), ...Object.keys(c.rule.setFlagsOnFail ?? {})]) {
    if (!flagLabels.has(key)) flagLabels.set(key, event.title + ' · 后续来函归入专卷');
  }
}
for (const [key,label] of Object.entries({ exposed_housing_cartel:'烂尾楼案 · 地产商与承销行的往来已公开',
  bank_cartel_exposed:'理财兑付案 · 银行联保账本见报', yellow_union_entrenched:'工会换届 · 旧主席仍握签字权',
  exposed_union_sellout:'工会换届 · 密约已在厂门口张贴', truckers_aligned:'货运司机已同意联席交涉',
  freight_fractured:'货运车队各自复工', built_mesh_net:'备用通信网已接通', comms_blindspot:'部分街区仍无回音',
  mid_port_privatized:'港务经营权已易手', mid_port_defended:'港务工人保住了集体合约',
  bank_keys_secured:'银行清算室完成接管', bank_keys_burned:'清算凭据受损，存户仍在门外等待',
  uprising_blueprint_leaked:'值班安排疑已外泄', uprising_blueprint_ready:'各区起义决断已经会签',
  p6_ai_audit_leaked:'标注园外包黑账曝光', p6_ai_silenced:'标注园风波暂被压下',
  p6_ai_hub_crisis:'算力中心决战前夜', p6_ai_dispatch_seized:'接管算力光纤调度台', p6_ai_dispatch_scorched:'算力集群遭远程清库',
  p6_depositor_worker_link:'城投储户与建工合流', p6_depositor_isolated:'储户建工分化孤立',
  p6_bank_run_stage:'地方银行挤兑临界', p6_bank_ledger_seized:'工人储户封存银行清算账', p6_bank_capital_fled:'银行现金被连夜外逃',
  p6_mole_purged:'伪基站内鬼已拔除', p6_mole_active:'内部暗桩仍在潜伏',
  p6_dawn_raid_imminent:'拂晓大搜捕迫在眉睫', p6_raid_defeated:'拂晓搜捕反诱敌成功', p6_raid_damaged:'拂晓搜捕据点受损',
  p6_parl_exposed:'空头工时草案当众穿帮', p6_parl_trapped:'深陷中派议会妥协泥潭',
  p6_crisis_roundtable_ready:'危机内阁和解圆桌诱捕', p6_roundtable_shattered:'当众掀翻假和解圆桌', p6_roundtable_stalled:'和解圆桌拖慢决战节奏',
  p6_garrison_sympathy:'外包协警与营区离心', p6_barracks_flashpoint:'卫戍营区进入摊牌时刻',
  p6_garrison_refused_fire:'戒严封锁线士兵拒开枪', p6_garrison_obeyed:'戒严封锁线暂被军官稳住',
  p6_urban_rural_bridge:'城乡农资直供桥梁建成', p6_grain_road_contested:'城乡平价粮道遭黑恶围堵',
  p6_rural_supply_secured:'工农联防打通进城粮道', p6_rural_supply_broken:'城乡直供粮车半途受挫',
  p6_p2_grid_sovereign:'电网切入自主开源调度', p6_p2_grid_patchwork:'电网暂靠人工应急手调',
  p6_p2_grid_final_test:'微电网进入总并网大考', p6_p2_grid_consolidated:'自主微电网与能源公社定型', p6_p2_grid_fragile:'城市电网仍存脆弱隐患',
  p6_p2_open_audit:'启动工人公开核账反腐', p6_p2_closed_ranks:'特供苗头曾遭内部消化',
  p6_p2_commune_salary_vote:'公社薪金与罢免铁律表决', p6_p2_commune_rule_locked:'熟练工平均薪与随时罢免入章', p6_p2_commune_rule_diluted:'公社铁律遭折中或僵化削弱',
  p6_p2_intl_corridor:'跨海工团与替代航道破冰', p6_p2_intl_smuggle_trap:'一度受制灰色转口黑市',
  p6_p2_barter_summit:'跨海自主易货长约谈判', p6_p2_barter_established:'跨海自主易货长约落成', p6_p2_barter_stalled:'跨海易货协定受阻让利',
  p6_p2_peasant_trust:'农机换粮稳住自耕中农', p6_p2_market_stabilize:'粉碎粮道破坏筹建城乡集市',
  p6_p2_rural_alliance_solid:'城乡平价集市与工农联盟定型', p6_p2_rural_alliance_tense:'城乡联盟因冒进再起波澜',
  p6_p2_transparent_ledger:'反击粮仓合成假片心理战', p6_p2_media_battle_final:'敞门盘库后迎来传媒信息决战',
  p6_p2_info_sovereignty:'公共广电与人民信息防线建成', p6_p2_info_contested:'跨海心理战与信息争夺犹存',
  v9_a12_toxic_settled:'涂装园女工职业病获个案赔付', v9_a12_toxic_covered:'涂装园废气造假风波暂遭捂盖',
  v9_a12_toxic_exposed:'工业园有毒废气政商黑账曝光', v9_a12_dispatch_aid:'外包欠薪连带追偿与互助展开',
  v9_a12_dispatch_dispersed:'欠薪派遣工队伍遭拖延耗散', v9_a12_dispatch_united:'正式工与派遣工击穿假外包防线',
  v9_a12_rent_clash_active:'城中村租户反涨租互助网络成型', v9_a12_rent_evicted:'城中村打工租户遭暴力清退分散',
  v9_a12_medical_flashpoint:'医院外包护工倒地引爆医疗追问', v9_a12_hospital_hushed:'公立医院后勤外包风波暂被压下',
  v9_a12_transit_mutual:'公交停运期工友互助与司机建联', v9_a12_transit_broken:'融资平台停运风波遭敷衍平息',
  v9_a12_transit_revolt:'公交债务黑账曝光与义运震全城', v9_a12_esop_stalled:'员工持股拆工会法案陷程序拉锯',
  v9_a12_esop_passed:'假持股瓦解工会法案强行过关', v9_a12_esop_unmasked:'员工持股分化技工的画皮被剥穿',
  v9_a12_med_budget_blocked:'议会听证揭谎迫使医疗削减受阻', v9_a12_med_budget_passed:'公共医疗预算压缩案在妥协中通过',
  v9_a12_arb_court_set:'劳资和谐仲裁院在妥协中挂牌', v9_a12_arb_trap_exposed:'中派和谐仲裁院冷静期陷阱穿帮',
  v9_a12_youth_inquiry_active:'青年失业口径质询持续牵制官方', v9_a12_youth_spun:'青年失业风波被美化口径稀释',
  v9_a12_youth_truth_out:'就业口径美化穿帮且青年网扩大', v9_a12_enclave_audited:'免税飞地法案遇阻且回扣黑账入档',
  v9_a12_enclave_enacted:'跨国税收豁免飞地法案强行落地', v9_a12_enclave_resisted:'反跨国免税飞地战线击退买办游说',
  v9_a12_craft_cured:'城西片区完成公开与秘密双轨隔离', v9_a12_craft_lingers:'读报沙龙与核心混用隐患未根除',
  v9_a12_vetting_held:'党内坚守核心审查与外围分流铁律', v9_a12_vetting_diluted:'突击扩员致支部审查门槛松动',
  v9_a12_theory_grounded:'理论学习与一线厂务结合见效', v9_a12_theory_rift:'中央理论要求与地方实务仍有温差',
  v9_a12_press_independent:'党报编辑部守住独立口径拒当附庸', v9_a12_press_diluted:'带资网红介入冲淡刊物阶级锋芒',
  v9_a12_intranet_foiled:'企业内网监控插件与盲水印遭反制', v9_a12_intranet_traced:'企业内网监控插件捕获部分发帖线',
  v9_a12_dorm_shielded:'合租工人宿舍网顶住深夜联合摸排', v9_a12_dorm_breached:'物业与网格摸排重创城中村联络点',
  v9_a12_aid_fund_resilient:'互助经费扛住风控冻结完成抗封', v9_a12_aid_fund_choked:'互助户遭风控冻结重创外围经费',
  v9_a12_nightschool_clean:'工人免费夜校识破化解便衣摸底', v9_a12_nightschool_raided:'夜校暗桩风波引来治安查封施压',
  v9_a12_nightschool_tense:'夜校学员硬顶便衣后巷口盯梢升级',
  v9_a2_freeze_crackdown:'司法查封工会账户后互助转入地下', v9_a2_funds_shielded:'反罢工禁令下保住工友互助资金',
  v9_a2_funds_seized:'工会互助账户遭查封导致经费受损', v9_a2_depot_rescued:'便衣突袭前成功抢运互助粮油物资',
  v9_a2_depot_raided:'互助粮油仓库遭便衣查抄被迫停供', v9_a2_mole_cleared:'跨厂筹备会成功拔除警务暗桩内线',
  v9_a2_mole_lingers:'跨厂筹备会警务暗桩尚未彻底清除', v9_a2_corridor_linked:'港口码头与铁路编组站引爆跨业停运',
  v9_a2_corridor_united:'港铁跨行业工人结成联合行动战线', v9_a2_corridor_split:'港铁跨业声援分化未能形成持久合力',
  v9_a2_ban_bill_derailed:'议会关键设施禁止停工令遭挫搁浅', v9_a2_ban_bill_passed:'内阁强推关键设施禁止停工令过关',
  v9_a2_picket_kept:'拒绝对中派缴械并守住工人纠察权', v9_a2_picket_yielded:'妥协改组纠察队落入中派温和陷阱',
  v9_a3_power_metro_seized:'工人代表接管热电与地铁调度', v9_a3_power_metro_contested:'热电与地铁调度权仍陷拉锯',
  v9_a3_food_front_open:'城郊冷链粮库保供战线已启', v9_a3_coldchain_held:'工人保供委稳住冷链与粮仓',
  v9_a3_coldchain_strained:'冷链粮库告急且囤货外流未绝', v9_a3_rail_contraband_halted:'铁路干线截停外运军械与资本箱',
  v9_a3_rail_contraband_slipped:'特种货运编组趁夜突破编组站', v9_a3_picket_order_won:'工业区纠察驱离打手稳住街区',
  v9_a3_picket_clash_scarred:'工区夜斗扩大致商户心生戒备', v9_a3_peasant_grain_linked:'郊区农会护粮进城打通工农粮道',
  v9_a3_peasant_grain_blocked:'郊区囤粮进城受阻且城乡互信受损', v9_a3_garrison_contact:'首都警备旅下级军官密电接通',
  v9_a3_garrison_neutral:'警备旅基层官兵倾向守营中立', v9_a3_garrison_hostile:'警备旅试探走漏致营区戒备骤升',
  v9_a3_armored_coup_foiled:'沿线军民劝停装甲营粉碎广电政变', v9_a3_armored_coup_pressured:'装甲营逼近广电中心拉响戒严警报',
  v9_a3_midnight_sweep_evaded:'午夜清查扑空且地下枢纽毫发无损', v9_a3_midnight_sweep_hit:'公开联络处遭突袭清查牵连外围',
  v9_a3_fx_vault_defended:'空港地勤阻滞包机并锁住外汇底账', v9_a3_fx_vault_drained:'权贵包机强行起飞并带走大笔外汇',
  v9_a3_coalition_bait_smashed:'识破看守入阁与大赦诱饵保住罢工', v9_a3_coalition_bait_lingered:'看守内阁大赦承诺引发阵营动摇',
  v9_a3_consultative_boycotted:'粉碎中派全国协商圆桌交械图谋', v9_a3_consultative_stalled:'协商圆桌议程拖慢工农决断步伐',
  v9_a3_adventurism_checked:'刹住青年盲动强攻并转入枢纽部署', v9_a3_adventurism_flared:'激进支部擅自冲锋招致局部折损',
  v9_a3_hub_roster_checked:'秘密总指挥部完成七大枢纽密电核对', v9_a3_command_mesh_locked:'七大枢纽通信容灾与口令全线合拢',
  v9_a3_command_mesh_strained:'枢纽联络容灾尚存盲点待补强', v9_a3_wavering_resolved:'肃清临阵拖延论调并统一全党决断',
  v9_a3_wavering_leaked:'老干部临阵动摇风声外泄扰动军心',
  v9_p2_chem_audit_done:'化药厂规程复核与专技磨合', v9_p2_pipe_handover_open:'水暖地下管网清查并筹建接班',
  v9_p2_red_expert_succession:'红专双轨技校落地并稳住调度接班', v9_p2_red_expert_stalled:'技工调度接班受阻且传帮带尚有断层',
  v9_p2_bank_ledger_secured:'公营银行清算清单保卫成功并封堵外泄', v9_p2_bank_ledger_leaked:'部分银行清算资产明细遭暗中截流外泄',
  v9_p2_canteen_audit_logged:'区委小食堂专车风波核查建档', v9_p2_recall_precedent_set:'厂区质询罢免交锋并酝酿公开账本',
  v9_p2_open_points_ledger:'公房紧缺药推行全员公开积分账本', v9_p2_backdoor_allocation:'公房药品分配仍存暗箱与人情漏洞',
  v9_p2_maritime_embargo_hit:'海运停保封锁来袭并急辟替代航路', v9_p2_solidarity_convoy_docked:'跨海工会声援船队顺利靠港卸货',
  v9_p2_solidarity_convoy_strained:'跨海声援船队遭遇波折或礼遇失度', v9_p2_spares_localized:'机床医疗备件实现开源自主替代',
  v9_p2_spares_bottleneck:'精密机床医疗备件仍受卡脖子掣肘' })) flagLabels.set(key,label);

function fieldRecords(s: SimulationState): Pick<ClientViewModel,'regions'|'priorityRegionId'|'cadreRoster'|'latestEditorial'|'editorialArchive'|'lastEditorialTopic'|'lastEditorialChannel'|'internationalLamps'|'activeStoryLines'> {
  const world = s.international ?? createInternational(s);
  const worldKeys = ['globalCapitalCycle','hegemonPressure','foreignLaborWave','greatPowerRivalry'] as const;
  const archive = (s.editorialHistory ?? []).map(x => ({ turn:x.turn, issueNumber:x.issueNumber, topicId:x.topicId,
    stage:x.stage, kind:x.kind, publishedAtHour:x.publishedAtHour, verifiedReports:x.verifiedReports,
    headline: qualitative(x.headline), subhead: qualitative(x.subhead), leadBody: qualitative(x.leadBody),
    regimeCounterSpin: qualitative(x.regimeCounterSpin), impactNote: qualitative(x.impactNote) }));
  const flags = Object.entries(s.storyFlags ?? {}).filter(([,value]) => !!value).map(([key]) => flagLabels.get(key));
  return {
    regions: (s.regions ?? []).map(r => ({ id:r.id, name:qualitative(r.name), roleLabel:REGION_ROLE_LABELS[r.role], description:qualitative(r.description),
      statusLabel:statusNames[r.hubStatus], hubStatus:r.hubStatus,
      orgTier:tier(r.workerOrg,'仅有散线','班组相通','支部扎根'), unrestTier:tier(r.unrest,'街面平静','请愿渐密','停工蔓延'),
      regimeTier:s.phase===2?tier(r.supplyHealth,'服务缺口','部分承压','服务平稳'):tier(r.regimeControl,'岗哨空虚','巡查断续','军警严守'),
      ...(s.phase === 2 ? { supplyTier:tier(r.supplyHealth,'断供告急','配给吃紧','运转如常') } : {}) })),
    priorityRegionId:s.priorityRegionId ?? null,
    cadreRoster:(s.cadreRoster ?? []).map(c => {
      const spec = c.specialty ?? 'underground_network';
      const sec = c.secondarySpecialty;
      return {
        id:c.id, codename:qualitative(c.codename), title:qualitative(c.title), background:qualitative(c.background),
        specialty: spec,
        leanLabel:({orthodox:'正统理论派',mass_organizer:'群众组织者',militant_underground:'强硬保卫派',intellectual_critic:'批判监督派'})[c.ideologyLean],
        specialtyLabel: qualitative(phaseWorklineMeta(spec,s.phase).name),
        ...(sec ? { secondarySpecialty: sec, secondarySpecialtyLabel: qualitative(phaseWorklineMeta(sec,s.phase).name) } : {}),
        status:c.status, statusLabel:c.status==='hiding'&&s.phase===2?'暂离岗位':c.status === 'hiding' && c.onReserve ? '外地待命' : personnel[c.status], isReserve: Boolean(c.onReserve), assignedWorkline:c.assignedWorkline, bioNote:qualitative(c.bioNote),
        competenceTier:tier((c.competence - 50) * 2,'尚需带教','熟悉本行','能独当一面'), loyaltyTier:tier(c.loyalty,'去意已决','心有疑虑','立场坚定'),
        heatTier:s.phase===2?'历史记录已归档':c.exposureHeat >= 82 ? '随时可能失联' : tier(c.exposureHeat,'行踪隐蔽','有人打听','有人盯梢'),
        heatTone:s.phase===2?'calm':c.exposureHeat >= 75 ? 'danger' : c.exposureHeat >= 33 ? 'amber' : 'calm',
        ...(s.phase === 2 ? { corruptionTier:tier(c.corruptionDrift,'账目清白','优待渐多','私用成风') } : {}),
      };
    }),
    latestEditorial:archive.at(-1) ?? null, editorialArchive:archive, lastEditorialTopic:s.lastEditorialTopic, lastEditorialChannel:s.lastEditorialChannel,
    internationalLamps:[
      signal('cycle','海外景气',world.globalCapitalCycle + 50,['订单骤减','行情反复','订货回暖'],'看远洋货栈的订舱簿，比听商会致辞可靠。',true),
      signal('pressure','外部施压',world.hegemonPressure,['照常结算','授信收紧','禁运逼近'],'承兑行开始逐笔复核大宗货款。'),
      signal('solidarity','海外工潮',world.foreignLaborWave,['零星来信','工会声援','跨港联动'],'各港的拒运决议会影响军需合同。',true),
      signal('rivalry','列强裂痕',world.greatPowerRivalry,['口径一致','各打算盘','相互拆台'],s.phase === 2 ? '共同禁运的缺口要看各国船东是否肯接单。' : '贸易争端正沿着能源航线传导。',s.phase === 2),
    ].map((lamp,i) => ({ ...lamp, trend:indicatorTrend(s,worldKeys[i],world[worldKeys[i]]) })),
    activeStoryLines:[...new Set(flags.filter((x): x is string => !!x).map(qualitative))],
  };
}
const bias = (s: SimulationState) => s.p1.intelAccuracy < 65 ? 6 + (65 - s.p1.intelAccuracy) * 0.28 : 0;
const caution = (s: SimulationState) => bias(s) ? templates.optimisticDistortionPhrases[s.turn % 3] : '基层交叉复核';
type LampKey = keyof typeof templates.lampTemplates;
const labels: Record<LampKey, string> = {
  economicCrisis: '经济形势', spontaneity: '群众自发性', consciousness: '政治自觉', fatigue: '群众疲惫',
  partyHealth: '组织状况', regimeCohesion: '统治层裂痕', international: '国际声援',
  specialistStatus: '专家可用度', cityMaintenance: '城市维持', cadreCorruption: '干部腐化',
};
function lamp(key: LampKey, value: number, note = ''): QualitativeStatusLamp {
  const row = templates.lampTemplates[key].find(t => clamp(value) <= t.max)!;
  let tierText = row.tier, tone = row.tone as QualitativeStatusLamp['tone'], briefNote = row.note;
  if (key === 'specialistStatus' && value <= 15) {
    tierText = '技术交接中断'; tone = 'danger'; briefNote = '抢修单无人签收，值班记录出现整页空白。';
  } else if (key === 'cadreCorruption' && value >= 78) {
    tierText = '监督濒临失效'; tone = 'danger'; briefNote = '核账代表被挡在会议室外，特殊供应已成惯例。';
  }
  return { key, label: labels[key], tierText, tone, briefNote: briefNote + note };
}
function dossier(s: SimulationState, rows: ReturnType<typeof aggregateByClass> | ReturnType<typeof aggregateByOccupation>): QualitativeDossierEntry[] {
  return rows.map(({ id, name, population, choke }) => {
    const support = population.support + bias(s);
    const moodLevel: QualitativeDossierEntry['moodLevel'] = support < -45 ? 1 : support < -12 ? 2 : support < 18 ? 3 : support < 50 ? 4 : 5;
    const tierRow = templates.supportTiers[moodLevel - 1];
    const dominant = ideologies.reduce((a, b) => population.ideology[a] >= population.ideology[b] ? a : b);
    const gap = choke.support - population.support;
    const structure = gap > 5 ? '关键岗位比一般人群更积极。' : gap < -5 ? '关键岗位的态度尤其保留。' : '';
    return { id, name, moodLevel, tierLabel: tierRow.label, dominantIdeologyLabel: IDEOLOGY_LABELS[dominant],
      narrativeNote: tierRow.notes[s.turn % tierRow.notes.length] + structure, freshnessNote: caution(s) };
  });
}

// 只有推进周期时写信、投递和出队。视图读取本身始终无副作用。
import {teamDynamics} from './cadreRoster';
import {policySummary} from './policyModifiers';
export function publishReports(s: SimulationState, due: string[], briefing?: string, resolvedTurn = s.turn) {
  const { p1: p, turn } = s;
  const now = s.clock?.elapsedHours ?? 0;
  const lastDt = s.clock?.lastStepHours ?? 0;
  const feed: IntelReportItem[] = [];
  const push = (channel: IntelReportItem['channel'], sender: string, title: string, body: string,
    severity: IntelReportItem['severity'], reliabilityNote: string, msgTurn = turn) => {
    feed.push({ id: [msgTurn, s.history.length, channel, feed.length].join('-'), turn: msgTurn, channel, sender:qualitative(sender), title:qualitative(title),
      body:qualitative(body), severity, reliabilityNote:qualitative(reliabilityNote) });
  };
  const summary=policySummary(s as V4State);
  if(summary)push('event_outcome','基层核查组','制度执行回报',summary,'info','执行组回报');
  const readyToDeliver = (entry: SimulationState['delayedReportQueue'][number]) =>
    entry.deliverAtHour !== undefined ? entry.deliverAtHour <= now : entry.deliverOnTurn <= turn;
  for (const entry of s.delayedReportQueue) if (readyToDeliver(entry)) feed.push(entry.report);
  s.delayedReportQueue = s.delayedReportQueue.filter(entry => !readyToDeliver(entry));
  for (const log of s.recentResolvedLogs) push('event_outcome', '急件回执', log.title, log.narrative,
    log.outcomeGrade === 'prepared_win' ? 'positive' : log.outcomeGrade === 'declined' ? 'info' : 'warn', '执行组回报', log.turn ?? resolvedTurn);
  for (const title of due) push('security_alert', '值班台', title, '此前的隐患或变动已发生实际影响，请核对本期账目和联络记录。', 'critical', '已核实', resolvedTurn);
  if (s.parliament && lastDt > 0) {
    const freshNotices = s.parliament.notices.filter(n => n.atHour > now - lastDt && n.atHour <= now).slice(-3);
    for (const notice of freshNotices) {
      push('public_news', '议会观察席', '多党动态简报', notice.text, notice.text.includes('联席会') || notice.text.includes('撤回授权') ? 'positive' : 'info', '公开会议纪要', resolvedTurn);
    }
  }
  if (s.clock?.stage === 'act3b' && s.climax) {
    const latest = s.climax.rounds.at(-1);
    push('security_alert', '起义总值班室', latest ? `起义之夜 · 第 ${latest.round} 轮战报` : '起义之夜 · 动员令已签发',
      latest ? (latest.progress > 0 ? '部分战区夺权取得进展，仍须盯紧供能、清算与基层授权衔接。' : '本班次进展迟滞，多方仍在观望实效。')
        : '全党转入六小时一班的昼夜值班节奏，请围绕四项公共职能分清主次、稳住秩序。',
      latest && latest.progress <= 0 ? 'critical' : 'warn', '当班交接簿', resolvedTurn);
  }
  const wire = templates.satiricalNewsWire;
  const pool = s.phase === 2 ? wire.phase2 : p.economicCrisis < 35 ? wire.lowCrisis : p.economicCrisis < 65 ? wire.midCrisis : wire.highCrisis;
  push('public_news', '公开电讯', briefing ? '国情简报' : '本期新闻摘录', briefing ?? pool[(s.seed + turn) % pool.length], 'info', '公开报道', turn);
  const grassroots = lamp('consciousness', p.consciousness + bias(s));
  push('grassroots', '基层联络组', grassroots.tierText, grassroots.briefNote, 'info', caution(s), turn);
  const alarm = s.phase === 2 ? (s.p2.oldRemnantCounterattack > 65 ? '境外旧商会正在集中调动存货。' : '供电与粮仓调度仍需逐班复核。') :
    p.coupClock >= 65 ? '议会突然取消辩论，军方正在接管值班席。' : p.policeStingMeter > 45 ? '多地联络员同时报告异常盘查。' :
    p.undisciplinedRiotRisk >= 38 ? '商户开始关门，街头纠察已无法约束散队。' : '部分联络点的口头战报仍待核对。';
  const urgent = s.phase === 2 ? s.p2.oldRemnantCounterattack > 65 : p.coupClock >= 65 || p.policeStingMeter > 45 || p.undisciplinedRiotRisk >= 38;
  const delay = bias(s) ? (p.intelAccuracy < 40 ? 2 : 1) : 0;
  const report: IntelReportItem = { id: `watch-${resolvedTurn}-${s.history.length}`, turn: resolvedTurn, channel: 'security_alert', sender: '交叉核验组',
    title: '值班预警', body: alarm, severity: urgent ? 'critical' : 'info', reliabilityNote: delay ? '延迟送达，原报可能滞后' : '当期复核' };
  if (delay) {
    const dt = s.clock ? stepHours(s.clock) : 0;
    s.delayedReportQueue.push({ deliverOnTurn: turn + delay, ...(s.clock ? { deliverAtHour: now + delay * dt } : {}), report });
  } else feed.push(report);
  const a = s.international;
  if (a) {
    const pressure = a.hegemonPressure >= 65, labor = a.foreignLaborWave > 60;
    const rivalry = a.greatPowerRivalry > 57, recession = a.globalCapitalCycle < -25;
    // Routine bulletins run every third turn. Four entries keep the stride coprime to the pool size.
    const indices = pressure ? [0,6,9,14] : labor ? [1,3,7,10,15,18] : rivalry ? [2,11,13,6]
      : recession ? [5,16,9,14] : [4,8,12,17];
    if (pressure || labor || rivalry || recession || turn % 3 === 0) {
      const idx = indices[(s.seed + turn) % indices.length];
      push('international','跨海工讯','海外来电',wire.internationalWire[idx],
        pressure || (!labor && !rivalry && recession) ? 'warn' : labor ? 'positive' : 'info','多方转述', turn);
    }
  }
  if (s.phase === 1 && (p.fiscalDeficit ?? 0) >= 65) push('public_news','财务组','军饷延期','驻地商户不再赊账，军属挤满了财政分局门厅。','warn','多地核对', resolvedTurn);
  if (s.phase === 2) {
    for (const r of s.regions ?? []) if (vital(r) && r.supplyHealth < 45) {
      push('security_alert','市政值班台',r.name + '断供警报','本地公共服务承压，具体缺口需值班台确认。','critical','当班交接簿', resolvedTurn);
    }
    for (const c of s.cadreRoster ?? []) if (c.status === 'active' && c.corruptionDrift >= 35) {
      push('security_alert','工人核账组',c.title + '相关账务复核待办','估计存在账务复核需求，尚未经独立核实，不作个人违纪结论。','warn','账册待会签', resolvedTurn);
    }
    if (s.lifelines) {
      for (const id of ['power_cloud','payment_clearing','port_coldchain','medical_food'] as const) {
        const lf = s.lifelines[id];
        if (lf && lf.stability < 40) {
          push('security_alert','供应链值守台',lifelineMeta(s,id).name + '服务缺口警报','公共服务稳定度偏低，具体原因尚待核实。','critical','一线班组核报', resolvedTurn);
        }
      }
    }
  }
  if (s.lastBudget?.warnings.length) {
    push('hard_ledger', '财务核账组', '收支与排班告警', s.lastBudget.warnings.join(' '), 'warn', '账簿复核', resolvedTurn);
  }
  push('hard_ledger', '财务组', '联络与捐款复核', `小额捐款团体 ${donorGroups(s)} 组，累计失联 ${s.lostContactCount ?? 0} 处。`, 'info', '公开可验账簿', resolvedTurn);
  s.reportHistory = [...feed, ...s.reportHistory].slice(0, 80);
}

function fieldLamps(s: SimulationState): QualitativeStatusLamp[] {
  if (s.phase !== 1) return [];
  const p = s.p1, b = bias(s);
  const checks = uprisingChecks(s);
  const security = Math.max(p.leakBetrayalRisk, p.policeStingMeter * 0.7) - b;
  const hazard = security >= 58 ? 3 : security >= 38 ? 2 : security >= 22 ? 1 : 0;
  const mobilization = p.effectiveOrgPower + b;
  const rank = mobilization < 25 ? 0 : mobilization < 42 ? 1 : mobilization < 58 ? 2 : 3;
  const fieldNote = !checks.window ? '全国形势尚未形成决战窗口。' :
    !checks.scale ? '各地骨干与正式党员规模尚不足以承接全国调度。' :
    !checks.hubs ? '枢纽班组的承诺仍不牢靠。' : !checks.soldiers ? '基层军警的动摇尚不足以抵消上级命令。' :
    !checks.security ? '联络渠道有泄密迹象。' : !checks.awareness ? '支持眼前诉求的人多，愿意接管的人少。' :
    !checks.organization ? '各地都在响应，但统一调动仍有缺口。' : '各处回报相互印证，窗口仍可能随局势关闭。';
  return [
    { key: 'mobilization', label: '动员能力', tierText: ['各自为战', '局部呼应', '跨区联动', '指令畅通'][rank],
      tone: rank < 1 ? 'danger' : rank < 3 ? 'amber' : 'bright', briefNote: fieldNote + (b ? ' 基层估计可能偏高。' : '') },
    { key: 'security', label: '组织安全', tierText: ['联络稳定', '风声趋紧', '疑有泄露', '收网迫近'][hazard],
      tone: hazard === 0 ? 'calm' : hazard === 1 ? 'amber' : 'danger',
      briefNote: (p.coupClock >= 65 ? '戒严准备已进入最后阶段。' : '留意备用联络点与公开阵地之间的风险。') + (b ? ' 仍有回报未核实。' : '') },
  ];
}

function formatDeadline(hoursLeft: number) {
  if (hoursLeft <= 0) return '即将逾期';
  if (hoursLeft < 48) return `剩 ${Math.ceil(hoursLeft)} 小时`;
  return `剩 ${Math.ceil(hoursLeft / DAY)} 日`;
}

const METRIC_SOURCE_LABELS: Record<string, string> = {
  funds: '可用现款储备', economicCrisis: '经济危机形势', spontaneity: '群众自发情绪', consciousness: '群众政治自觉',
  fatigue: '群众承受度', partyPurity: '党内纯洁度', partyUnity: '党内团结度', undergroundResilience: '地下备份韧性',
  legalPresence: '合法阵地', peripheralCoverage: '外围组织覆盖', effectiveOrgPower: '跨区组织动员',
  soldierAlienation: '基层军警动摇', intelAccuracy: '情报核实度', cityMaintenance: '城市基础保供',
  specialistUsability: '专家配合度', newLaborDiscipline: '新劳动纪律', cadreCorruption: '干部作风审查',
  censorshipWall: '通信破封能力', rhetoricHypocrisy: '公开信誉', postWinRelaxation: '基层值守状态',
  systemIllusion: '社会舆论态势', parliamentaryArenaHeat: '议场态势', internationalProletariatSupport: '国际声援',
  oldRemnantCounterattack: '反扑压制', legalBaggage: '公开负担',
};

function prepSourceOf(c: CompiledEventDef['choices'][number]): string | undefined {
  if (c.rule.checkWorkline) return qualitative(WORKLINE_META[c.rule.checkWorkline].name);
  if (c.rule.checkMetric) return qualitative(METRIC_SOURCE_LABELS[c.rule.checkMetric] ?? '综合局势');
  return undefined;
}

export function buildActiveEvents(s: SimulationState, period?: ReturnType<typeof previewPeriod>): ActiveEventCardView[] {
  if (s.schemaVersion === 4 && s.eventInstances) {
    const v4 = s as V4State;
    const now = v4.clock.elapsedHours;
    const { plan, bill, work, draft, price, responseCash } = period ?? previewPeriod(v4);
    const locked = plan.eventLocked ?? { professionalStaff: 0, members: 0, helpers: 0 };
    const fixedTeamIds = new Set<string>();
    for (const k of worklines) for (const id of plan.standing.cadreTeamAssignments?.[k] ?? []) fixedTeamIds.add(id);
    const freeCentralCount = draft.cadreRoster.filter(c => c.status === 'active' && !fixedTeamIds.has(c.id)).length;
    const maxEventStaff = draft.organization.local.active + freeCentralCount;
    const afterEventsCap = {
      members: Math.max(0, plan.available.members - locked.members),
      helpers: Math.max(0, plan.available.helpers - locked.helpers),
      professionalStaff: Math.max(0, maxEventStaff - locked.professionalStaff),
    };
    const W = currencyBase(draft);
    return v4.eventInstances
      .filter(inst => {
        const e = eventById.get(inst.eventId);
        return !!e && e.phase === s.phase && e.minAct <= s.act && e.maxAct >= s.act && eventAllowed(s, e);
      })
      .map(inst => {
        const e = eventById.get(inst.eventId)!;
        return {
          id: e.id,
          instanceId: inst.id, ...eventTrack(e),
          deadlineLabel: formatDeadline(inst.expiresAtHour - now),
          title: qualitative(e.title),
          sender: qualitative(e.sourceSender),
          engineLabel: ENGINE_LABELS[e.engine],
          summary: qualitative(e.summary),
          declinePreview: (() => {
            const dp = declinePreviewFor(e);
            return { severity: dp.severity, riskLabel: qualitative(dp.riskLabel), riskNote: qualitative(dp.riskNote) };
          })(),
          responseRequirements: e.choices.map(c => {
            const info = getEventChoiceDemand(e.id,c.id);
            const demand = periodDemand(draft,info.demand,plan.hours);
            const id = `event:${inst.id}:${c.id}`;
            const assigned = plan.reservations.find(r => r.id === id);
            const estimatedCost = assigned ? bill.due[id] : responseCost(demand, price, W);
            const shortMembers = assigned ? assigned.members < demand.members : afterEventsCap.members < demand.members;
            const shortHelpers = assigned ? assigned.helpers < demand.helpers : afterEventsCap.helpers < demand.helpers;
            const shortStaff = assigned ? assigned.professionalStaff < demand.professionalStaff : afterEventsCap.professionalStaff < demand.professionalStaff;
            const shortCash = assigned ? (bill.paidRatio[id] ?? 0) < 1 : responseCash < estimatedCost;
            const canFulfill = assigned
              ? fulfillment(demand,assigned,bill.paidRatio[id] ?? 0) === 1
              : inst.openedAtHour <= now && inst.expiresAtHour - now >= demand.durationHours && plan.hours >= demand.durationHours
                && !shortMembers && !shortHelpers && !shortStaff && !shortCash;
            return { ...info, demand, estimatedCost, shortMembers, shortHelpers, shortStaff, shortCash, canFulfill };
          }),
          choices: e.choices.map(c => {
            const gap = prepScore(draft, c.rule, work) - (c.rule.threshold ?? 0);
            const succFunds = c.rule.successEffects?.funds ?? 0;
            return {
              id: c.id,
              label: qualitative(c.label),
              stanceHint: qualitative(c.stanceHint),
              prepAssessment: gap >= 0 ? '已有基础' : gap >= -partialPrepGap ? '尚欠火候' : gap >= -32 ? '准备薄弱' : '极易受挫',
              prepSourceLabel: prepSourceOf(c),
              ...(succFunds > 0 ? { hasCashReward: true } : {}),
              ...(succFunds < 0 ? { hasCashPenalty: true } : {}),
            };
          }),
        };
      });
  }
  return s.activeEventIds.filter(id => eventAllowed(s, eventById.get(id)!)).map(id => {
    const e = eventById.get(id)!;
    return {
      id, ...eventTrack(e), title: qualitative(e.title), sender: qualitative(e.sourceSender), engineLabel: ENGINE_LABELS[e.engine], summary: qualitative(e.summary),
      choices: e.choices.map(c => {
        const gap = prepScore(s, c.rule) - (c.rule.threshold ?? 0);
        return { id: c.id, label: qualitative(c.label), stanceHint: qualitative(c.stanceHint),
          prepAssessment: gap >= 0 ? '已有基础' : gap >= -partialPrepGap ? '尚欠火候' : gap >= -32 ? '准备薄弱' : '极易受挫',
          prepSourceLabel: prepSourceOf(c) };
      }),
    };
  });
}

function eventTrack(e:CompiledEventDef){
  const track=classifyEventTrack(e);
  return {track,trackLabel:qualitative(trackLabels[track]),isPoliticalStance:e.choices.some(c=>politicalStance(e,c))};
}
const effects:Record<WorklineId,string>={
  political_exposure:'提高政治自觉，削弱改良幻想',economic_agitation:'提高自发性与维权参与',
  underground_network:'增强地下韧性，降低泄密与收网风险',legal_platform:'扩大公开阵地和经营收入，也会加重合法包袱',
  hub_factory_cells:'增强枢纽组织力，抑制无纪律行动',rural_outreach:'扩大农村覆盖，改善城乡供给',
  military_infiltration:'提高基层离心度，削弱旧指挥链',peripheral_mutual_aid:'扩大外围覆盖，减轻疲惫',
  intel_audit_discipline:'提高情报真实度与审查能力，推进干训',interparty_diplomacy:'争取盟友基层，追究失信承诺',
  specialist_oversight:'提高专家可用度，压低怠工风险',city_supply_defense:'修复城市服务，缓解断供',
};
const channels:PressChannelId[]=['encrypted_mirror','factory_pamphlet','legal_tech_shell'];
function previewLines(s:V4State,o:V4TurnOrders){
  const period = previewPeriod(s,o);
  const { plan,work,bill,preview,draft } = period;
  const gap=preview.payableTotal-preview.plannedPayment;
  if(preview.expenses.emergencyResponses>0&&(gap>0||preview.operatingNet<0||preview.runwayMonths<2.2)){
    const original=previewPeriod(s,{...o,eventResponses:{},eventChoices:{}}).preview;
    const crowd=Math.max(0,gap-(original.payableTotal-original.plannedPayment));
    const amount=(n=0)=>n.toLocaleString('zh-CN')+' 元';
    preview.warnings.unshift('急件签批提醒 · 未签急件预计自由结余 '+amount(original.projectedSpendableCash)+
      (crowd?'，付款时将挤占常设线及培训等经费 '+amount(crowd):
       '，签后预计自由结余 '+amount(preview.projectedSpendableCash)+'，储备承压')+'。可改选轻档或暂缓。');
  }
  const pressChannelStatus=channels.map(channel=>{
    const left=(s.enemyOps?.sealedPressChannels[channel]??0)-s.clock.elapsedHours;
    return {channel,sealed:left>0,sealNote:qualitative(left>0?'渠道遭查封，距解封约 '+Math.ceil(left/DAY)+' 日':'发行渠道畅通')};
  });
  const blocked=pressChannelStatus.find(c=>c.channel===(o.editorialChannel??'encrypted_mirror'))?.sealed;
  const resById = new Map(plan.reservations.map(r => [r.id, r]));
  const dimensions=worklineDimensions(draft,plan,bill.paidRatio);
  const worklinePreviews=byLine<WorklinePreviewItem>(k=>{
    const a=plan.standing.allocations[k],dest=plan.standing.worklineFocusRegions?.[k];
    const focusRegionLabel=dest?qualitative(s.regions?.find(r=>r.role===dest)?.name??REGION_ROLE_LABELS[dest]):null;
    const teamIds = plan.standing.cadreTeamAssignments?.[k] ?? (plan.standing.cadreAssignments[k] ? [plan.standing.cadreAssignments[k]!] : []);
    const teamProfiles = draft.cadreRoster.filter(c => c.status === 'active' && teamIds.includes(c.id));
    const cadreCount = teamProfiles.length;
    const matchedSpecialtyCount = teamProfiles.filter(c => c.specialty === k || c.secondarySpecialty === k).length;
    const dynamics=teamDynamics(draft,k,teamProfiles);
    const crowdingWarning=dynamics.warning;
    const v=work[k],present=a.members+a.helpers+(a.localStaff??0)>0||cadreCount>0;
    const {localEfficiency:l,regionalBreadth:b,sustainedDepth:d}=dimensions[k];
    const powerLevel=!present||v<=0?0:b<.3||v<.36?1:b<.6||d<.42||v<.68?2:b<.82||d<.8||v<1?3:4;
    const lineRes = resById.get(k);
    const deployedMembers = lineRes?.members ?? 0;
    const deployedHelpers = lineRes?.helpers ?? 0;
    const deployedLocalStaff = Math.max(0, (lineRes?.professionalStaff ?? 0) - (lineRes?.centralIds.length ?? 0));
    const warnings:string[]=[];
    if(s.phase===1&&WORKLINE_META[k].phase===2)warnings.push('接管后开放');
    else if(present){
      if(cadreCount===0)warnings.push(s.phase===2?'暂缺主责人员，服务协调可能不足':SECRET_CORE_LINES.includes(k)?'秘密核心线缺职业革命家坐镇，易陷手工业风险':'无职业革命家坐镇，统筹效力折损');
      if(Math.min(bill.paidRatio[k],bill.paidRatio.infrastructure)<1)warnings.push('预算不足，欠付折损');
      if(!a.members&&!a.helpers)warnings.push('缺少实际出勤人手');
      if(powerLevel===4&&cadreCount<2)warnings.push('单人统筹接近上限，可增派专长骨干或转投薄弱线');
    }
    if(s.phase===1&&k==='political_exposure'&&blocked)warnings.push('发行渠道遭查封，仅少量私下传阅');
    if(s.phase===1&&k==='legal_platform'&&s.enemyOps?.publicAccountBanUntilHour>s.clock.elapsedHours)warnings.push('公域账号遭封禁，期间经营收入减半');
    const targetFactionLabel = s.phase===1&&k === 'interparty_diplomacy' && plan.standing.diplomacyTargetFaction
      ? `主攻瓦解${FACTION_META[plan.standing.diplomacyTargetFaction].name} · ` : '';
    const profile=tuning.work.profiles[k];
    const profileLabel=s.phase===2?phaseWorklineMeta(k,s.phase).costHint:!profile.helperRequired?(k==='military_infiltration'?'高危秘密驻点 · 重资深党员与专职':'精干技术核心 · 无需外围帮手'):
      profile.helperScale>=2000?'群众密集型 · 高度倚重外围帮手':profile.helperScale>=1300?'重人力产业线 · 需广泛党员与多地专职':'公开窗口 · 党员主办，帮手协作';
    const staffingGuide=s.phase===2?'按公共服务工作量配班，专业人员和复核人员保持职责明确':!profile.helperRequired?'以专职和老党员组队，留出机动人手':
      k==='rural_outreach'?'按农业就业规模铺设乡村驻点':k==='hub_factory_cells'?'按工业就业规模分设厂区班组':
      k==='economic_agitation'?'随城镇与服务业用工量补充一线班组':profile.helperScale>=2000?'以多地专职带队，优先补足轮班帮手':'先配编采与接待党员，再补发行帮手';
    const helperWarning=!profile.helperRequired&&a.helpers?(s.phase===2?'本线为专业服务线，普通外围班次不增效；可转投其他公共服务。':'本线为精干专业线，冗余外围帮手不增效且不收费，建议调往工厂、民生或互助线。'):null;
    return {profileLabel,staffingGuide,helperWarning,powerLevel,powerLabel:qualitative([present ? (s.phase===2?'服务尚未形成':'未形成有效战力') : '未派驻','局部试点','区域成网','跨区联动','全国纵深强劲'][powerLevel]),
      localEfficiency:l>=.9?'本处运转顺畅':l>=.5?'本处可照常办事':l>0?'本处人手或经费吃紧':'尚无有效班次',
      regionalBreadth:b>=.82?'可支撑全国多地':b>=.6?'可跨区协作':b>=.3?'可串联周边据点':b>0?'仅覆局部少数节点，大部分地区尚未铺开':'尚无完整驻地班组',
      sustainedDepth:d>=.8?'长期积累扎实':d>=.42?'已有连续积累':'尚待持续跟进',
      effectSummary:qualitative((focusRegionLabel?(s.phase===2?'服务地区：':'驻点强攻')+focusRegionLabel+' · ':'')+targetFactionLabel+(present?'':'派驻后可')+(s.phase===2?phaseWorklineMeta(k,s.phase).shortDesc:effects[k])),
      bottleneckWarning:warnings.length?qualitative(warnings.join('。')):null,focusRegionLabel,
      cadreCount, matchedSpecialtyCount, crowdingWarning,synergy:dynamics.synergy?'专长分工互补，交接顺畅。':undefined,
      deployedMembers, deployedHelpers, deployedLocalStaff};
  });
  const standingCentralSet = new Set<string>();
  for (const k of worklines) for (const cid of plan.standing.cadreTeamAssignments?.[k] ?? []) standingCentralSet.add(cid);
  const standingMembers = worklines.reduce((n, k) => n + plan.standing.allocations[k].members, 0);
  const standingHelpers = worklines.reduce((n, k) => n + plan.standing.allocations[k].helpers, 0);
  const standingLocal = worklines.reduce((n, k) => n + (plan.standing.allocations[k].localStaff ?? 0), 0);
  const standingDeployedMembers = worklines.reduce((n, k) => n + (resById.get(k)?.members ?? 0), 0);
  const standingDeployedHelpers = worklines.reduce((n, k) => n + (resById.get(k)?.helpers ?? 0), 0);
  const standingDeployedLocal = worklines.reduce((n, k) => {
    const r = resById.get(k);
    return n + (r ? Math.max(0, r.professionalStaff - r.centralIds.length) : 0);
  }, 0);
  const eventCentralUsed = plan.eventCentralUsed ?? 0;
  const eventLocalUsed = plan.eventLocalUsed ?? 0;
  const workforceBreakdown: WorkforceBreakdownView = {
    rosterMembers: draft.resources.members,
    rosterHelpers: draft.organization.helpers,
    rosterCentral: draft.organization.centralActive,
    rosterLocal: draft.organization.local.active,
    availableMembers: plan.available.members,
    availableHelpers: plan.available.helpers,
    availableCentral: draft.organization.centralActive,
    availableLocal: draft.organization.local.active,
    standingMembers,
    standingHelpers,
    standingCentral: standingCentralSet.size,
    standingLocal,
    standingDeployedMembers,
    standingDeployedHelpers,
    standingDeployedLocal,
    eventLockedMembers: plan.eventLocked?.members ?? 0,
    eventLockedHelpers: plan.eventLocked?.helpers ?? 0,
    eventLockedCentral: eventCentralUsed,
    eventLockedLocal: eventLocalUsed,
    freeCentral: Math.max(0, draft.organization.centralActive - standingCentralSet.size - eventCentralUsed),
    freeLocal: Math.max(0, draft.organization.local.active - eventLocalUsed - standingDeployedLocal),
    mobileMembers: plan.remaining.members,
    mobileHelpers: plan.remaining.helpers,
  };
  const stancePreviews = buildStancePreviews(draft, o, period.effective);
  const ready = canPublishEditorial(draft,work);
  // Mirror the two pre-inbox steps on the private budget copy only.
  advanceCyber(draft,work,plan.hours);
  publishTurnEditorial(draft,o,work);
  return { budgetPreview:preview, worklinePreviews, stancePreviews, pressChannelStatus, canPublishEditorial:ready,
    mobileRemaining:plan.remaining, eventLockedWorkforce:plan.eventLocked, worklineOverbooked:plan.worklineOverbooked,
    workforceBreakdown, liveDraft: draft, liveStanding: plan.standing,
    activeEvents:buildActiveEvents(s,period) };
}
export function turnSummary(prev:V4State,s:V4State,work:LineEffort,progress:string[]):TurnSummaryReport{
  const change=(n:number)=>n>0?'+'+n:String(n);
  const fmtSignedYuan=(n:number)=>(n>0?'+':n<0?'-':'')+Math.abs(Math.round(n)).toLocaleString('zh-CN')+' 元';
  const core=s.organization.centralActive, names=s.lastPromotionNames?.join('、');
  const leaders=(Object.keys(work) as WorklineId[]).filter(k=>work[k]>0).sort((a,b)=>work[b]-work[a]).slice(0,3);
  const main=leaders.map(k=>phaseWorklineMeta(k,s.phase).name).join('、')||'各线未形成有效出勤';
  const issue=s.editorialHistory?.at(-1);
  const arrow=(n:number)=>Math.abs(n)<1e-6?'→':n>0?'↑':'↓';
  const shifts: readonly (readonly [string, number])[] = s.phase===2?[['城市保供',s.p2.cityMaintenance-prev.p2.cityMaintenance],['干部腐化',s.p2.cadreCorruption-prev.p2.cadreCorruption],['劳动纪律',s.p2.newLaborDiscipline-prev.p2.newLaborDiscipline]] as const:
    [['群众自发性',s.p1.spontaneity-prev.p1.spontaneity],['政治自觉',s.p1.consciousness-prev.p1.consciousness],['警方收网',s.p1.policeStingMeter-prev.p1.policeStingMeter]] as const;
  const cashDelta = s.resources.funds - prev.resources.funds;
  const evLocked = s.workforcePlan?.eventLocked;
  const standingM = s.workforcePlan?.reservations.reduce((n,r) => n + (worklines.includes(r.id as WorklineId) ? r.members : 0), 0) ?? 0;
  const manpowerLine = evLocked && (evLocked.members > 0 || evLocked.helpers > 0 || evLocked.professionalStaff > 0)
    ? qualitative(`上期急件派出的 ${evLocked.members} 名党员、${evLocked.helpers} 名帮手${evLocked.professionalStaff > 0 ? `、${evLocked.professionalStaff} 名骨干` : ''}已全部归队；上期常设工作线实派 ${standingM} 名党员。`)
    : qualitative(`上期急件未额外抽调兵力；上期常设工作线实派 ${standingM} 名党员。`);
  const logs = s.recentResolvedLogs ?? [];
  const winN = logs.filter(l => l.outcomeGrade === 'prepared_win').length;
  const partN = logs.filter(l => l.outcomeGrade === 'partial_tradeoff').length;
  const failN = logs.filter(l => l.outcomeGrade === 'unprepared_backfire').length;
  const declN = logs.filter(l => l.outcomeGrade === 'declined').length;
  const evAdj = s.lastBudget?.eventAdjustment ?? 0;
  const digestParts = [
    winN ? `见效 ${winN}` : '',
    partN ? `部分/折中 ${partN}` : '',
    failN ? `受挫 ${failN}` : '',
    declN ? `暂不介入 ${declN}` : '',
  ].filter(Boolean);
  const eventDigestLine = logs.length > 0
    ? qualitative(`急件结案：${digestParts.join(' · ')}${evAdj !== 0 ? `（事件资金净实结 ${fmtSignedYuan(evAdj)}）` : ''}`)
    : undefined;
  return {turn:s.turn,
    resourceLine:qualitative(`核心骨干 ${change(core-prev.organization.centralActive)}（总 ${core} 人）${names?' · 晋升 '+names:''} · 正式党员 ${change(s.resources.members-prev.resources.members)} · 外围帮手 ${change(s.resources.helpers-prev.resources.helpers)} · 现款 ${fmtSignedYuan(cashDelta)}（结余 ${s.resources.funds.toLocaleString('zh-CN')} 元）`),
    worklineLine:qualitative([main,...progress].join(' · ')),pressLine:qualitative(issue?.turn===s.turn?issue.headline+' · '+issue.impactNote:'本期未刊发新报。'),
    enemyActionLines:s.enemyOps.recentActions.filter(a=>a.atHour>prev.clock.elapsedHours&&a.atHour<=s.clock.elapsedHours).map(a=>qualitative(a.title+' · '+a.detail+' '+a.counterHint)),
    shiftLine:qualitative(shifts.map(([label,n])=>label+' '+arrow(n)).join(' · ')),
    manpowerLine,
    ...(eventDigestLine ? { eventDigestLine } : {})};
}
export function buildClientView(state: SimulationState, previewOrders?: V4TurnOrders): ClientViewModel {
  const s = state, { p1: p, p2: q, turn } = s;
  const b = bias(s), note = b ? ' 线人可能偏乐观。' : '';
  const ourDonorGroups = donorGroups(s);
  const rivalCentristDonorGroups = Math.round(p.factionStrength.centrist_reformists * (0.55 + p.systemIllusion / 95));
  const v4Extra = s.schemaVersion === 4 ? (() => {
    const v4 = s as V4State;
    const { liveDraft, liveStanding, ...preview } = previewLines(v4, previewOrders ?? {});
    const sv = stageView(v4, liveDraft, liveStanding);
    const last=v4.lastTurnSummary;
    const lastTurnSummary=last?{
      turn:last.turn,resourceLine:qualitative(last.resourceLine),worklineLine:qualitative(last.worklineLine),
      pressLine:qualitative(last.pressLine),shiftLine:qualitative(last.shiftLine),enemyActionLines:last.enemyActionLines.map(qualitative),
      ...(last.manpowerLine ? { manpowerLine: qualitative(last.manpowerLine) } : {}),
      ...(last.eventDigestLine ? { eventDigestLine: qualitative(last.eventDigestLine) } : {}),
    }:undefined;
    const lb = v4.lastBudget;
    const monthly = v4.decisionMonthlyBudgets;
    // 只接受与当前最后一张账单同一结算时点、连续且不重复的自然月清单。
    const bills=lb&&monthly?.length&&monthly.length<=3&&monthly.at(-1)?.endsAtHour===lb.endsAtHour&&
      monthly.every((b,i)=>b.endsAtHour>b.startsAtHour&&(i===0||monthly[i-1].endsAtHour===b.startsAtHour)) ? monthly : lb?[lb]:[];
    const billSum=(get:(b:NonNullable<typeof lb>)=>number)=>bills.reduce((n,b)=>n+get(b),0);
    const betweenBills=bills.reduce((n,b,i)=>i===0?n:n+b.openingCash-bills[i-1].projectedClosingCash-(bills[i-1].eventAdjustment??0),0);
    const lastBudgetSummary: LastBudgetSummaryView | undefined = lb ? {
      operatingNet:billSum(b=>(b.operatingNet??(b.projectedClosingCash-b.openingCash-b.income.emergency))+(b.eventAdjustment??0))+betweenBills,
      principalRepaid:billSum(b=>b.principalRepaid??0),
      restrictedCash:v4.finance.restrictedCash,spendableCash:s.resources.funds-v4.finance.restrictedCash,
      runwayMonths:cashRunway(v4.finance,s.resources.funds,v4.clock.elapsedHours,lb.monthlyCommitments??preview.budgetPreview.monthlyCommitments),
      turn: last?.turn ?? Math.max(1, v4.turn - 1),
      periodDays: Math.round((lb.endsAtHour-bills[0].startsAtHour)/DAY),
      openingCash: bills[0].openingCash,
      totalIncome:billSum(b=>(b.income.publicAppropriation??0)+b.income.dues+(b.income.helperDonations??0)+b.income.legalBusiness+b.income.sympathizers+(b.income.eventGrants??0)+b.income.emergency),
      eventGrants:billSum(b=>b.income.eventGrants??0),
      payableTotal:billSum(b=>b.payableTotal),
      plannedPayment:billSum(b=>b.plannedPayment),
      unpaidObligations:billSum(b=>b.unpaidObligations),
      lostServices:billSum(b=>b.lostServices),
      eventAdjustment:billSum(b=>b.eventAdjustment??0)+betweenBills,
      closingCash: lb.projectedClosingCash + (lb.eventAdjustment ?? 0),
      eventCashLogs:bills.flatMap(b=>b.eventCashLogs??[]).map(item=>({...item,title:qualitative(item.title),choiceLabel:qualitative(item.choiceLabel)})),
      tagCashLogs:bills.flatMap(b=>b.tagCashLogs??[]).map(item=>({...item,title:qualitative(item.title),choiceLabel:qualitative(item.choiceLabel)})),
    } : undefined;
    return { ...sv, ...preview, lastTurnSummary, ...(lastBudgetSummary ? { lastBudgetSummary } : {}) };
  })() : {};
  const undergroundNodes = s.schemaVersion === 4
    ? Math.max(1, Math.round(p.undergroundResilience * Math.sqrt(Math.max(1, s.resources.cadres)) / 8))
    : Math.round(p.undergroundResilience * s.resources.cadres / 18);
  const baseView: ClientViewModel = {
    nationalProfile:buildNationalProfile(s),
    ...fieldRecords(s),
    turn, dateLabel: `第${Math.ceil(turn / 4)}年 · 第${(turn - 1) % 4 + 1}季度`, act: s.act, phase: s.phase,
    actLabel: templates.actLabels[s.act].replace(/^第.幕\s*·\s*/,''), countryId: s.countryId, countryName: qualitative(s.countryName), archetypeLabel: qualitative(s.archetypeLabel),
    resources: { cadres:s.resources.cadres, members:s.resources.members, helpers:s.resources.helpers, funds:s.resources.funds },
    maxRecommendedWorklines: Math.min(s.resources.cadres, 10),
    channelFeed: s.reportHistory.map(item => ({ id:item.id, turn:item.turn, channel:item.channel, severity:item.severity,
      sender:qualitative(item.sender), title:qualitative(item.title), body:qualitative(item.body), reliabilityNote:qualitative(item.reliabilityNote) })),
    hardLedger: { ourDonorGroups, rivalCentristDonorGroups, ourUndergroundNodes: undergroundNodes,
      lostContactCount: s.lostContactCount ?? 0, ledgerComment: ourDonorGroups > rivalCentristDonorGroups ? '小额捐款团体已超过中派。' : '中派的捐款网络仍不可小看。' },
    dualDossier: { byClass: dossier(s, aggregateByClass(s.popGroups)), byOccupation: dossier(s, aggregateByOccupation(s.popGroups)) },
    situationLamps: [lamp('economicCrisis', p.economicCrisis), lamp('spontaneity', p.spontaneity + b, note),
      lamp('consciousness', p.consciousness + b, note), lamp('fatigue', p.fatigue - b, note),
      lamp('partyHealth', Math.min(p.partyPurity, p.partyUnity) - p.leakBetrayalRisk / 4),
      lamp('regimeCohesion', p.bourgeoisChaos), lamp('international', p.internationalProletariatSupport), ...fieldLamps(s),
      signal('prices','物价与房租',p.inflationRate ?? 0,['物价平稳','菜价连涨','工资难抵口粮'],'市集和租户会逐周抄送价目。'),
      signal('outflow','资金外流',p.capitalFlight ?? 0,['汇兑如常','外币难求','存款外逃'],'离岸汇款挤占进口结算额度。'),
      signal('treasury','旧库收支',p.fiscalDeficit ?? 0,['拨款如期','拆借度日','欠饷停补'],'地方金库的拨款凭单与实发日期已分列登记。')],
    phase2Lamps: s.phase === 2 && q.unlocked ? [lamp('specialistStatus', q.specialistUsability - q.specialistSabotageRisk / 5),
      lamp('cityMaintenance', q.cityMaintenance), lamp('cadreCorruption', q.cadreCorruption)] : [],
    activeEvents: s.schemaVersion === 4 ? [] : buildActiveEvents(s),
    factionBriefs: factions.map(id => ({ id, name: FACTION_META[id].name, relation: p.factionRelations[id] })),
    lastStance: s.lastStance, lastFundraising: s.lastFundraising, partyRuleMode: p.partyRuleMode,
    cyberLamps: cyberLamps(s).map(item => ({ ...item, label: qualitative(item.label), tierText: qualitative(item.tierText), briefNote: qualitative(item.briefNote) })),
    lifelines: lifelineViews(s).map(item => ({ ...item, name: qualitative(item.name), stabilityTier: qualitative(item.stabilityTier),
      leverageTier: qualitative(item.leverageTier), sabotageTier: qualitative(item.sabotageTier), briefNote: qualitative(item.briefNote) })),
    priorityLifelineId: s.priorityLifelineId ?? null,
    ending: s.ending ? structuredClone(s.ending) : null,
  };
  const view = { ...baseView, ...v4Extra };
  for (const card of view.activeEvents) {
    card.id = clientEventKey(card.id);
    if (card.instanceId) card.instanceId = clientEventKey(card.instanceId);
    for (const req of card.responseRequirements ?? []) req.exclusionGroups = req.exclusionGroups.map(clientEventKey);
  }
  const meta = view.budgetPreview?.meta;
  if (meta) meta.activeGrantLabels = meta.activeGrantLabels.map(qualitative);
  if (view.ending) {
    for (const row of view.ending.history) row.keyEventTitles = row.keyEventTitles.map(qualitative);
    for (const fact of view.ending.causalAutopsy) fact.explanation = qualitative(fact.explanation);
  }
  return view;
}
