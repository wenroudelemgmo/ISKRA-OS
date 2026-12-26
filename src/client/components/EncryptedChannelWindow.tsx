import React, { useState } from 'react';
import type {
  ClientViewModel,
  IntelReportItem,
  QualitativeStatusLamp,
  RegionHubStatus,
} from '@data/schema/data_contract';
import { soundManager } from '@client/audio/soundManager';

interface EncryptedChannelWindowProps {
  view: ClientViewModel;
}

type ChannelTab = 'feed' | 'dossier' | 'national' | 'network' | 'profile';
type DossierMode = 'class' | 'occupation';
type FeedFilter = 'all' | IntelReportItem['channel'];

const CHANNEL_LABELS: Record<IntelReportItem['channel'], string> = {
  grassroots: '基层密报',
  hard_ledger: '侧面硬账',
  public_news: '公开舆情',
  security_alert: '安全告警',
  international: '国际中继',
  event_outcome: '决策回执',
};

const HUB_BADGE: Record<RegionHubStatus, { text: string; color: string; bg: string }> = {
  regime_held: { text: '旧署把持', color: '#f87171', bg: 'rgba(153, 27, 27, 0.35)' },
  contested: { text: '双方拉锯', color: '#fbbf24', bg: 'rgba(146, 64, 14, 0.35)' },
  strike_paralyzed: { text: '罢工停摆', color: '#60a5fa', bg: 'rgba(30, 64, 175, 0.35)' },
  committee_controlled: { text: '委员会接管', color: '#4ade80', bg: 'rgba(22, 101, 52, 0.38)' },
};

const LAMP_GROUPS: Array<{
  key: NonNullable<QualitativeStatusLamp['group']>;
  title: string;
  cls: string;
}> = [
  { key: 'climax', title: '起义之夜四大战区实时监测', cls: 'consolidation' },
  { key: 'consolidation', title: '新政权保供巩固核心态势', cls: 'consolidation' },
  { key: 'masses', title: '群众情绪与政治自觉', cls: 'masses' },
  { key: 'economy', title: '宏观政治经济与财政危机', cls: 'economy' },
  { key: 'regime', title: '统治阶级态势与军警动向', cls: 'regime' },
  { key: 'international', title: '国际局势与无产阶级声援', cls: 'international' },
];
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七'];

function renderTrend(trend?: QualitativeStatusLamp['trend']) {
  if (!trend) return null;
  const glyph = trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→';
  return (
    <span className={`trend-tag ${trend}`} title={trend === 'up' ? '较上期上升' : trend === 'down' ? '较上期回落' : '较上期持平'}>
      {glyph}
    </span>
  );
}

const denominatorLabels = { employed: '就业人口', laborForce: '劳动力', total: '全国总人口' };
type Denominator = keyof typeof denominatorLabels;
const countText = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' 万人';

