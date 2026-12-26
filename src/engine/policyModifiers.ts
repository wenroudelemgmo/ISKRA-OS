import type {V4State, LineEffort} from '../../data/schema/data_contract';
import {cap,MONTH} from './simulationClock';

const registry = {
  commune:['公社薪金限制了津贴，改制期间需留意技术交接。',2,'pay'],
  contract:['专家长约保住了值班人手，薪差由财政负担。',2,'pay'],
  hearing:['公开听证占用审查班次，基层开始追查错付。',2,''],
  ledger:['工农核账逐笔复查公款去向。',3,''],
  tax:['完税余粮入市，合作社收到更多自愿交售。',3,'food'],
  requisition:['统购先保城市，乡间惜售可能加重。',1,'food'],
  monopoly:['统一外贸结算，港口开始合并采购。',3,'trade'],
  concession:['租让缓解进口困难，部分收益留给外商。',2,'trade'],
  grid:['开源控制设备正在分站验收。',4,''],
  school:['技校带徒占用导师班次，毕业后才能补缺。',4,''],
  central:['统一复核减少了重复签批。',2,'rules'],
  autonomy:['分头议事增加了跨组交接。',2,'rules'],
  review:['基层复查正在清理积案。',2,'']
} as const;
export type PolicyId=keyof typeof registry;
type Id=PolicyId;
type Entry={id:Id;source:string;grade:string;receipt:string;at:number;target:number;m:number;ended?:number};
export interface PolicyState {version:1; legacy:'narrative_only'; entries:Partial<Record<Id,Entry>>; receipts:string[]}
export const emptyPolicies=():PolicyState=>({version:1,legacy:'narrative_only',entries:{},receipts:[]});
export const policyIds = Object.keys(registry) as PolicyId[];
const events:Record<string,Id>={
  'EV_P6_P2_08:A':'commune','EV_P6_P2_08:B':'commune','EV_P5_POLICY_07:A':'contract',
  'EV_V13_P2P_43:B':'hearing','EV_M2_04_OPEN_LEDGER_APP:A':'ledger','EV_M2_04_OPEN_LEDGER_APP:B':'ledger',
  'EV_V13_P2R_01:A':'tax','EV_V13_P2R_01:B':'tax','EV_V13_P2R_01:D':'requisition',
  'EV_V13_P2R_10:A':'monopoly','EV_V13_P2R_25:A':'concession',
  'EV_P6_P2_04:A':'grid','EV_V13_P2P_25:B':'school'
};
function enact(s:V4State,id:Id,source:string,grade:string,receipt:string,target:number){
  const p=s.policies??=emptyPolicies(), at=s.clock.elapsedHours;
  if(p.receipts.includes(receipt))return;
  const prev=p.entries[id], group=registry[id][2];
  if(group)for(const e of Object.values(p.entries))if(e.id!==id&&registry[e.id][2]===group&&e.target){
    e.ended=at;e.target=0;
  }
  p.receipts.push(receipt);
  p.entries[id]={id,source,grade,receipt,at,target:Math.max(prev?.target??0,target),m:prev?.m??0};
}
export function registerDecision(
  s:V4State,
  event:string,
  choice:string|undefined,
  grade:string,
  instance:string,
  successFlags?: Record<string, boolean | number | string>,
  failFlags?: Record<string, boolean | number | string>,
){
  if(!instance||!['full_success','partial_success'].includes(grade))return;
  const key=event+':'+choice, target=grade==='full_success'?1:.55;
  const hardcoded=events[key];
  if(hardcoded){
    enact(s,hardcoded,key,grade,'event:'+instance,target);
    return;
  }
  if(!successFlags)return;
  for(const [flagKey,flagVal] of Object.entries(successFlags)){
    if(!flagVal || !flagKey.startsWith('policy_enact:'))continue;
    if(failFlags && Object.hasOwn(failFlags,flagKey))continue;
    const pid = flagKey.slice('policy_enact:'.length) as Id;
    if(!Object.hasOwn(registry,pid))continue;
    enact(s,pid,key,grade,'event:'+instance+':'+pid,target);
  }
}
const practices:Record<string,Id>={formal_centralism:'central',factional_autonomy:'autonomy',
  grassroots_review:'review',frontline_probation:'review',p2_youth_tech_night_school:'school'};
