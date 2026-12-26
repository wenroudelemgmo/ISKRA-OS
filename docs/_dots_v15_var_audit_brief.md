# 《火种终端 // ISKRA-OS》v15 系统变量深度耦合、僵尸字段与“无效机制”全量复审任务书

> **推理规格要求**：主代理及全部并行子代理均使用 **GPT-6.2-Astra Ultra** 最高推理深度。
> **只读铁律**：本轮对本机 `矿船tx9` 上的 `A:\rev\src\**`、`A:\rev\data\**`、`A:\rev\scripts\**`、`A:\rev\save\火种原始存档副本.json` 及 `A:\mlmzy\**` **严格只读，严禁修改任何源码、数据表、脚本或存档**！
> **交付落盘**：请将完整、无截断的最终审查报告直接写入 `A:\rev\docs\12_v15系统变量耦合复审报告.md`（若环境限制无法落盘，则在对话中 100% 完整输出正文，不要省略或截断）。

---

## 一、背景与审查目标

本地团队刚刚依据 `A:\rev\docs\10_v14全系统耦合重构Dots审查意见书.md` 与 `A:\rev\docs\11_v14全域耦合重构整合蓝图.md` 完成了 `A:\rev` 的 **v14 全系统动力学深度耦合重构**（当前工作树尚未提交，全部 11 套件 178 项单元测试通过）。

现在项目负责人要求在**下一步大规模收集历史/讽刺社会素材并把全游戏事件库数量提升一个量级之前**，先对**当前最新代码库**做一次毫不留情的“解剖级复审”，彻底回答四个核心问题：

1. **现有系统内的变量是否已经足够相互影响？**
   - 逐模块审查双阶段（Phase 1 革命蓄力与起义期 / Phase 2 无产阶级政权巩固期）的变量因果网络，排查：
     - **单向死胡同**（A 改了 B，但 B 从未反馈回其他系统或终局）；
     - **线性假耦合 / 纸面耦合**（名义上连了线，但系数过小被常量/衰减淹没、被 `clamp` 锁死在边界、或只是装饰性 ±0.1 微调，根本无法制造玩家可感知的连锁反应或跨期蝴蝶效应）；
     - **双阶段断层 / 退化饱和**（进入 Phase 2 后某些变量冻结、重算跳变、轻易顶满 100 或跌穿 0 失去博弈张力）；
     - **重复叠乘或双扣隐患**（同一经济/组织/阶级因子被两个模块各扣一遍或各加一遍）。
2. **有没有“写了但不用的”（Dead / Write-Only / Orphaned）变量、字段、配置或导出？**
   - 必须基于 `data/schema/data_contract.ts`、`data/balance/v4_balance.json`、`data/countries/countries.json`、`src/engine/**/*.ts`、`src/client/**/*.{ts,tsx}`、`scripts/**/*` 做精确到**文件名+行号+符号**的交叉证据审计。
   - 严格区分四类对象，绝不误杀：
     - `A类·真僵尸（可彻底删除）`：定义/初始化/写入但全仓零消费（且非旧档迁移/动态键/守恒桶）；
     - `B类·旧档兼容壳（退场新写入，仅保留 deserialize 宽容兼容）`；
     - `C类·只写到 UI 展示却零引擎反馈（“伪仪表盘”）`：需要明确判定应接入引擎还是删除；
     - `D类·漏接线的有价值字段`：已在代码中计算/存储，但本应进入核心公式却漏掉。
3. **有没有“写了加到游戏里也没用的”（Functionally Useless / Low-Impact / Redundant / Player-Invisible）变量与机制？**
   - 哪怕某个变量在代码里确实被“读”了一次，也要从**真实数值敏感性、玩家决策杠杆、事件覆盖度、信息反馈清晰度**四个维度拷问：
     - 玩家根本没手段主动影响它，或者影响了也几乎改变不了任何局势走向？
     - 两个变量在机制上高度重叠（玩家心智负担翻倍，实际作用同质化）？
     - 在 `policyModifiers.ts`、36 节点/6 大区、6 产业桶、15 阶级×6 意识形态、`stateBudget`、4 项数字主权、`cadreRoster.ideologyLean`、`serviceRegister` 核验积压等 v14 新系统里，哪些机制目前只是“空转小齿”，需要加固杠杆或删繁就简？
     - 在前端 `src/client/**/*.tsx` 和 `src/engine/translator.ts` 里，有没有引擎里算得很热闹、但玩家在界面和战报里完全感知不到因果链的“隐形变量”？