export function NationalRegister({ profile, initial = 'employed' }: {
  profile: ClientViewModel['nationalProfile']; initial?: Denominator;
}) {
  const [denominator, setDenominator] = useState<Denominator>(initial);
  const d = profile.demographics;
  const ownership=profile.ownership;
  const ownershipLabels=['公有控股单位','合作经营单位','私营小商品与个体','混合与过渡单位','未核定'];
  const industryLabels: Array<[keyof typeof profile.industryCurrent, string]> = [
    ['core_heavy_energy', '核心重工与能源'],
    ['general_mfg_construction', '一般制造与建筑'],
    ['vital_hubs_grid_port_net', '电网、港口与通信枢纽'],
    ['primary_agri_mining', '农业、粮食与矿产'],
    ['services_public_security', '民生与公共服务'],
    ['virtual_finance_realestate', '金融地产与虚拟食利部门'],
  ];
  const peopleText=(n:number)=>Math.round(n*10000).toLocaleString('zh-CN')+' 人';
  const signed=(v:number)=>{const c=Math.abs(v)<0.005?0:v;return (c>0?'+':c<0?'−':'')+Math.abs(c).toFixed(2);};
  function changes(value:number,base:Denominator|'adults',read:(c:typeof profile.base)=>number,isTotal=false){
    const diff=(x:typeof profile.base)=>isTotal
      ? signed(value-read(x))+' 万人（'+signed(100*(value-read(x))/Math.max(1e-6,read(x)))+'%）'
      : signed(value-read(x))+' 万人 / '+signed(100*(value/d[base]-read(x)/x[base]))+' 个百分点';
    return <small className="register-change">较建档 {diff(profile.base)}<br/>{profile.yearly?'较一年前 '+diff(profile.yearly):<span title="自建档或旧档迁入起满十二个月后自动生成同比">暂无同比</span>}</small>;
  }
  function rows(key:'sectors'|'occupations'|'employmentStatus'|'livelihoods', labels: string[], notes: string[], base: Denominator) {
    const counts=key==='livelihoods'?profile.livelihoods:d[key];
    return counts.map((n, i) => (
      <div key={labels[i]} className="register-row">
        <b>{labels[i]}</b><strong>{countText(n)}</strong>
        <span>占{denominatorLabels[base]} {(n * 100 / d[base]).toFixed(1)}%</span>
        <small>{notes[i]}</small>
        {changes(n,base,x=>x[key][i])}
      </div>
    ));
  }
  return (
    <article className="national-register">
      <h3>国情、产业资源与人口阶级普查底册</h3>
      <p><b>{profile.countryName}</b> · 截至 {profile.asOf} · 动态国情核算</p>
      <p>在业和失业占劳动力，劳动参与率以成年人为分母，其余占总人口。同比取一年前最近的完整建档月。各表独立估算，人数不可跨表相加。</p>
      <div className="register-totals">
        {([['总人口','total','total'],['成年人口','adults','total'],['劳动力','laborForce','adults'],
          ['在业人口','employed','laborForce'],['失业人口','unemployed','laborForce'],['非劳动力（含未成年）','outsideLaborForce','total']] as const)
          .map(([label,key,base])=><div key={key}>{label}<strong>{countText(d[key])}{key==='total'?'':' · '+(100*d[key]/d[base]).toFixed(2)+'%'}</strong>{changes(d[key],base,x=>x[key],key==='total')}</div>)}
      </div>
      <p>估计名义月薪中位数 {profile.wage.toLocaleString('zh-CN')} 元 · 按建档基价折算的实际月薪 {profile.realWage.toLocaleString('zh-CN')} 元</p>
      <h4>产业就业</h4>
      {rows('sectors', ['农业', '工业', '服务业'],
        ['核对农忙时段和粮食收购日。', '排班要兼顾连续生产及检修。', '分散网点应预留流动联络人手。'], 'employed')}
      {profile.industryBeforeReform && (
        <section aria-label="六大产业产出比重变化">
          <h4>国民经济产业结构（去金融泡沫化对照）</h4>
          {industryLabels.map(([k, label]) => {
            const cur = profile.industryCurrent[k];
            const pre = profile.industryBeforeReform![k];
            const diff = cur - pre;
            return (
              <div key={k} className="register-row">
                <b>{label}</b>
                <strong>{cur.toFixed(1)}%</strong>
                <span>改制前 {pre.toFixed(1)}%（{signed(diff)} 个百分点）</span>
              </div>
            );
          })}
        </section>
      )}
      <h4>关键产业与储备</h4>
      <p>进口依赖按该品国内用量估算。缓冲期按无新到货、照常用料计。</p>
      {profile.resources.map(r => <div className="register-row" key={r.product}>
        <b>{r.product}</b><strong>进口 {r.importDependence}%</strong><span title="按基准月耗计算，地区仓库和在途货物另计">上游储备 {r.bufferMonths.toFixed(2)} 个月</span>
        <small>{r.change}</small>
        <small>{r.role} · {r.impact}</small>
      </div>)}
      <h4>职业构成</h4>
      <div className="record-files" role="group" aria-label="职业占比口径">
        {(Object.keys(denominatorLabels) as Denominator[]).map(k =>
          <button type="button" key={k} data-sfx="none" aria-pressed={denominator === k}
            className={'retro-btn small ' + (denominator === k ? 'active-toggle' : '')}
            onClick={() => setDenominator(k)}>占{denominatorLabels[k]}</button>)}
      </div>
      {rows('occupations', ['管理、专业与技术', '文书、服务与销售', '技工与设备操作', '基础职业及农林渔熟练人员'],
        ['安排会计、医护和技术核查时须细分专长。', '柜台、仓管和街面服务应错峰轮班。', '核实关键设备是否有人接班。',
          '此栏合并多种职业，不能全按农户安排。'], denominator)}
      <p>按国际职业分类 2008 年版合并为第 1–3、4–5、7–8 和 6 与 9 类。只统计在业者，后一组未分报。</p>
      <h4>就业身份</h4>
      {rows('employmentStatus', ['工资雇员', '雇主', '其余自营', '家庭帮工'],
        ['核对发薪日和欠薪。', '核实雇用关系。', '核对周转与租金。', '照顾家庭内无薪劳动。'], 'employed')}
      {ownership&&<section aria-label="经营单位控制形态登记">
        <h4>所有制改造与经营单位控制形态（仅在业人口）</h4>
        <p>
          大资本与地主剥夺进度 <strong>{(ownership.expropriationProgress * 100).toFixed(0)}%</strong> ·
          农业与手工业合作化 <strong>{(ownership.coopProgress * 100).toFixed(0)}%</strong>
          {ownership.emigrated > 0 ? ` · 旧统治阶层外逃离境 ${ownership.emigrated.toLocaleString('zh-CN')} 人` : ''}
        </p>
        {ownership.totals.map((n,i)=><div className="register-row" key={ownershipLabels[i]}>
          <b>{ownershipLabels[i]}</b><strong>{peopleText(n)}</strong>
          <span>占在业人口 {d.employed>0?(100*n/d.employed).toFixed(2):'0.00'}%</span>
        </div>)}
        <p>{ownership.note} 国企工资雇员仍列工资雇员；此栏不能代替财产或政治身份调查。</p>
        <details>
          <summary>按行业及就业身份展开登记明细（人）</summary>
          {ownership.rows.map(row=><div className="register-row" key={row.label}>
            <b>{row.label}</b><strong>{peopleText(row.total)}</strong>
            <small>{row.people.map((n,i)=>ownershipLabels[i]+' '+peopleText(n)).join(' · ')}</small>
          </div>)}
        </details>
      </section>}
      <h4>阶级与主要生计关系</h4>
      {rows('livelihoods', ['主要靠出售劳动力', '无常雇个体与家庭自营', '主业雇工经营（估计）', '混合、待业与非劳动力'],
        ['停工时先查误工缺口。', '互助金应兼顾停业和原料支出。', '雇用关系与财产收入须分别核对。',
          '分别走访待业者、退休者与照护家庭。'], 'total')}
      <p>按个人主业和经营控制权估算。暂按雇员中 96% 以工资为生，自营与家庭帮工中 90% 主要靠自家劳动，
        雇主按雇工经营计，其余并入混合及未就业组。财产收入未单独调查。生计关系不能代替本人意见。</p>
    </article>
  );
}