export function recordPractice(s:V4State,action:string,effort:number){
  if(effort<=0)return;
  const id=practices[action];
  if(!id)return;
  const capped=cap(effort), prev=s.policies?.entries[id]?.target??0;
  if(prev>=capped-1e-6)return;
  enact(s,id,action,'executed',action+':'+s.clock.elapsedHours,capped);
}
export function maturePolicies(s:V4State,w:LineEffort,hours:number){
  for(const e of Object.values(s.policies?.entries??{})){
    const work=e.id==='school'||e.id==='grid'||e.id==='contract'?w.specialist_oversight:
      registry[e.id][2]==='food'?w.rural_outreach:registry[e.id][2]==='trade'?w.interparty_diplomacy:w.intel_audit_discipline;
    e.m+=(e.target*cap(work*1.5)-e.m)*-Math.expm1(-hours/(MONTH*registry[e.id][1]));
    if(!e.target&&e.m<1e-5)e.m=0;
  }
}
export function modifiers(s:V4State){
  // 制度能力存量按自然月平滑衰减，不再于改选瞬间归零；当期现金薪酬契约(pay)仍按现行有效制度即时切换。
  const m=(id:Id)=>s.policies?.entries[id]?.m??0;
  const activeM=(id:Id)=>{const e=s.policies?.entries[id];return e?.target?e.m:0};
  const exp=(x:number)=>Math.exp(Math.max(-.55,Math.min(.45,x)));
  const a=m('hearing'),b=m('ledger'),c=m('commune'),h=m('contract'),t=m('tax'),r=m('requisition');
  const distrust=(100-s.popGroups.middle_small_farmers.support)/200;
  const gap=c*(s.demographics?.expropriationProgress??0)*(1-(s.cyber?.digitalAuditCoverage??0)/100);
  const checks=.14*a+.12*b+.06*a*b, team=m('central')-m('autonomy');
  const effort=(id:Id)=>s.policies?.entries[id]?.target??0;
  return {errors:exp(-checks),corruption:exp(-checks-.12*c+.09*h-.07*m('review')),auditCost:exp(-.05*(effort('hearing')+effort('ledger'))),
    retention:exp(.15*h-.13*gap),pay:exp(.33*activeM('contract')-.1*activeM('commune')),equality:c-h,inventoryReview:gap,
    grain:exp(.06*t+.06*t*(s.demographics?.coopProgress??0)+.15*r-.09*r*distrust),
    rural:t-r*(1+distrust),hoarding:r*distrust,trade:exp(.11*m('monopoly')+.15*m('concession')),
    autonomy:m('monopoly')-m('concession'),grid:exp(.15*m('grid')),school:m('school'),
    friction:exp(-.11*team),infiltration:exp(-.09*team-.11*m('review')),security:exp(.04*team)};
}
export function validatePolicies(s:V4State){
  const p=s.policies;
  if(!p)return;
  const active=new Set<string>();
  if(p.version!==1||new Set(p.receipts).size!==p.receipts.length)throw Error('制度回单重复或版本错误');
  for(const [k,e] of Object.entries(p.entries)){
    if(!Object.hasOwn(registry,k)||k!==e.id||!p.receipts.includes(e.receipt)||cap(e.m)!==e.m||cap(e.target)!==e.target||
      !Number.isSafeInteger(e.at)||e.at>s.clock.elapsedHours||e.at<0)throw Error('制度登记缺损');
    if(e.ended!==undefined&&(!Number.isSafeInteger(e.ended)||e.ended<e.at||e.ended>s.clock.elapsedHours))throw Error('制度终止时点缺损');
    const group=registry[e.id][2];
    if(e.grade==='executed'){
      if(practices[e.source]!==e.id||e.receipt!==e.source+':'+e.at)throw Error('执行凭证缺损');
    }else if(!['full_success','partial_success'].includes(e.grade)||(!events[e.source]&&!e.receipt.startsWith('event:')))throw Error('制度来源不符');
    if(group&&e.target){
      if(active.has(group))throw Error('互斥制度重复生效');
      active.add(group);
    }
  }
}
export function policySummary(s:V4State){
  const entries=Object.values(s.policies?.entries??{});
  const list=entries.filter(e=>e.target&&e.m>.01).sort((a,b)=>b.at-a.at);
  const ended=entries.filter(e=>!e.target&&e.ended!==undefined&&e.m>.05).sort((a,b)=>(b.ended??0)-(a.ended??0))[0];
  return (list.some(e=>e.id==='ledger')&&list.some(e=>e.id==='hearing')?'听证和公开账册相互印证，错付风险进一步回落。':'')+
    list.slice(0,2).map(e=>registry[e.id][0]).join('')+
    (ended?'前项过渡制度已终止，既有执行惯性正在逐月消退。':'');
}