4. **事件系统与新引擎的双向接口体检（为下一阶段“历史/讽刺素材收集 + 事件量级扩写”铺路）**：
   - 彻底审查 `src/engine/eventResolver.ts`、`src/engine/eventDeployment.ts`、`src/engine/eventTopics.ts`、`src/engine/policyModifiers.ts`、`scripts/compile-events.mjs`、`scripts/validate-v11-shard.mjs`、`scripts/audit-catalog.ts`、`scripts/audit-pairs.ts` 与当前 `data/events/events_compiled.json`（1,995 卡）：
     - 列出事件 `triggers` 与 `success_effects / failure_effects` **当前实际支持解析的全部变量键**，并指出：**哪些 v14 新系统核心变量（如国家财政 `stateBudget`、战略库存 `buffers`、所有制 `ownership`、6 产业、36 节点、4 项数字主权、核验积压、干部倾向/忠诚、持久制度注册表、CPI/实际工资、15 阶级细分等）目前还无法被事件触发或改写！**
     - 列出事件表里有哪些**已过时/无效/被忽略/空转**的 trigger 键、effect 键、flag 或 category；
     - 盘点当前 1,995 张事件卡在**社会生活各领域的题材覆盖密度与空白盲区**（工业/重工/制造业、商业/消费/平台/金融、航天/科研/高校/科技、学生/教育/青年、工人/技工/零工/工会、农业/农村/供销、官僚/上访/形式主义/荒诞讽刺、医疗/住房/交通/能源、军警/外交/国际/二阶段政权巩固全维度），明确指出哪些领域严重缺卡、哪些阶段（尤其是 Phase 2 和各 Act、各国家）分布失衡。

---

## 二、建议派出 4 路并行云端子代理（全员 GPT-6.2-Astra Ultra）分工审查后汇总

- **第 1 路｜全仓静态变量普查与“写了不用”精准清单**
  - 逐一盘点 `data_contract.ts`、`v4_balance.json`、`countries.json` 与 `src/engine/*.ts` 所有状态字段、配置键与导出常量，精准标出 A/B/C/D 四类清单（附文件路径与行号证据）。
- **第 2 路｜宏观经济、双轨财政、实物库存、36 节点与人口产业耦合审计**
  - 深度复审 `politicalEconomy.ts`、`operatingBudget.ts`、`demographics.ts`、`strategicNetwork.ts`、`regionalNodes.ts`、`modernSupplyChain.ts`、`internationalSystem.ts`、`phaseAndEndings.ts`、`simulation.ts` 的双向因果闭环、量纲守恒、数值量级与“加到游戏里也没用”的微弱/饱和项。
- **第 3 路｜组织动员、中央骨干、15 阶级×6 意识形态、派别、数字主权与持久制度耦合审计**
  - 深度复审 `organizationGrowth.ts`、`workforcePlanner.ts`、`cadreRoster.ts`、`classMatrix.ts`、`factionDynamics.ts`、`cyberSurveillance.ts`、`policyModifiers.ts`、`enemyAI.ts`、`stanceSystem.ts`、`propagandaDesk.ts`、`translator.ts` 及前端呈现，找出真实短板、伪耦合与零杠杆机制。
- **第 4 路｜事件引擎接口能力、持久制度挂钩点与 1,995 卡题材盲区体检**
  - 完整剖析 `eventResolver.ts`、`eventDeployment.ts`、`eventTopics.ts`、`compile-events.mjs`、`policyModifiers.ts` 与 `events_compiled.json`，输出一份**可直接指导“系统接口小修 + 全社会历史/讽刺素材采集 + 事件库量级扩写”的精确接口与盲区地图**。

---

## 三、报告结构要求（写入 `A:\rev\docs\12_v15系统变量耦合复审报告.md`）

请按以下六大章节输出，所有判断必须给**代码文件名、行号与数值/公式实证**，拒绝空泛套话：

1. **总评与耦合度体检打分**：双阶段系统耦合现状总览、核心变量因果闭环图谱（文本/表格）、剩余薄弱环与饱和/失衡点。
2. **“写了但不用的”全量处置表**：按 A（直接删）/ B（仅留旧档兼容）/ C（纯UI伪仪表盘）/ D（漏接线需补接）分类，给精确文件路径、行号与处理指令。
3. **“写了加到游戏里也没用的”深度诊断表**：指出存在但数值微弱、无玩家杠杆、与他项冗余、或前端不可感知的机制，逐项给出“删 / 改强 / 合并 / 显性化”的具体数学与代码方案。
4. **v15 精修补丁规格（最小精准改造，不堆新花样）**：只列出真正值得落地修复的引擎耦合缺口与事件引擎新接口（确保事件 `triggers` / `effects` / `policyRegistry` 能无缝联动 v14 全部核心变量），按 P0 / P1 / P2 排优先级。
5. **事件系统扩展接口与现有 1,995 卡覆盖盲区报告**：
   - 现有全部合法 `trigger` / `effect` / `workline` / `engine` / `policy` 键清单 + 建议补齐的新键；
   - 现有 1,995 卡按阶段/幕次/国家/社会领域的分布统计与严重空白清单；
   - 面向**事件数量提升一个量级（目标从 1,995 卡向万卡级或数倍量级跃迁）**的架构与性能提醒（如去重、`eventDeployment.ts` 抽卡与冷却防重复、`events_compiled.json` 体积与编译校验耗时、题材/语气防同质化机制）。
6. **面向下一阶段 Dots 历史资料收集的《选题对接清单》**：明确哪些系统变量最缺对应历史原型与社会讽刺案例，直接衔接下一轮史料采集。