export const EncryptedChannelWindow: React.FC<EncryptedChannelWindowProps> = ({ view }) => {
  const [tab, setTab] = useState<ChannelTab>('feed');
  const [dossierMode, setDossierMode] = useState<DossierMode>('class');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [latestTurnOnly, setLatestTurnOnly] = useState<boolean>(false);

  const latestFeedTurn = view.channelFeed.reduce((maxT, item) => Math.max(maxT, item.turn), 0);
  const filteredFeed = view.channelFeed.filter((item) => {
    if (filter !== 'all' && item.channel !== filter) return false;
    if (latestTurnOnly && item.turn < Math.max(1, latestFeedTurn - 1)) return false;
    return true;
  });

  const dossierList =
    dossierMode === 'class' ? view.dualDossier.byClass : view.dualDossier.byOccupation;

  const regions = view.regions ?? [];
  const intlLamps = view.internationalLamps ?? [];
  const cyberLamps = view.cyberLamps ?? [];
  const lifelines = view.lifelines ?? [];
  const stageLamps = (view.stageLamps ?? [...view.situationLamps, ...view.phase2Lamps]).filter((l) => l.group !== 'party');
  const networkSummary = view.networkSummary ?? [];
  const summary = view.lastTurnSummary;

  const renderLampCard = (lamp: QualitativeStatusLamp, isPhase2Style = false) => (
    <div
      key={lamp.key}
      className="lamp-card"
      style={isPhase2Style ? { borderColor: '#4c252b', background: '#171316' } : undefined}
    >
      <div className="lamp-header">
        <span style={{ fontWeight: 700, fontSize: 12.5 }}>
          <span className={`lamp-dot ${lamp.tone}`} />
          {lamp.label}
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>
          {lamp.tierText}
          {renderTrend(lamp.trend)}
        </span>
      </div>
      <div style={{ fontSize: 11.5, color: '#b5c4d4', lineHeight: 1.45 }}>{lamp.briefNote}</div>
    </div>
  );

  return (
    <div className="win-pane-shell">
      <div className="win-pinned-header">
        <div
          className="summary-pill-row"
          title={`公开可核对硬账（不随基层报喜不报忧失真）：${view.hardLedger.ledgerComment}`}
        >
          <span className="summary-stat">
            <span className="k">我方捐款组</span>
            <span className="v" style={{ color: '#4ade80' }}>{view.hardLedger.ourDonorGroups}</span>
          </span>
          <span className="summary-stat">
            <span className="k">中派捐款组</span>
            <span className="v" style={{ color: '#fbbf24' }}>{view.hardLedger.rivalCentristDonorGroups}</span>
          </span>
          <span className="summary-stat">
            <span className="k">地下节点</span>
            <span className="v" style={{ color: '#60a5fa' }}>{view.hardLedger.ourUndergroundNodes}</span>
          </span>
          <span className="summary-stat">
            <span className="k">累计失联</span>
            <span className="v" style={{ color: view.hardLedger.lostContactCount > 0 ? '#f87171' : '#94a3b8' }}>
              {view.hardLedger.lostContactCount}
            </span>
          </span>
        </div>

        <div className="tab-bar" style={{ marginBottom: 0, paddingBottom: 0, borderBottom: 'none' }}>
          <button type="button" className={`tab-btn ${tab === 'feed' ? 'active' : ''}`} onClick={() => { soundManager.play('tick'); setTab('feed'); }}>
            密报 ({view.channelFeed.length})
          </button>
          <button type="button" className={`tab-btn ${tab === 'national' ? 'active' : ''}`} onClick={() => { soundManager.play('tick'); setTab('national'); }}>
            社会与敌情
          </button>
          <button type="button" data-sfx="none" className={`tab-btn ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
            国情与产业
          </button>
          <button type="button" className={`tab-btn ${tab === 'dossier' ? 'active' : ''}`} onClick={() => { soundManager.play('tick'); setTab('dossier'); }}>
            人群摸底
          </button>
          <button type="button" className={`tab-btn ${tab === 'network' ? 'active' : ''}`} onClick={() => { soundManager.play('tick'); setTab('network'); }}>
            地区与命脉
          </button>
        </div>
      </div>

      {/* 下方独立滚动区 */}
      <div className="win-scroll-area">
        {tab === 'profile' && <NationalRegister profile={view.nationalProfile} />}
        {tab === 'feed' && (
          <div>
            {summary && (
              <div className={`turn-summary-card ${summary.enemyActionLines.length > 0 ? 'has-raid' : ''}`}>
                <div style={{ fontWeight: 700, color: summary.enemyActionLines.length > 0 ? '#fca5a5' : '#86efac', marginBottom: 3 }}>
                  第 {summary.turn} 期推进战果与统治阶级反扑总账
                </div>
                <div style={{ color: '#f1f5f9' }}>{summary.resourceLine}</div>
                {summary.manpowerLine && (
                  <div style={{ color: '#86efac', fontSize: 11, marginTop: 2 }}>
                    兵力归队：{summary.manpowerLine}
                  </div>
                )}
                {summary.eventDigestLine && (
                  <div style={{ color: '#fcd34d', fontSize: 11, marginTop: 2 }}>
                    {summary.eventDigestLine}
                  </div>
                )}
                <div style={{ color: '#cbd5e1', fontSize: 11, marginTop: 2 }}>
                  工作线进展：{summary.worklineLine}
                </div>
                <div style={{ color: '#fde68a', fontSize: 11, marginTop: 2 }}>
                  报刊反响：{summary.pressLine}
                </div>
                <div style={{ color: '#93c5fd', fontSize: 11, marginTop: 2 }}>
                  核心风向：{summary.shiftLine}
                </div>
                {summary.enemyActionLines.map((line, idx) => (
                  <div key={idx} className="enemy-strike-alert">
                    ⚡ 敌方主动反扑：{line}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 7 }}>
              {(['all', 'event_outcome', 'security_alert', 'grassroots', 'public_news', 'hard_ledger', 'international'] as FeedFilter[]).map(
                (f) => (
                  <button
                    key={f}
                    type="button"
                    className={`retro-btn small ${filter === f ? 'active-toggle' : ''}`}
                    onClick={() => { soundManager.play('tick'); setFilter(f); }}
                  >
                    {f === 'all' ? '全部' : CHANNEL_LABELS[f]}
                  </button>
                ),
              )}
              <button
                type="button"
                className={`retro-btn small ${latestTurnOnly ? 'active-toggle' : ''}`}
                onClick={() => { soundManager.play('tick'); setLatestTurnOnly((v) => !v); }}
              >
                {latestTurnOnly ? '✓ 仅看近期' : '仅看近期'}
              </button>
            </div>

            {filteredFeed.length === 0 ? (
              <div className="inset-panel" style={{ color: '#748596', textAlign: 'center', padding: 18 }}>
                当前筛选频道暂无新密报。
              </div>
            ) : (
              filteredFeed.map((item) => (
                <article key={item.id} className={`report-card sev-${item.severity}`}>
                  <div className="report-meta">
                    <span>[第{item.turn}期] {CHANNEL_LABELS[item.channel]} · {item.sender}</span>
                  </div>
                  <div className="report-title">{item.title}</div>
                  <div className="report-body">{item.body}</div>
                  <div className="reliability-tag">可信度：{item.reliabilityNote}</div>
                </article>
              ))
            )}
          </div>
        )}

        {tab === 'dossier' && (
          <div>
            <div style={{ display: 'flex', gap: 5, marginBottom: 7 }}>
              <button type="button" className={`retro-btn small ${dossierMode === 'class' ? 'active-toggle' : ''}`} onClick={() => { soundManager.play('switch'); setDossierMode('class'); }}>
                按阶级看（4大阶级）
              </button>
              <button type="button" className={`retro-btn small ${dossierMode === 'occupation' ? 'active-toggle' : ''}`} onClick={() => { soundManager.play('switch'); setDossierMode('occupation'); }}>
                按职业看（7类饭碗）
              </button>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 7 }}>
              规模按当期就业身份及组内相对权重估计。两种分组指向同一批人，人数不代表支持人数、财产或当前政治身份。{view.phase===2?' 经营单位的公共、合作、私人及待核登记另见国情与产业。':''}
            </div>
            {dossierList.map((entry) => (
              <div key={entry.id} className="lamp-card">
                <div className="lamp-header">
                  <strong style={{ color: '#f1f5f9', fontSize: 12.5 }}>{entry.name}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11.5, color: '#fbbf24', fontWeight: 600 }}>{entry.tierLabel}</span>
                    <div className="mood-bars" title="从敌视到同盟">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className={`mood-pip ${n <= entry.moodLevel ? `filled lvl-${entry.moodLevel}` : ''}`} />
                      ))}
                    </div>
                  </div>
                </div>
                {(() => {
                  const groups = view.nationalProfile.groups.filter(g =>
                    (dossierMode === 'class' ? g.byClass : g.byOccupation) === entry.id);
                  return <div className="group-estimates">
                    <strong>在业约 {countText(groups.reduce((n, g) => n + g.people, 0) / 10000)}</strong>
                    {groups.map(g => (
                      <span key={g.name}>
                        {g.name}约 {countText(g.people / 10000)}
                        {view.phase === 2 && g.oldRulingClass && g.preReformPeople > g.people
                          ? `（改制前 ${countText(g.preReformPeople / 10000)}）`
                          : ''}
                      </span>
                    ))}
                  </div>;
                })()}
                <div style={{ fontSize: 11, color: '#60a5fa' }}>主导思潮：{entry.dominantIdeologyLabel}</div>
                <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.5 }}>{entry.narrativeNote}</div>
                <div style={{ fontSize: 10.5, color: '#748596', fontFamily: 'var(--font-mono)' }}>[{entry.freshnessNote}]</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'national' && (
          <div>
            {(() => {
              const visibleGroups = LAMP_GROUPS.filter((grp) => stageLamps.some((l) => l.group === grp.key));
              return visibleGroups.map((grp, idx) => {
                const items = stageLamps.filter((l) => l.group === grp.key);
                return (
                  <div key={grp.key}>
                    <div className={`lamp-group-title ${grp.cls}`}>
                      {CN_NUM[idx] ?? idx + 1}、{grp.title}
                    </div>
                    {items.map((lamp) => renderLampCard(lamp, grp.key === 'consolidation' || grp.key === 'climax'))}
                  </div>
                );
              });
            })()}

            {stageLamps.filter((l) => !l.group).map((lamp) => renderLampCard(lamp, view.phase === 2))}

            {intlLamps.length > 0 && (
              <div>
                <div className="lamp-group-title">海外景气、外部施压与列强裂痕</div>
                {intlLamps.map((lamp) => renderLampCard(lamp))}
              </div>
            )}

            {view.activeStoryLines && view.activeStoryLines.length > 0 && (
              <div className="inset-panel" style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#fde68a', marginBottom: 4 }}>
                  未结前案与最新来报 ({view.activeStoryLines.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {view.activeStoryLines.slice(-10).reverse().map((line, idx) => (
                    <div key={idx} style={{ fontSize: 11, color: '#cbd5e1', borderBottom: '1px dashed #23303d', paddingBottom: 2 }}>
                      · {line}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'network' && (
          <div>
            {cyberLamps.length > 0 && (
              <div style={{ marginBottom: 9 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#93c5fd', marginBottom: 5 }}>一、{view.phase===2?'国家数字主权与反谣言防线':'联络与通信安全'}</div>
                {view.phase===2&&<p>设备替代须逐站验收，支付连续性取决于清算协作。核账积压会拖慢政务公开。</p>}
                {cyberLamps.map((lamp) => renderLampCard(lamp))}
              </div>
            )}

            {regions.length > 0 && (
              <div style={{ marginBottom: 9 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#fde68a', marginBottom: 5 }}>二、{view.phase===2?'全国六大地区保供与基层治理':'全国六大地区现场记录'}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {regions.map((r) => {
                    const badge = HUB_BADGE[r.hubStatus];
                    const netRow = networkSummary.find((n) => n.regionId === r.id);
                    return (
                      <div key={r.id} className="inset-panel" style={{ padding: '6px 8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <div>
                            <strong style={{ fontSize: 12, color: '#f8fafc' }}>{r.name}</strong>
                            <span style={{ fontSize: 10.5, color: '#94a3b8', marginLeft: 5 }}>{r.roleLabel}</span>
                          </div>
                          {view.phase!==2&&<span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, padding: '1px 5px', color: badge.color, background: badge.bg, border: `1px solid ${badge.color}` }}>
                            {badge.text}
                          </span>}
                        </div>
                        <div style={{ fontSize: 11, color: '#cbd5e1', margin: '3px 0' }}>{r.description}</div>
                        <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', fontSize: 10.5 }}>
                          <span style={{ color: '#4ade80' }}>{view.phase === 2 ? '基层治理' : '扎根'}：{r.orgTier}</span>
                          <span style={{ color: '#fbbf24' }}>动荡：{r.unrestTier}</span>
                          {view.phase!==2&&<span style={{ color: '#f87171' }}>管控：{r.regimeTier}</span>}
                          {view.phase === 2 && r.supplyTier && <span style={{ color: '#fecaca' }}>保供：{r.supplyTier}</span>}
                        </div>
                        {netRow && (
                          <div style={{ fontSize: 10.5, color: '#93c5fd', marginTop: 3 }}>
                            薄弱行业 [{netRow.serviceLabel}]：{netRow.briefNote}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {lifelines.length > 0 && (
              <div>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#93c5fd', marginBottom: 5 }}>三、{view.phase===2?'六大公有命脉与反封锁保供':'六大现代供应链命脉'}</div>
                {lifelines.map((lf) => (
                  <div key={lf.id} className="lamp-card">
                    <div className="lamp-header">
                      <span style={{ fontWeight: 700, fontSize: 12 }}><span className={`lamp-dot ${lf.stabilityTone}`} />{lf.name}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#fbbf24' }}>{lf.stabilityTier}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, fontSize: 10.5, margin: '2px 0' }}>
                      <span style={{ color: '#4ade80' }}>{view.phase===2?'公有接管与监督':'班组基础'}：{lf.leverageTier}</span>
                      <span style={{ color: '#f87171' }}>{view.phase===2?'断供破坏与封锁':'资本反制'}：{lf.sabotageTier}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#a8b7c7', lineHeight: 1.4 }}>{lf.briefNote}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
