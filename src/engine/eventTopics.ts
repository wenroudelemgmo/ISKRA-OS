import type { CompiledEventDef } from '../../data/schema/data_contract';

export type Domain = 'A'|'I'|'S'|'M'|'G';
const topics: [Domain,string,RegExp][] = [
  ['S','照护家政',/护工|照护|护理|家政|养老院|保姆|托育|幼儿园/],
  ['S','酒店保洁',/酒店|宾馆|保洁|清洁工|干洗|物业|景区/],
  ['S','餐饮',/茶饮|奶浆|奶茶|餐饮|餐厅|后厨|厨房|饭店/],
  ['S','商超零售',/商超|超市|零售|便利店|店员|商场|批发市场|连锁店|生鲜|收银/],
  ['S','客服外包',/客服|呼叫中心|内容审核|标注园|服务外包/],
  ['S','公共服务',/医院|医疗|诊所|学校|教师|医生|护士|银行网点/],
  ['S','平台零工',/零工|网约|快递|骑手|外卖|配送员|跑单|平台工|灵活就业/],
  ['S','运输仓储',/公交|货车|卡车|重卡|出租车|司机|仓储/],
  ['I','加工制造',/加工厂|工业|制造|机床|工厂|车间|钢厂|车企|代工|流水线|化工|厂区|产业园|厂房|炼钢|重工|工地/],
  ['I','能源矿业',/煤矿|矿山|矿工|矿井|电厂|电网|能源|变电|停电|限电|石油|油田|炼油|天然气/],
  ['I','枢纽',/港口|码头|铁路|枢纽|通信塔|电站/],
  ['A','种养',/农民(?!工)|农业|农户|小农|庄稼|农场|耕地|佃农|渔民|渔船|养殖|牧民|种子|农资|农机|化肥|果农|稻田/],
  ['A','乡村粮运',/农村|乡村|村社|村民|粮仓|农产品|粮食收购|征地|粮商/],
  ['M','金融',/汇率|外汇|债务|国债|股市|债市|银行|贷款|金融|挤兑|理财|流动性|信贷|房贷|利率|基金/],
  ['M','宏观',/通胀|通缩|物价|财政|紧缩|资本外逃|失业潮|经济危机/],
  ['G','议会',/议会|议员|法案|选举|听证/],
  ['G','反扑',/警察|查封|封禁|逮捕|镇压|军警/],
  ['G','组织',/党内|路线|支部|组织|干部/],
  // v15 扩展全社会细分题材标签（置于原有 18 条之后，保持存量 1,995 卡主域兼容，同时丰富万卡轮换去重）
  ['I','航天科技',/航天|火箭|卫星|空间站|发射场|测控|宇航|深空|轨道/],
  ['I','科研计量',/科研|研究所|研究院|实验室|芯片|半导体|校准|计量|论文|撤稿|仪器|专利/],
  ['S','学生青年',/学生|高校|大学|中学|学费|技校|毕业生|校园|学贷|考研|实习/],
  ['S','无障碍保障',/无障碍|残障|残疾|盲文|手语|轮椅|康复/],
  ['S','文化档案',/文艺|剧院|剧团|图书馆|博物馆|档案馆|出版|影视|乐团|书店/],
  ['S','住房租约',/住房|房租|租房|公租|房东|烂尾|拆迁|城中村/],
  ['G','官僚讽刺',/上访|形式主义|文山会海|填表|留痕|层层加码|一刀切|踢皮球|摆拍|作秀|浮夸|造假|报喜|荒诞|假账|巡视/],
];
const cache=new WeakMap<CompiledEventDef,{domain:Domain,tags:string[]}>();
export function eventTopic(e:CompiledEventDef){
  const known=cache.get(e);
  if(known)return known;
  const family=e.id.split('_')[2];
  const fixed:Record<string,Domain>={AGR:'A',SRV:'S',GIG:'S',FIN:'M',PARL:'G',CRK:'G',POL:'G',UFR:'G',FND:'G'};
  const matches=topics.filter(([, ,re])=>re.test(e.title));
  const domain:Domain=fixed[family]??(/^EV_P5_(PARL|POLICY|CRACK)|FAKE_COURIER/.test(e.id)||/^(议会|党内|国会)/.test(e.title)?'G':matches[0]?.[0]??'G');
  const tags=matches.map(t=>t[1]);
  const n=Number(e.id.split('_').at(-1));
  if(family==='SRV'&&n<=20)tags.unshift(['餐饮','商超零售','照护家政','酒店保洁','客服外包'][Math.floor((n-1)/4)]);
  if(!tags.length)tags.push(family==='GIG'?'平台零工':family==='AGR'?'乡村生产':family==='SRV'?'生活服务':family);
  const result={domain,tags:[...new Set(tags)]};
  cache.set(e,result);
  return result;
}
