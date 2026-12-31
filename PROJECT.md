# 修仙宗门管理 · 项目书

> **这份文件是唯一真相源。** 当它与其他任何文档冲突时，以本文件为准。
>
> **2026-12-31 成因入典与第二轮 6 条全清零（阶段 6–8 · 任务 #29–#31 全部完成）** · 换「玩家动线 + 边界拷问」视角只读复查，在 24/24 全绿之后又实锤 6 条玩家可触发 bug。复盘把两轮 21 条实锤归纳为 **5 类可拦截成因**：R1 规则复抄、R2 快路径特权、R3 状态驱动缺位、R4 清单手抄、R5 乐观假设未设闸；据此把 `docs/RUNTIME_INTEGRITY_STANDARD.md` 从救火手册升级为防复发疫苗（§零·2 成因分类学、契约 7 判定同源/收支闸门/边界不变量、契约 8 全局能力单一注册中心/差额记账、新 grep 模板与 §5.3 新反例库）。落地：资源统一非负闸门 `domain/resourceGuards.ts`、藏经阁资格单一真相源 `domain/learnBookEligibility.ts`、共享浮层原语 `hooks/useOverlayModal.ts`（系统菜单真读档 + 自绘弹窗入栈）、事件弹窗认上品丹、超时全付费事件安全作废、`gameStore` 的 `set` 包装按差额自动入 `pendingLedgerNotes`。全套验证：`tsc`/`eslint` 0 问题、`vitest` **141 文件 / 1183 项全过**（单进程串行）、`npm run build` 成功；1200 月长局基线零漂移（对照 180,685 / 180,839 / 180,787，掌柜 2,440 / 2,310 / 2,370）。Android CI 阶段 6 (#48)、阶段 7 (#49) 均 success。
>
> **2026-12-31 运行时完整性专项全阶段销账（任务 #23–#28 全部完成）** · 15 个实锤 Bug 与 24 条台账全部闭环（24/24 普通 `it` 永久正向回归，`knownBug` 已删除、零 `it.fails` 挂账）。落地：唯一离场管线 `domain/departure.ts` 与掌门保护；月结去双入账与账本守恒；存档全字段类型/数值兜底、配额容错与循环 try/finally；派遣资格 `domain/dispatchEligibility.ts` 同源、固定贡献单价 `domain/contributionPricing.ts`（灵兽与自动 AI 同公式）、符箓可用性同源禁用；ESC 共享浮层栈 `utils/overlayStack.ts` 只关栈顶、底层 `activePanel` 让位；原生退出 `@capacitor/app`（`utils/appExit.ts`）+ Android 原生插件注册；`fuzzSchema` 升级为全容器自动派生 + 非有限数递归扫描并顺藤修复 `mergeSavedGame` 混合 NaN 穿透。全套验证：`tsc`/`eslint` 0 问题、`vitest` **140 文件 / 1171 项全过**（单进程串行）、`npm run build` 成功；1200 月长局基线零漂移（对照 180,685 / 180,839 / 180,787，掌柜 2,440 / 2,310 / 2,370）。Android CI 阶段 2 (#44)、阶段 3 (#45)、阶段 4 (#46) 均 success。
>
> **2026-12-31 运行时完整性标准立项（阶段 0 · 立旗，业务代码未改）** · 全仓专家级排查实锤 15 个旧防线漏掉的 bug（死档/配额崩溃/无限刷新、订单双入账、幽灵掌门/任期、离场悬挂、兑换改价等），复盘出「规则写了但只抽查单一路径、行囊回收共用但关系/单据没共用、账本只查自洽不查余额守恒、跨账水合挂 UI 面板、模糊测试 oracle 太窄」五大结构缺口。本阶段按用户拍板定案（①掌门不可直接逐出需先禅让；②仓库/成品贡献兑换改固定标准单价；③修 bug 致长局基线漂移查实后重标并记档）新建第四册 **`docs/RUNTIME_INTEGRITY_STANDARD.md`**（6 条运行时/跨账契约、15 例反例库与误报撤回库），第一册透镜由 10 条扩至 **15 条**、第二册引用表补 7 类外键，§3 增 3.9–3.12 定案红线（按阶段 1–5 落地），新增 `src/store/runtimeIntegrityGuards.test.ts` 共 **24 条已知缺陷台账**（默认 `it.fails` 保持套件全绿，修好自动报「Expect test to fail」提醒摘标；`KNOWN_BUGS_STRICT=1` 可一键验伤，阶段 0 已实测 24/24 均因目标断言失败）。业务修复分阶段任务 #23–#28 推进。
>
> **2026-12-14 阶段五历史快照（不是当前待办，现状见 §2.1 与 §6）** · 失地后携传人重建已有可操作闭环基础（选择传人与安全落点、人口保留、有限库存、旧产业与商路失去、掌门任命及人物留档）；历史/账本回看入口和领域级 1200 月模拟存在。第五阶段仍未完成：全游戏 store 1200 月联动、世界兴衰汇总、经济供养长期压力、横竖屏真实操作验收尚未通过。主游戏既有 120 月诊断的 3 个固定种子均出现负灵石。移动端 UI 仍需做完整验收。
>
> **2026-12-13 第一阶段基础进度** · PC 端已接入百人开局、普通成员统一排班与粮食/劳务结算。经济长局尚未通过校准：旧版 120 月脚本仍出现负灵石，不把旧红线视为新规则已达标。
>
> 先读 §2 看真实进度，§3 看规则，§6 看分期验收。移动端 UI 暂不适配；旧存档保留原人物与字段，不强制按新开局重排。
> 旧方案中的 14 名具名、单座杂役堂 45 岗、混合产出与自动卖草收益只作历史对照。
>
> **2026-12-19 文档整理** · 过期文档（旧「夜色墨金」UI 规范、阶段四 spec/tasks、滞后的下一阶段计划、竞品分析草稿、docs/superpowers 旧计划、早期 PRD/架构等）已全部清理出仓库，需要回溯可查 git 历史；`docs/specs/` 从未入库，本文中对它的引用已改为指向本文件。现行文档只剩三份：`PROJECT.md`（本文件）、`README.md`、`docs/游戏介绍.md`。同日补齐了建筑图鉴独立标签页、路段卡片显示路段名与接通设施，并重建 `dist/`。
>
> **2026-12-19 范围口径（用户明确）** · **本阶段只做 PC 端游戏**。手机端仍按竖屏游玩（横屏不能游玩），**手机端 UI 暂时不适配，先不做，等后面再说**。本文中遗留的「横竖屏／移动端 UI 验收」表述一律视为已搁置，不列入本阶段待办与验收项；手机端相关响应式代码保留不动。
>
> **2026-12-19 第三优先已完成** · 「温度与手感」：① 掌门牵线三动作——撮合良缘 / 调解宿怨 / 托付照拂（入口：弟子详情 → 经历 → 师承交友）；② 领地 → 弟子分配的批量勾选分配、批量撤回岗位与「一键补位」；③ ESLint 360 → **0 条**（0 error / 0 warning）。验证：`tsc`、`eslint .`、`npm run build` 通过；全量 **96 文件 / 823 项**通过；PC 1582×848 实机验收截图 `acceptance-shots/third-01..10*.png`，console 错误 0。
>
> **2026-12-21 政务账持续跟随弟子账（后续游戏过程也有联动）** · 玩家指出「不要光整理开局，后续游戏过程也要有体现」。实机诊断确认断点：开局差异化档案与派系联动只在 `hydrateFromGame` 首水合那一刻写入政务账，而该 action 带 `hydrated` 守卫只跑一次；后续招募走 `nameCandidate` 的 `createCharacter` 回调口径错乱（灵韵塞悟性、丢工巧/政治画像/师承好友、境界阶段洗成 early 再反覆盖弟子账），月结 `advanceMonth` 通篇不重投影——政务账是一张开局快照，越玩越脱节。修复：① **增量同步器** `syncOrganizationFromDisciples`（`domain/reform/characters.ts`）——只覆盖弟子账权威字段（境界/阶段/年龄/四项天赋/政治画像/好友），保留政务账自治字段（岗位/身份/忠诚/威望/野心/管理/传道/健康/关注度/履历），新弟子整条投影进来、离宗角色留在账上保政治连续性；② **师承保护**——Character 加 `mentorPinned`，玩家在派系面板手动任命/解除师承后钉住，月度同步不再覆盖；③ **统一口径**——抽出 `talentToAttributes` 供开局投影与后续同步共用，杜绝「同一天赋两种解释」；④ **接入三处**——招募确认后、月结 `advanceMonth` 后、新增 `syncFromDisciples` action（未水合时安全跳过）；⑤ **后来者也有脸**——`deriveRecruitTraits` 纯函数按天赋/潜力确定性派生境界阶段与满意度（不消耗随机数、长局基线不动），修掉招募确认里用政务账 early 反覆盖弟子账的 bug。实机：招募「后来者·青」后进入丹学派成员名单、人物关系页显示「师承：白芷汀/同门：沈砚舟」、推进一个月后仍在账。验证：`tsc`/eslint 0 条、新增 `syncOrganization.test.ts` 6 项 + `ongoingLinkageE2E.test.ts` 5 项、全量 **112 文件 / 950 项**通过（含 1200 月长局与数值审计无漂移）、`npm run build` 成功、实机脚本 `verify-ongoing-linkage.mjs` 断言通过、console 0 错误，截图 `ongoing-linkage-verify/`。`mentorPinned` 为可选字段，老档缺字段视为未钉住、行为兼容。
>
> **2026-12-21 玩家视角审视（新手首月走查）** · 以纯玩家身份清档走完开局→引导→五场景→坊市→弟子→任务→首月月报，修 3 处体验硬伤：① 引导「百余名弟子与杂役在册」与开局 10 弟子 + 90 劳力不符，改为动态真实数（`OpeningGuideModal.tsx`）；② 顶栏月净/口粮开局显示「—」是空锚点，改为「待结算」并加 tooltip（开山贺仪兜底 + 经济页预估入口）；③ **真 bug**：`captureFacts` 把 `herbInventory`（灵草 20）错当成口粮快照，与结算前 `foodInventory`（600）做差，账本凭空多出一条「口粮增加 580.00」假账（真实口粮变化 633−600=+33 只在顶栏正确显示）。修法：`SimulationStateLike` 加可选 `foodInventory`、`captureFacts` 优先读它并回退旧行为，`beforeFacts` 传入真实口粮；`afterFacts.food` 保持结算前值（此刻 `advanceMonth` 未跑、拿不到结算后值，填了反而错位），真实口粮变化由 `report.food` 呈现。另给顶栏人口加 tooltip、月报人口标注「（弟子）」，消除「宗门人口 100 vs 月报人口 10」的口径困惑。验证：`tsc`/eslint 0 条、相关单测 67 项通过、全量 **107 文件 / 918 项**通过、`npm run build` 成功、实机脚本 `verify-player-fixes.mjs` 三项全中、console 错误 0。截图 `player-review/fixes/01..03.png`。
>
> **2026-12-21 声望月增口径修正（玩家纠正）** · 玩家指出「声望不是每月只加 2，还有其他 buff 加成」——核对月结确认声望是四路叠加：自然增长（`calculateMonthlyReputationGrowth`，人数+战力，封顶 2/月）+ 建筑声望（讲经堂/藏经阁/山门基础产出 + 通天塔每级 +1，均乘 `buildingOutputMultiplier`）+ 订单交付奖励 + 英灵祠庇佑，另有异闻抉择/天灾吉凶一次性注入。旧面板只显示「自然增长 +2/月」，会把晋升误算成熬 45 个月。新增纯函数 `estimateReputationGrowth`（`utils/gameLogic.ts`，与月结同源公式，只算每月稳定产生的自然/建筑/英灵祠三路，订单与异闻不可预知故另行注明）并配 6 项单测；总览面板声望区改为「稳定月增 +N/月（自然 +a · 建筑 +b · 英灵祠 +c）」+「按此速度还需约 M 月」+「订单/异闻/天灾另有增减」说明。开局实测：旧 +2/月 → 新 **+7/月（自然 2 · 建筑 5 · 英灵祠 0）**，晋升预估从 45 月改为约 13 月。验证：`tsc`/eslint 0 条、全量 **107 文件 / 918 项**通过、`npm run build` 成功、实机脚本 `verify-reputation-growth.mjs` 断言通过、console 错误 0、截图 `player-review/reputation/01-*.png`。
>
> **2026-12-21 开局弟子档案接入派系（A 档全打通）** · 玩家问「派系方面有没有联动」——实机诊断确认断桥：开局十人虽有差异化档案，但 `adaptDiscipleToCharacter` 只搬了根骨/体质，悟性/工巧全 0，师承好友全丢，性格志向从不参与派系，丹学派那几人是角色 ID 哈希凑巧分进去的。修复：① **天赋入账**——道缘→悟性（丹学派）、灵韵→工巧（营商派），体质/根骨口径不变；② **政治画像**——新增 `personalityPoliticalBias` / `ambitionPoliticalBias` / `backgroundPoliticalBias`（好斗近武、贪婪近商、求道近丹学、护宗守成…），派生出 Character 可选字段 `politicalBias`；③ **师承好友**——姓名经 `buildDiscipleNameIndex` 解析成角色 ID，写入 `mentorId` / `friendIds`；④ **立场判定** `resolveStance`：属性硬倾向 > bias 软倾向 > 稳定哈希兜底，无 bias 老档沿用原优先级（martial>scholarly>mercantile>traditional）行为不变；⑤ **影响力**关系分纳入同派师承（+25）/好友（+12），抽 `relationTotalFromMembers` 纯函数便于直测；⑥ 面板文案改正并展示师承/同门。开局实机：武修派 4（裴铁山/唐小满/陆惊鸿/顾长风）、营商派 2（温若瑾/白芷汀）、丹学派 4（谢灵汐/沈砚舟/苏清蘅/云无咎，掌门席），7 人师承全部解析成角色 ID。验证：`tsc`/eslint 0 条、新增 `factionLinkage.test.ts` 8 项、全量 **110 文件 / 939 项**通过（含 1200 月长局与数值审计无漂移）、`npm run build` 成功、实机脚本 `diagnose-faction-link.mjs` + `verify-faction-linkage.mjs` 三派成型/师承好友可见/console 0 错误，截图 `faction-linkage-verify/`。快照 `structuredClone` 原样保留新字段，老档缺字段有兜底。
>
> **2026-12-21 开局弟子「一人一面」** · 玩家要求把留白处理掉：开局 10 名弟子原本同一个模具连浇 10 次（`createInitialDisciple('servant','qi')`），全员炼气前期·杂役·满意度 100%、名字从同一批仙侠名随机抽，脸盲；且 10 人同境界导致师承判定「师傅境界须严格更高」全部落空，关系网是死的。修复：新增 `src/data/startingDisciples.ts` 十张专属档案（姓名姓氏全不同、境界阶段后期/中期/前期三档梯队、四项天赋各有所长、性格/志向/背景/年龄/满意度全部错开，满意度最低 72 稳过 60 离宗线）；`createInitialDisciple` 加可选第五参 profile，**精确复刻原有随机调用次数后再覆盖结果**（不扰动共享随机流、长局数值基线不动），档案弟子背景不二次加天赋以保住「铁骨/福星」标签；开局车间按档案生成并把师承判定改为含境界阶段比较、从 i=1 起次高也拜师。刻意**保持 10 人 servant 待遇档、大境界全为 qi**，不改月俸/治理收入/战力基线。验证：`tsc`/eslint 0 条、新增 `startingDisciples.test.ts` 8 项、全量 **109 文件 / 931 项**通过（含 1200 月长局与数值审计）、`npm run build` 成功、实机脚本 `verify-starting-disciples.mjs` 读到 10 姓名/3 境界档/7 人师承/10 档满意度全过线、console 0 错误，截图 `starting-disciples-verify/01-disciples-roster.png`。另修 `sectContinuity.test.ts` 一处脆弱断言：里程碑事件本写在 sectHistory 200 条滚动窗口，1200 月后早期事件本就会被挤出，断言时机由「1200 月后」改到「重建当刻」。
>
> **2026-12-21 读档自愈：旧存档石板路消失** · 玩家反馈 3D 沙盘「偶尔道路突然没有」（截图底栏显示路网已通 1/5、画面无石板）。根因是存档 `sectSpace.roads` 为空：石板路、弟子沿路行走、通路数三者都由同一份 roads 驱动，一空则齐失（通路只剩山门自己 = 1/N）。开局铺路 `seedInitialSettlement` 只在「开辟新宗」执行，读档路径 `normalizeSectSpace → syncSpaceWithBuildings` 原样保留空 roads 不补，故道路系统上线前的旧存档一路迁移过来始终无路。修复：新增 `spaceBridge.repairLoadedSettlement(space, rawSectSpace)`，用**原始存档是否存在 roads 字段**判定（而非规整后的空数组，避免误伤玩家主动拆光路），命中后复用 `seedInitialSettlement` 的守卫补铺；接入自动档恢复与卡槽读取两处读档路径。验证：`tsc`/eslint 0 条、新增 `roadRepair.test.ts` 5 项（旧档补铺 / 玩家拆光不补 / 缺 sectSpace 兜底 / 山门移位不误补 / 空宗不铺）、全量 **108 文件 / 923 项**通过、`npm run build` 成功、实机脚本 `verify-road-repair.mjs` 删存档 roads 字段后刷新 → 路网恢复 4 段 88 格、通路 9/9、console 错误 0，截图 `road-diagnose/repair/01-repaired.png`。
>
> **2026-12-21 文档—代码体检** · 修正 6 处过期口径：开山贺仪 90/50（原写 50/25）、质量基线 107 文件 / 902 项（原写 97/829）、`npm run check` 只做类型检查（规范另跑 `npx eslint .`）、§4.1 代码规模、PC 端真实输入路径已验收（原写"未完成"）、手机端 UI 明确搁置不列 P0；`worldBridge.ts` 一处错位注释已改。当时列为功能缺口的「天下自行演化」已于同日补齐，见下条。
>
> **2026-12-21 天下自行演化（宗门自长 + 宗门间往来）已完成** · 8 家天下宗门现在每月按供需微调门人、实力与战力，年末写编年纪要并推「天下宗门·年报」；两宗之间按稳定种子推演互市、结盟、对峙与交兵（`worldState.sectRelations` 是唯一事实源，档位由互视数值与停战年份派生），每月最多两对互动、同一对每年一次。玩家可在宗门档案出面调停交兵/对峙（耗 60 灵石、互视 +35、战事即日止息，改的是两宗之间而非玩家好感）；契约页「天下大势」汇总显著往来。验证：`tsc`/eslint 0 条、全量 **107 文件 / 918 项**通过、`npm run build` 成功、PC 实机脚本 `verify-sect-evolution.mjs` 走完新局→过 12 月→年报与纪要→交兵→调停扣费→契约页→刷新持久化，console 错误 0。长局 1200 月红线保持 -217（阈值 -300），未因新演化退化。
>
> **2026-12-20 外交方案二已完成（天下宗门并入世界）** · 8 家天下宗门（`otherSects`）并入 `worldState.sects` 成为唯一事实源（`WorldSect extends OtherSect`：好感派生关系、人口金字塔、实力、大比交手记录、契约登记）；新增 `domain/worldSects.ts`（遣使修好、好感门槛契约、大比外交、年度迁入）；`gameStore.sendEnvoy`；区域山海图档案显示好感/关系/实力/逐龄人口/交手记录并可遣使；契约页新增「天下宗门契约」段（互不侵犯 ≥45、互通门人 ≥65，敌对拒谈）；每年正月友好/结盟宗门有人慕名来投并计入人口月报 `migration_in`；旧顶层 `otherSects` 读档迁入并剥离旧外交死字段，旧 `LEGACY_OTHER_SECTS_RULES` / 旧外交 action / `refreshSectRelations` 删除。验证：`tsc` 0 错、`eslint .` 0 条、全量 **107 文件 / 902 项**通过、`npm run build` 成功、PC 实机脚本（山海图名录 8 家 → 遣使 → 签契约 → 月结履约 → 年度迁入 → 大比 → 刷新持久化）无 console 错误。

---

## 0. 怎么用这份文档

三条规则，看完就能上手：

1. **「现状」一节是唯一的进度表。** 想知道某个功能做没做，只看第 2 节，不要问任何人、不要翻旧文档。文档里写"已完成"但这里标"未落地"的，一律按未落地处理。
2. **「定案」一节是红线。** 第 3 节列出的规则不许在实现时"顺手优化"。要改，先改这份文件，再改代码。
3. **规则只看第 3 节，现状只看第 2 节，文档清单看第 7 节。** 旧的 12 份规格（`docs/specs/`）从未入库并已清理，有效规则已收口在本文件；遇到冲突，按本项目书最新定案执行。

> 一句话解释以前为什么乱：过去有 11 份 Markdown 各自描述同一个游戏，其中 3 份是同一件事的三种说法、2 份已经被代码推翻、1 份待办清单全部未勾选却已经做完一半。现在全部收口到这里。

---

## 1. 这游戏是什么

### 1.1 一句话

经营一座**会生长、会老去、会延续**的修仙宗门：从千百名普通人里发现少数可造之材，让他们的人生共同写成一个道统的历史。

### 1.2 玩家是谁——这是最重要的一条定位

玩家**不是**某一名弟子，也不是掌门本人。玩家是**「宗门这一组织的持续意志」**，视角接近《欧陆风云》的上帝视角。

| 身份 | 是什么 | 玩家能做什么 |
|---|---|---|
| 玩家 | 宗门的观察者、设计者、最终决策者 | 定制度、分资源、定方向、做关键任命 |
| 掌门 | 一名真实的游戏内角色，有属性、寿元、偏好、履历 | 可以影响、更换；他老了会退位，但游戏不结束 |
| 弟子 | 在制度中生活、成长、任职、传承的角色 | 发现、培养、托付、观察 |

**这条定位一旦动摇，整个设计就散了。** 例如"玩家亲自修炼飞升"、"掌门死了游戏结束"都是被明确否决的方向。

### 1.3 核心体验原则

> **不是每个弟子都能飞升，但每个弟子都可能改变宗门的命运。**

三层秩序：

1. **众人让宗门活着。** 普通人口有劳动、有家庭、有生老病死，构成宗门的土地与根基。
2. **中层让宗门运转。** 管事、匠师、讲师管理产业、教导后辈、发现人才。
3. **少数人让道统延续。** 被玩家亲自发现、培养、托付的人，把功法、职位与故事交给下一代。

一句话：**千人各有归处，掌门心中自有数人。**

### 1.4 核心循环

```
发展山门与产业
  → 扩大人口来源与承载能力
  → 杂役、外门成长与年度筛选
  → 选出候选者，任命管事或重点培养
  → 修炼、劳作、探索、立功、老去
  → 师承、职位交接、功法与宗门历史延续
  → 更高阶段、更广人口、更强吸引力
```

### 1.5 节奏

- **月**是基础单位：生产、供养、修炼、角色行动、月报。
- **年**是转折单位：年龄结构、出生死亡、身份流动、测灵与年度报告。
- 目标不是让玩家每月处理最多事件，而是**每 1～2 年出现一次值得记住的人或制度变化**。

### 1.6 宗门五阶段

| 阶段 | 气象 |
|---|---|
| 草创期 | 百人开山，稳住粮仓和月支，挑第一位值得栽培的人 |
| 小有名气 | 建立稳定产业，任命首位管事，决定首批筑基资源归属 |
| 声名鹊起 | 专攻丹道、器道或商贸，争取矿脉、师承与邻宗盟约 |
| 一方霸主 | 统筹附庸、协调各堂利益，安排掌门交接 |
| 万古长青 | 开辟分宗，保存多支传承，见证后人复兴或另创新路 |

### 1.7 五项玩法定案（2026-12-13）

| 方向 | 游戏如何运转 | 玩家能改变什么 |
|---|---|---|
| 自主运转，自由干预 | 掌门按宗规定预算，管事排班，弟子依据志向修行和择业。职位空缺时按基础宗规代管 | 可委任、接管、临时调度或长期锁定。明确的手令优先，无法执行要说明原因，到期归还管理权 |
| 先天有别，后天有路 | 年度测灵、师长举荐、劳作积累和奇遇都能让普通人进入视野。经营、传艺与修为分别成长 | 可以给药农一次试修机会，也可以让毫无修为的他掌管药园。转修需要时间、师资、资源与补岗，结果有不确定性 |
| 危机真实，允许复兴 | 先显示缺口、受影响者和预计耗尽时间，再发生欠俸、离心、减产、出走。山门失守时清点幸存者与可带走的传承 | 可削减开支、求援、撤离或重建。有传人携道统逃出就可续局，旧地和未带走的库存会失去。仅在道统确实断绝时结算本局，保留宗史 |
| 天下自行演化 | 邻宗、盟友、宿敌按月推演核心人物、供需和行动。远方势力按季推演人口、实力、资源与关系，年度汇总兴衰 | 贸易、救援、断约都会改变对方下一步。关系变化触发精细推演，切换时继承原有库藏、盟约、人物和最后结算日期，避免重复推进 |
| 开放式沙盒 | 飞升、商路兴盛、称霸、隐世传道与千年延续各有成就，达成后可继续 | 玩家可更换关注目标，不因掌门离世或首位弟子飞升强制收局。飞升者留下传承，空出的职位需要接替 |

### 1.8 第一年的可玩目标

**第一阶段 PC 基础体验（已实现部分）**：标准新局可查看全宗 100 人总量、普通成员去向、农田/杂役岗位容量与待安排劳力；调动人口组可改变月度产粮与各堂口人手，月报显示主线财务和粮食实结。人口岗位每月自动补位（挂机可跑），手动调班不会被覆盖；普通人口不产生也不扣除灵石（2026-12-20 清理原有“劳务收入/工钱”账，灵石仍只由建筑、任务与贸易产出）。订单与产业路线已在第二阶段接入。

1. 首页显示全宗人口与岗位简报；完整名册在“人口治理”查看。
2. 玩家可将普通成员组的一部分迁往农田、杂役堂或待安排；迁移优先抽取成年成员并保持年龄/境界统计总和守恒。
3. 当月有效在岗不超过已建农田/杂役堂容量；无岗位或超容量成员不会凭空产出。
4. 月底查看粮食产需与人口岗位安排；待安排劳力每月自动补入农田与杂役堂。订单、补粮采购、管事自治仍属后续批次。
5. 旧存档读取保留已有具名人物与人口信息，不会把旧宗门硬改成新局。

### 1.9 跨代玩法与反馈

- **人能留下什么。** 为重点人物记录来自哪一组、谁举荐、受过哪次资助、曾任什么职、教过谁。师父离世后，徒弟继承实际学过的技艺，后人可从技艺追查师承。纪念记录和实际能力分开。
- **传承有代价。** 重病长老最后一季可选择冲关或授徒。授徒占用师生时间，失败的冲关也可能使传授机会消失。掌门更替后，旧盟约、债务、产业和手令延续，新掌门的偏好只影响未锁定的事务。
- **同一局可走不同路线。** 商宗靠外购维持粮食和原料，商路中断时承压。药宗以药园和丹方供养修行，歉收时需动用库存。隐世宗门压低扩张速度，以稳定师承和自给维持传承。首年就让三种路线出现不同用钱理由。
- **按需要展开界面。** 先提供粮仓、差事、弟子和宗务。第一次委任时展开管事权限，遇到外宗时展开交涉，出现利益争议时展开派系。所有已开放功能在 PC 端都可到达（手机端仍竖屏游玩、横屏不能游玩，UI 暂不适配）。重要预警不依赖音效或鼠标悬停。设置保留直达入口。

---

## 2. 现状：什么真的能玩（唯一进度表）

标注口径：
- **已落地** = 代码里有完整链路，且能被玩家操作到、有测试覆盖
- **基础落地** = 数据与主链路在，但玩法深度不足
- **半落地** = 只有一半，或缺入口、或只在部分端可用
- **未落地** = 只有规划

### 2.1 核心系统

| 系统 | 状态 | 证据 |
|---|---|---|
| 时间与月度结算 | 已落地 | `clockStore` + `nextMonth` + `domain/monthlySettlement.ts`；日/五日/月共用同一日期事实 |
| 云端存档 | 已移除（2026-12-15） | WorkBuddy 账号登录、云存档服务与自动上云已撤下；当前只保留本地 6 槽存档，详见 §4.4 |
| 建筑与产出 | 第二阶段 2D 灰盒已落地 | 生产建筑支持多实例与独立等级；地图支持道路、山门连通与运输倍率；药园/灵材作坊等专业建筑可承接限时订单，接单核销材料、按月推进、完成或逾期均写入通知与月结。委托订单池 10 张模板（2 张常驻 + 8 张轮换，每期 5 张、按年月与模板步长轮转）。3D表现与更深加工链后续展开 |
| 事件与故事 | 已落地 | `src/data/events.ts` 57 个事件（弟子 16 / 宗门 16 / 天下 14 / 机遇 5 / 剧情 6）；事件链模板 12 条（`defaultChainTemplates`），因果标签由 `deriveChainTags` 从宗门历史、世界行动、商路与弟子里程碑派生。详见 §6 P1 |
| 空间与地图 | 已落地 | `sectSpace` + `spacePlanning`；每区 8×8=64 个地块（每地块再细分 3×3=9 个小格供道路/装饰，见 `REGION_GRID` / `ROAD_SUBDIV`）；初始山谷/北岭两区共 128 格，开垦后每区 +64；设施与建筑一一对应 |
| 弟子与岗位 | 已落地 | 142 个 store 动作（接口函数字段），含分配/晋升/踢出/任免堂主 |
| 弟子关系动作（掌门牵线） | 已落地（2026-12-19） | `domain/discipleRelations.ts`：撮合良缘（80 灵石，成功率按缘分/性格/关系折算，成则结道侣、败则先成好友并进入 12 个月冷却，中介费照扣）、调解宿怨（60 灵石，双向清掉指向对方的宿怨、互为好友、双方满意度 +6）、托付照拂（6 个月，受托弟子修炼 +15%，期满双方加好友/贡献/里程碑并入账本，同时最多 2 桩，师承/宿怨/未成年会被拒并给理由）。入口在弟子详情「经历 → 师承交友 → 掌门牵线」，成/败写通知、宗门历史（`relation_action`）、账本与里程碑 |
| 批量分配与一键补位 | 已落地（2026-12-19） | `domain/discipleAllocation.ts` + 领地 → 弟子分配：「按弟子查看」勾选多人后批量分配到同一堂口或批量撤回岗位（满员/身份不足/已在同堂逐条跳过并回报原因），「一键补位」把未上岗且符合条件的弟子自动补进空缺岗位；台头实时显示已分配人数与工作空岗数，居所不被批量改动 |
| 代码规范（ESLint） | 已清零（2026-12-19） | `npx eslint .`：360 → **0 条**（0 error / 0 warning）。忽略构建产物与非 PC 产物目录（dist/android/release/release-apk/coverage）；`no-unused-vars` 放宽下划线占位约定；其余为补齐真实类型替代 `any`、清理未用导入/变量/死代码，未新增关闭规则 |
| 身份体系 | 已落地 | `identityAuthority` 三分权威（identity / status / realm），晋升自动同步已修复自锁 |
| 人口与住房 | 第一阶段基础落地（PC） | 新局固定 10 名具名苗子 + 90 名普通成员，人口组按具名数扣减；外门居所提供 100 床位。旧档不按新开局重排 |
| 劳作与口粮 | 第一阶段基础落地（PC，2026-12-20 去劳务账） | 58 凡民登记务农、20 杂役上工、12 外门待安排；年龄折算后有效农工32、普通在岗12，受农田60/杂役30岗位容量限制。农工按4份粮/人；普通人口只影响口粮与人手，不产生也不扣除灵石（灵石由建筑、任务与贸易产出）。月末自动把待安排劳力补入农田与杂役堂，玩家手动调班优先保留；同口径接入月结、预览与首页摘要 |
| 重构目标 | 部分落地 | §1.7 的人物/治理基础、历史与失地复兴入口已落地；完整自治授权、世界分层推演、1200 月联动与多端流程仍须按 §6 验收 |
| 候选筛选与具名化 | 已落地 | `reform/candidates.ts` + 年度测灵；具名化与招募同价同门槛 |
| 掌门与继任 | 已落地 | `succession.ts` + `sectContinuity.ts`；掌门死亡/退位只触发继任 |
| 治理与派系政治 | 已落地 | `factionPolitics` + `politicalIncidents` + `FactionPanel`；满意度进入统一修正层 |
| 外交与契约 | 已落地（2026-12-20 方案二，2026-12-21 补自主演化） | `worldState` + `advanceWorldMonth` + `treatySystem` + `tribute`；**8 家天下宗门并入 `worldState.sects`** 作为唯一事实源（`WorldSect`：好感派生关系、人口金字塔、实力、大比交手、契约登记）：遣使修好（每年一次，20 灵石，好感 +8）、好感门槛契约（互不侵犯 ≥45 / 互通门人 ≥65，敌对拒谈）、大比外交（夺魁 +5、二三名 +3、未入三甲不涨不扣，记录交手与败场）、年度迁入（友好/结盟宗门每年正月迁入 `1 + ⌊弟子数×2%⌋` 人并入人口组）。**宗门自长**：每月按供需调门人（供需 50 时约 +0.5%/月）、实力与战力，年末写近 10 年纪要并推年报。**宗门间往来**：`worldState.sectRelations` 成对记录互视，档位由数值派生；推演互市/结盟/对峙/交兵（每月 ≤2 对、同对每年一次），玩家可调停（60 灵石、互视 +35、即日罢兵）。旧顶层 `otherSects` 读档迁入并剥离旧外交字段 |
| 探索与试炼 | 已落地 | `exploration.ts` + `ExplorationModal` + `dispatchDiscipleToTrial` |
| 宗门大比 | 已落地 | `TournamentPanel`；赛程/三甲/历届榜单/战力预告 |
| 英灵祠 | 已落地 | `domain/enshrinement.ts` + 6 项测试；容量 Lv1=2 / Lv2=4 / Lv3=6 |
| 门规与立宪 | 已落地 | `constitutions.ts` + `legislation.ts`；法令在贡献/资历规则生效 |
| 账本与宗门历史 | 已落地 | `ledger.ts` + `historySimulation` + `SectLedgerPanel` / `HistoryPanel` |
| 灵兽 | 寻兽、成长与经营产出已落地（2026-12-19） | 坊市按品种和配置价购买；灵兽原提供七种目标栖地，弟子按战力门槛前往并消耗灵草诱饵，成功率与失败消耗明确。灵契需灵兽苑开放并投入灵草，按弟子与灵兽种类记录，最高 5 阶；已装备灵兽按品种与灵契阶数在灵兽原月产灵草/灵石，并在探索遭遇中提供成功率、免伤或采集加成。存档继续使用种类库存，个体性格/繁育仍未做 |
| 法器与符箓 | 成长、专属探索效果与战术消耗已落地（2026-12-19） | 法器消耗同类备品与 10 玄铁淬炼，符箓消耗同类备品与 10 灵纸参悟；成长按弟子和物品种类分别记录，最高 5 阶，每阶基础装备战力提升 10%。八种法器与七种灵兽各有表驱动的探索遭遇加成；九种符箓都能在遭遇中作为一次性战术消耗，效果按符箓类型区分。范围伤害、法术反弹等纸面战斗行为明确不实现 |
| 炼丹 / 炼器 / 制符深化 | 配方、成品用途与加工链已完成（2026-12-19） | 26 种配方（9 丹药 / 8 法器 / 9 符箓）均有材料、价格、生产与出售路径；初始配方收敛为回灵丹/护体符，主线与支线按阶段发放筑基丹、飞剑、金丹等图谱；生产目标显示材料需求与用途，手动开炉与月结共用核销规则并同步任务计数。丹药贯通突破/修为；九种符箓均可作为一次性战术使用，法器/灵兽提供专属探索加成；战后磨损与灵石保养、开光加工（灵玉/七宝砂炼成上品，效果 +20%）均已落地。范围伤害、反弹、传送等超出当前系统的纸面效果不纳入实现 |
| 世界地图与商路 | 已落地（PC 首版） | 世界 **8 个区域**（云岫山麓 / 青冥灵脉谷 / 万木妖林 / 赤阳古战场 / 黑水泽 / 北岭雪原 / 赤砂矿谷 / 沧浪渡，区域连线双向互通）+ **6 家势力**（万宝灵商会 / 赤阳剑盟 / 天机阁 / 百草丹盟 / 北岭寒刀门 / 听潮阁）；云外九州舆图 10 处重地 + 8 处宗门席位共 18 节点、21 条道路，含手绘图标、题名与地貌底图。可开通并撤销连接节点的资源商路，按月改变主库存与账本，占领/关系恶化时自动中断并给出原因。失地复兴入口已加入；第五阶段仍需验收跨代世界推演与长局生存 |
| 失地后带传人重建 | 已通过真实月结失地及灵脉谷迁址后 1200 月回归 | 山门易手→终局提示→选择在册传人与安全区域→保留十分之一库存、保留普通人口、清空旧产业/商路、迁至新地图节点并由传人接任掌门；测试覆盖新旧角色组织档案。真实月结失地、迁址和灵脉谷重建后 1200 月回归已通过；PC Chrome 已点击「携传人流亡重建」并确认迁址及接任；其他迁址和经济压力情景未穷尽 |
| 百年回看与长局 | 已通过全 store 1200 月验收（2026-12-19） | `longRun1200.sim.test.ts`：真实 store 连续推进 1200 月 × 3 固定种子 × 对照组/掌柜组，逐月检查无 NaN / 负库存 / 负人口。对照组（不主动花钱）百年均未灭宗，期末灵石 278,753 / 338,315 / 268,324，暴露「后期灵石躺赢」；掌柜组（大典 + 拍卖 + 兴修）把期末压到 55,892 / 71,953 / 36,989，且三条出口分别使用 77~81 次 / 346~358 次 / 9 级。失地重建已有独立的真实月结触发及迁址后 120 月回归，不与常规百年测试混算 |
| 势力长期目标 | 已落地（2026-12-19） | `domain/powerGoals.ts`：六家势力各有一条三阶段长期目标（商路臻境 / 以武会友 / 观星问天 / 灵草之约 / 雪岭试刀 / 渡口风云），进度全部从世界事实派生（商路、条约履约月数、已核实情报、区域兴修等级、关系）；阶段锁存，达成奖励 / 破裂惩罚并入月结 `resourceDelta`，同时写通知、宗门历史与账本。地图节点显示「愿」标，区域档案列「此地诉求」，势力卡显示目标条 |
| 中期灵石出口 | 已落地（2026-12-19） | `domain/grandCeremony.ts` 山门大典（300 / 600 / 1200 灵石三档，声望、全体满意度与概率回礼，12 个月冷却）；`domain/auction.ts` 万宝拍卖会（按季确定性拍品 6 种、保守 / 跟价 / 志在必得三档、对手心理价位封顶、每季一次、流拍不扣灵石）；`domain/regionDevelopment.ts` 区域兴修（8 区各一工程 0→3 级，降区域危险度、满级名产、经该区商路月运量每级 +10%）。入口在「经济」面板两张卡与「区域」地点档案 |
| 三座机制型建筑 | 已落地（2026-12-19） | 建筑总数 21 → **24**（`BuildingType` / `BUILDING_CONFIGS` / 维护表 / 蓝图 / 3D 沙盘模型 / 水墨配图全接入，均 3 级封顶、全宗唯一）：**观星台**（探索与试炼风险 -10% / -20% / -30%、天灾预警提前 1 个月、每月把情报最低的一条升一档）；**百草庐**（每月耗灵草 2 / 4 / 6 熬药，突破失败根基伤 / 寿元 / 气血代价 -10% / -20% / -30%，缺草半效）；**招贤馆**（访才候选上限 +1 / +2 / +3、派系冲突概率 -10% / -20% / -30%、每年一次「悬赏招贤」花 200 / 400 / 800 灵石保底最高天赋 ≥ 82 / 86 / 90 的候选）。纯规则在 `domain/specialBuildings.ts` |
| PC 端 UI 适配与验收 | 已落地（PC），真实输入路径已验收 | 本阶段**只做 PC 端**；手机端仍按竖屏游玩（横屏不能游玩），手机端 UI 暂不适配、先不做，等后面再说。PC 端已实机点击调班、客卿委任、同盟求援与年度回看（截图 `acceptance-shots/`、`pc-acceptance-*.png`、`world-sects-verify/`），console 错误 0 |

### 2.2 界面结构（已定案并实现；本阶段只做 PC 端，手机端 UI 暂不适配）

底部 5 个场景化主导航，取代旧的「宗务抽屉塞 11 个标签」：

| 主导航 | key | 二级标签 |
|---|---|---|
| 宗门 | `sect` | 总览、经济、门规、库房 |
| 领地 | `territory` | 宗门地图、建筑清单、建筑图鉴、弟子分配 |
| 门人 | `people` | 弟子、长老、人口治理、派系 |
| 四方 | `diplomacy` | 区域、世界、试炼活动 |
| 纪事 | `chronicle` | 账本、宗门历史、战力 |

**建造唯一入口 = 领地 → 宗门地图。** 旧「建造」按钮已降级为建筑清单。

---

## 3. 定案：不可违反的红线

以下每一条都曾经是"两套规则打架"的事故现场。改动它们之前，先读理由。

### 3.1 同一件事只能有一个权威数据源

| 概念 | 唯一权威 | 派生方 |
|---|---|---|
| 时间与推进 | `clockStore` / `gameStore.nextMonth` | 月报、历史、账本 |
| 资源与生产 | `gameStore`：`spiritStones`、材料、`disciples`、`buildings` | 账本、空间层（只解释停摆与容量） |
| 外交与外部势力 | `worldState` + `advanceWorldMonth`；天下宗门即 `worldState.sects`，两宗往来即 `worldState.sectRelations` | 旧 `otherSects` 顶层副本与旧外交字段**不产生任何结果**；读档时迁入 `sects` 并剥离；宗门关系档位不得另存可漂移状态 |
| 空间规划 | `sectSpace`（地块、放置、容量） | 建筑（落成才创建，拆除即销毁） |
| 人口与角色 | 普通成员与重点人物共用一份名册和排班。`reformStore` 负责人口变动与候选 | 农田、堂口、修行、床位按同一名册核算，资源仅入账一次 |
| 派系与政治 | `reformStore.organization` | `factionState` / `politicalState` 是派生 |
| 账本与历史 | 只解释已发生的事实 | 不得反向伪造资源变化 |

**验收原则：** 任何"新系统"必须能被验证到**改变核心结果**——建了灵田灵草会变多、签了安全契约冲突会变少。只存数据或只写说明而不改变结果，等同于没加。

### 3.2 身份、境界、职位彻底分离

- **身份**（identity）：杂役 / 外门 / 内门 / 核心 / 长老
- **待遇阶位**（status）：166 处判定依赖它，**不要直接改**
- **境界**（realm）：凡人 / 炼气 / 筑基 / 金丹 / 元婴 / 化神
- **职位**（position）：灵田管事、讲经堂讲师……

四者变化互不自动等同。身份变更必须带 `source: 'auto' | 'manual'`——`auto` 表示系统按待遇自动同步，`manual` 表示玩家显式任命。**这是防止身份自锁的关键字段，不要删。**

### 3.3 建造只有一条路

- 地图放设施 = 创建同名建筑 + 扣建造费
- 拆设施 = 销毁建筑 + 解除弟子任职
- `buildBuilding` 是停用接口，只返回提示
- 解锁条件只写在 `domain/buildRequirements.ts`，地图预览与实际建造共用

### 3.4 容量只能有一个算法

统一走 `domain/capacity.ts` 的 `sectHousingCapacity / sectJobSlots / sectWorkers`，只读 `buildings`。

历史事故：容量曾被 5 处各算一遍（建筑配置、placement、修正层、人口层硬编码、捕获快照），玩家能看到 5 个不同的"居所容量"。

**岗位容量是设施级共享资源**：多个组共用同一设施的同类岗位时，必须累计占用，不能每组各自 `min(组人数, 容量)` —— 否则 58 人组 + 30 人组共用一个 80 岗农场会上报 88 人上岗。

### 3.5 具名角色是人口的一部分，不是额外的人

宗门总人口 = 人口组总数 + 具名角色数。

- 标准新局固定 100 人。10 名重点弟子以修炼和战力成长为主，90 名普通成员开局均可上工。所有人有床、有口粮、有唯一去向。
- 具名、任职、转修不会增加人口。有人转修时释放原岗，缺人时由管事按授权补位。未获授权时保持空缺并说明影响。
- 旧档按实际人口迁移，保留人物、师承、仓库与建筑。不得为凑新开局比例删掉旧弟子。重复排班优先保留玩家手令，其次保留必要供养岗位，变更记入迁移摘要。

### 3.5.1 一人一主业，产业各有用途

普通成员无需修为即可在杂役堂接工，杂役堂只赚灵石。农田产粮，药园产草，矿场供矿，作坊消耗原料加工。基础生产建筑可重复建造，山门与藏经阁保持唯一。每座分别占地、占人、收支、停工和升级。

- 调班从来源岗位扣人，再计入目标。待命人数不含已务农者。每个在岗者只计一次产出，不能因具名再获得一套工位。普通人口不产生灵石，灵石由建筑、任务与贸易产出。
- 建九座杂役堂可以，九十人全派去接工也可以。没有农业人手就没有自产口粮，是否能长期维持由库存、订单、粮价、商路和维护共同决定。
- 建造、调班预览与月结共用同一个计算结果。直接标明原岗损失、新岗收益与净变化。月报单列意外、贸易和一次性费用。
- 建筑清单与「建筑图鉴」标签页共用 `BUILDING_CONFIGS` 全部 24 种：已建显示等级，未建显示中文解锁条件（`buildRequirements.ts` 的 `buildRequirementReason`）。

### 3.6 供养压力必须产生流失

人口超过农业承载力时，先降效率与健康，**再产生迁出**（原本地规格 02 §5 的规则，文档已清理，规则以本条与 §3.4 容量算法为准）。

只降 health 不产生流失，人口会一路涨过产能，断粮变成永久常态（历史实测：100 人百年涨到 179，粮仓长期为 0）。

死亡率按「人均概率」计算：各年龄段死亡率要先除以总人口，不能累加后直接乘总人口 —— 否则 58 人的组一个月会死掉七八个。

### 3.7 数值红线（长局不变量）

用 20261112、777、20261209 三个固定种子分别跑 120 月。新经济实测前不预设期末灵石。每轮记录最少存粮、第一次缺粮、欠俸、净收入、购销额、修炼投入和人口变化。

- 自治组只执行明确授权的行为，禁止脚本额外卖草补钱。正常年景应能维持首年基本供养，无需玩家每月救急。
- 自给、集中接工外购、药园贸易三条路线使用相同初始条件。分别测试平年、歉收和商路中断。比较生存、培养和扩张代价，允许高风险策略失败。
- 任何路线都不得重复占人、无料生产、库存透支或重复入账。危机出现时能追溯原因，并在不可逆损失前给出可执行的补救。现行校验以 `src/store/numericAudit.sim.test.ts` 为准（见 §5）。
- **开山贺仪（2026-12-19 新增，2026-12-20 去劳务账后改档；开局经济缓冲）**：新宗开山第一年由四方道友送来贺仪——第 1~6 月每月 +90 灵石，第 7~12 月每月 +50 灵石（共 **840**），第 13 个月起停止。它是独立收入行「开山贺仪」，不吃建筑产出乘区，但必须同时计入月报、月净与各面板预计月净（唯一来源 `domain/balance.ts` 的 `openingSubsidyAmount` / `openingSubsidyMonthsLeft` / `OPENING_SUBSIDY_TOTAL`）。目的：把去劳务账后的首月缺口拉平，同时保留"一年内必须把产业跑顺"的压力；第 1/6/11/12 月各有一次通知提示。
  - **当前口径（2026-12-20）**：无劳务账后首月只有开山贺仪 +90、支出 −77、净 **+13**，余额 **1013**，与月报/历史对齐（实机 `labor-cleanup-verify/`）。
  - **历史快照（2026-12-19，旧档 50/25 共 450）**：120 月体检（最低限度操作 × 3 种子）期末 3880 / 7300 / 4511，区间最低 980 / 982 / 260，最长连续赤字 17 / 11 / 23 月；首月约 +4.2。该组数字已不代表现行贺仪口径，现行长局以 `longRun1200.sim.test.ts` 为准。

**历史对照**　旧版三种子期末为 2420 / 2851 / 2782；后来的劳力实验为 12338 / 7027 / 13460。旧脚本曾主动卖掉超过 20 份灵草，这两组结果均不能证明无人干预时收支健康，均仅供历史回溯。

> **2026-12-13 新开局重测：未通过、不能作为红线。** 现有 `numericAudit.sim.test.ts` 仍推进旧的弟子/建筑自动经济月结，未整合订单、普通人口劳务工资和粮食供需，三个种子灵石期末分别约 **−155 / −481 / −120**，各出现 88 / 102 / 97 个含负灵石月份；最长负净收入为 120 月。此脚本明确标为“旧版主线体验体检”，不能证明新的 10+90 规则已平衡。下一步需要先把月结快照、食物/工资、弟子俸禄、建筑维护和灵石余额统一到一条结算，再建立无自动卖草的分路线体检。
>
> **历史红线变更记录（2026-12-12）：** `1480 / 1752 / 2782` 与 `2420 / 2851 / 2782` 都是当时旧版规则、旧脚本设定下的历史快照；随第一阶段人口与经济改动不再代表现行达标线。

补充锚点：
- 境界产出系数 `REALM_OUTPUT_MULTIPLIER`：凡人 0.7 / 炼气 1.0 / 筑基 1.5 / 金丹 2.2 / 元婴 3.2 / 化神 4.5
- 建筑加成只来自设施升级（Lv≥2 起每级 +5%，封顶 +20%），**劳力缺口不打折全宗产出**（否则设施越多游戏越难）
- 关键角色关注上限 24 名

### 3.8 视觉定案（现行，此前有一份完全相反的旧规范已废弃）

| 职责 | 名称 | 色值 |
|---|---|---|
| 面板底 | 暖纸 | `#E9D9B5` |
| 面板浅底 | 纸白 | `#F2E8CE` |
| 纸面暗部 | — | `#D8C6A2` |
| 选中底 / 主文字 | 墨褐 | `#2A2520` / `#443C31` |
| 重要与警告 | 朱砂 | `#A83B2B` |
| 装饰与等级 | 古铜金 | `#B08A4A` |
| 正面与增长 | 竹青 | `#718D7A` |
| 弱化文字 | — | `#7A6E5C` |

**硬约束：**
- 不做深色面板（`--ui-paper` / `--ui-ink` 体系）
- 金色稀缺，不做默认装饰色
- 不用墨绿底（明确反感）
- 界面不许留英文枚举值
- 不出现"AI 把精致元素拼在一起"的观感：材质只允许三种——纸张、铜金、山水

> 本节即**现行视觉唯一规范**；色值同时落在 `src/index.css` 的 `--ui-*` 变量中。
> 旧《UI设计规范》「夜色墨金」深色版与 `docs/specs/12-UI视觉设计规范.md` 均已作废并删除（2026-12-19），禁止按旧版改回深色面板。

### 3.9 离场唯一管线与掌门保护（2026-12-31 定案；✅ 阶段 3 已落地）

- **掌门不可被直接逐出山门**：`identity === 'master'` 或治理层 `currentMasterCharacterId` 的弟子，`kickDisciple` 必须返回 `{ ok:false, reason }`（先禅让/另立掌门后方可逐出），UI 驱逐按钮禁用并说明。
- **离场只过一道门**：逐出、降层、死亡、叛逃、飞升、事件移除等全部收口到 `src/domain/departure.ts` 统一清理岗位/居所/堂主、`masterId`/`daoPartnerId`/`friendIds`、在途试炼（释放探索区域锁）与关联 `pendingEncounters`、`followedDiscipleIds`、`reformStore` 在任职位任期（写 `endedAt`）与掌门指针，行囊统一走 `reclaimDisciplesInventory`。
- **反例禁犯**：在 action 里手写 `disciples.filter(x => x.id !== id)` 后只顺手清一处 `assignedDisciples` 就交差。

> **阶段 3 落地记档（2026-12-31）**：新增纯函数模块 `src/domain/departure.ts`（`planDiscipleDepartures` / `planReformDepartures` / `isMasterProtectedDisciple` / `pickDepartureInventories`），统一收口手动逐出（`kickDisciple`）、降层（`demoteReformCharacter`）、自然寿终/叛逃（`nextMonth` 内，行囊已结算故 `reclaimInventory:false` 防双收）、事件移除（`resolveEvent` 传离场者移除前快照回收装备）、飞升（通天塔挑战成功）五条离场主路径与流亡重建外键清理；清理面覆盖岗位/堂主 `managerLocked`、`masterId`/`apprenticeIds`/`daoPartnerId`/`rivalId`/`friendIds`/`designatedHeirId`、在途试炼（探索移除释放区域锁、普通试炼复位并解随行 `onTrialId`）、`pendingEncounters`/`followedDiscipleIds`/`wishes`/`entrustments` 与政务任期 `endedAt`/归档/掌门指针。UI 驱逐按钮对掌门禁用并明示原因，二次确认失败不关框。`newGame`/`resetGame`/`loadFromSlot` 在 store 内即时水合治理层并重置临时 `uiStore` 弹窗；`clockStore.reset`/`restoreSnapshot` 保留仍挂载弹窗锁。`populationWiring.test.ts` 旧档单组测试预期由 100 普通人口改为「100 − 已水合具名数 = 普通组」，因旧预期恰依赖 Bug #5 未水合状态；全宗总人口（普通组 + 具名）仍守恒 100。
> **长局基线核对（1200 月 × 3 种子）**：本阶段后单独实测，对照组期末灵石 180,685 / 180,839 / 180,787、掌柜组 2,440 / 2,310 / 2,370，与阶段 2 重标定基线完全一致、零漂移（百年内未灭宗、无 NaN、掌柜组仍远低于对照组 80% 红线），无需重标数值。

### 3.10 月结账本单一入账与逐月守恒（2026-12-31 定案；✅ 阶段 2 已落地）

- 灵石收入/支出只走一个入账通道，禁止同一笔奖金既直接加余额又 push 进收入明细；天灾/连锁事件等一次性收支也必须入明细。
- 正常结算月份恒成立：`期末灵石 − 期初灵石 === 月报收入合计 − 支出合计 === 历史曲线末条 netIncome（顶栏月净）`；月报存数组快照不存引用；破产判定与 `monthsConsecutiveNegative` 落库用同一个完整明细月净。
- **基线处置定案**：修复双入账/离场清理导致长局灵石或派系数值基线漂移时，确认变化来自 bug 修复后**重新标定基线并在本文档记档**，不为凑旧数字保留漏洞。

> **阶段 2 落地记档（2026-12-31）**：订单、叛逃扣款、契约收支、试炼灵石奖励、大比、自动交易、连锁事件、天灾全部只写 `spiritStoneIncome` / `spiritStoneExpense` 明细，最终余额统一按 `state.spiritStones + (收入合计 - 支出合计)` 结算；`generateMonthlyReport` 改为数组快照，月报/季报/年报挪到全部流水入账后生成；破产与 `monthsConsecutiveNegative` 放到连锁/天灾结算后按同一 `monthNet` 判定（1 次调用）。新增 `monthlyLedgerConservation.test.ts` 4 项正向防线。
> **长局基线重标定（1200 月 × 3 种子）**：`longRun1200.sim.test.ts` 本身不接生产订单，故双入账去除对它无直接扣减；本阶段前后对照实测（同为阶段 1 后代码环境）：对照组期末灵石 180,685 / 180,839 / 180,787（阶段 1 前 180,685 / 186,728 / 180,680，仅随机分支微漂 <0.05% 至 3%，均未灭宗、无 NaN），掌柜组期末 2,440 / 2,310 / 2,370（仍远小于对照组 20% 红线）。`PROJECT.md` §2.1 所记 2026-12-19 的 27.8 万/33.8 万/26.8 万属旧经济规则快照，现行长局基线以本条 18.07 万~18.08 万（对照组）与 0.23 万~0.24 万（掌柜组）为准。

### 3.11 存档输出契约与持久化容错（2026-12-31 定案；✅ 阶段 1 主链路、阶段 5 全字段健康检查闭环）

- 自动档恢复（`mergeSavedGame`）与手动槽恢复对非空数组/对象字段全量兜底（从初始状态自动派生校验清单），不透传 `null`/`undefined`；恢复已开始的存档时 `showMainMenu` 必须为 `false`，玩家能在仅有自动档时继续游戏，开辟新宗写入所选槽位。
- 任何 localStorage 读写失败（含 `QuotaExceededError`）不得向业务调用方抛异常；自动档 storage catch 后不得二次裸写重抛；手动保存失败必须如实提示玩家。`GameClock` 循环体异常不得导致下一帧丢注册；`ErrorBoundary` 必须提供「回主菜单」与「清坏自动档」逃生口。
- 【✅ 阶段 5 补全】`mergeSavedGame` 通用兜底按 `createInitialState()` 派生覆盖数组/对象/数值/字符串/布尔/初始 `null` 可空字段，深度归零嵌套容器非有限数值并剥离非法 `reformSnapshot`；`fuzzSchema.healthIssues` 同步升级为全量非空容器自动派生校验 + 非有限数递归扫描。

### 3.12 跨账状态驱动同步与准入同源（2026-12-31 定案；跨账水合/UI/锁 ✅ 阶段 3 已落地；准入与定价 ✅ 阶段 4 已落地）

- 【✅ 阶段 3 已落地】`reformStore` 水合与跨账同步跟随 `gameStore` 动作触发（`newGame` 后立即完成水合并覆盖在册弟子），不依赖打开 `ReformOverviewPanel`；`newGame`/`loadFromSlot` 重置临时 `uiStore` 弹窗；仍挂载弹窗的时钟锁不被 `reset`/`restoreSnapshot` 偷清。
- 【✅ 阶段 4 已落地】派遣试炼/探索资格（含 `ADULT_AGE`、`onTrialId`、`isBreakingThrough`、`isLearningSecret`）统一收口到 `src/domain/dispatchEligibility.ts`（`canDispatchTrial`/`canExplore`/`canExploreAssistant`），store 与 `WorldPanel` 共同调用；`TrialCard` 派遣失败展示 `reason`（内联错误提示），只在 `r.ok` 时收起候选面板，已删除 `'should not happen'` 静默关窗。
- 【✅ 阶段 4 已落地】弟子兑换原材料与成品的贡献成本按**固定标准单价**由 store 计算（`src/domain/contributionPricing.ts`）：丹/器/符取配置表 `contributionCost`，灵兽取 `max(50, spiritStoneCost × 3)`（与自动兑换 AI 同一公式），材料取原 `referencePrice` 公式；`WarehousePanel` 移除手填贡献输入框与「按参考×数量」按钮，只读展示「标准单价 × 数量 = 总贡献」。数量必须为 `≥1` 有限整数；第 4 参仅作兼容保留、绝不参与定价，显式传入 `NaN`/非整数/负数直接拒付，杜绝 `NaN` 穿透与负数倒赚。
- 【✅ 阶段 4 已落地】遭遇符箓加成与消耗判断抽为 `getEffectiveTalismanTactic` / `getTalismanUseAvailability`（`craftingEffects.ts`），UI 按钮与 store 结算同源：纯成功率符被 0.95 封顶且无其他收益时禁用并明示「成功率已达上限」，免伤/草药/灵石/满意度类辅助符照常可用；提示文案改为「先选符再点下方带符按钮才消耗符箓，点普通选项不用符」。
- 详细契约与验收表见第四册 `docs/RUNTIME_INTEGRITY_STANDARD.md`。

### 3.13 交互收口：ESC 浮层栈与原生退出（2026-12-31 定案；✅ 阶段 5 已落地）

- 所有模态弹窗（`Modal.tsx`）开关期间注册进共享浮层栈 `src/utils/overlayStack.ts`，window ESC 仅由栈顶弹窗响应；`GameLayout` 在 `hasOpenOverlay()` 为真时不关闭底层 `activePanel`；地图规划态与政务改名输入框等局部 ESC 消费方同步 `stopPropagation()`，一次 ESC 只关闭当前一层。
- 主菜单「离开此界」统一走 `src/utils/appExit.ts`：原生平台调用 `@capacitor/app` 的 `App.exitApp()`（Android `capacitor.build.gradle` 已注册 `:capacitor-app`），Web/Electron 走 `window.close()`，原生桥异常自动降级且不抛异常。

---

## 4. 架构地图

### 4.1 目录

| 路径 | 说明 | 规模 |
|---|---|---|
| `src/store/` | 状态与动作 | `gameStore.ts` 9298 行（状态、动作与月结；动作数持续增长，以代码为准） |
| `src/domain/` | 纯规则模块 | 65 个模块（不含测试），其中 `reform/` 15 个 |
| `src/utils/gameLogic.ts` | 生成、结算、事件核心逻辑 | 3348 行 |
| `src/components/` | 59 个组件文件（tsx） | 最大 `DisciplesPanel` 2470 行 |
| `src/data/` | 配置数据 | 13 个（建筑、物品、事件、探索、任务……），不含测试 |
| `src/types/` | 类型域 | 25 个 |
| `src/index.css` | 全部样式 | 10257 行 |
| `docs/` | 游戏介绍 | 仅 `游戏介绍.md`（对外介绍） |

> 上表规模为 2026-12-20 实测值，属**易漂移项**；精确数字永远以代码为准，不作红线。

### 4.2 三个 store 的边界

| store | 职责 | 不许做的事 |
|---|---|---|
| `gameStore` | 资源、弟子、建筑、月结、存档、超过百个玩家动作；弟子离场与 `reformStore` 同步的唯一发起方（离场管线阶段 3 落地） | 不单独持有普通人口排班事实；不绕过离场管线直接删弟子列表 |
| `reformStore` | 普通人口演化、候选、角色、岗位分配与人口经济报告；接收 `gameStore` 生命周期内的水合与离场同步 | 人口组岗位为普通成员唯一主业来源；建筑容量过滤后再形成有效在岗，避免越岗虚增产出；不由 UI 面板承担首次水合职责（阶段 3 落地） |
| `clockStore` | 日/时间相位、暂停与倍速 | 不持有游戏事实 |

### 4.3 存档模型

- **三个版本号各管一段，语义成文（阶段 5c）**：
  - `saveFormatVersion = 2`（`src/utils/saveSlots.ts`）——手动存档槽与自动档共用的**结构版本**；只在破坏性格式变更时升。版本不匹配 → 明确拒绝并提示重开新档（`unsupported_version`），不做跨大版本迁移。
  - persist version `23`（`gameStore.ts` zustand persist）——localStorage 自动缓存版本，仅用于丢弃不兼容的旧自动缓存，与手动档版本独立。
  - persist version `1`（`reformStore.ts`）——政务/人口投影账自己的缓存版本。
- **改存档形状不升版本**：阶段 2~5 的材料/关系 ID 化、背包判别联合升级、建筑配置读档重刷、停用字段剥离，一律**不升 `saveFormatVersion`、不拒档**，全部在 `mergeSavedGame()` 规整层做一次性旧字段映射（读一次即弃，规整幂等）；玩家无感。
- **但字段缺失必须规整补全，绝不能崩**：`mergeSavedGame()` 是唯一恢复入口，整段 try/catch，失败降级为"存档不支持"
- **运行时 ID 规范（阶段 5c）**：业务实体 ID 一律走 `newId(prefix)`（`src/utils/random.ts` 唯一出口，形如 `disciple:xxxx` / `history:xxxx` / `book:xxxx`）；禁止 `Date.now()` 或手拼随机串；静态配置 ID 保留语义编号（事件 `D01`、任务 `M01`、建筑 `type`）。
- 6 个手动存档档位（`SAVE_SLOT_COUNT = 6`），全部过同一套规整

### 4.4 云服务与存档上云（2026-12-12 接入，2026-12-15 移除）

按用户要求已撤下 WorkBuddy 账号登录与云存档链路：删除 `CloudSyncBar`、`cloudSyncStore`、`cloudSave`、`cloud` 客户端及其测试，移除 `main.tsx` 启动回调、`gameStore.saveToSlot` 的自动上云钩子、`package.json` / `package-lock.json` 中的 `@tencent-ai/workbuddy-cloud-sdk` 依赖。当前只保留本地 6 槽存档和原有的 TapTap 登录/实名准入体系。

历史记录（仅作追溯，不代表当前实现）：2026-12-12 曾验证 `public.sect_saves` 数据库往返与 RLS 隔离、线上云存档条渲染，以及点击「登录同步」跳转 `www.workbuddy.cn` 授权页；真人扫码后的上云/取回闭环未覆盖。

---

## 5. 质量基线

改动任何东西后，这三件事必须全绿：

```bash
npm run check     # 类型检查（tsc -b --noEmit），0 错误
npx eslint .      # 规范检查，0 错误 0 警告
npx vitest run --no-file-parallelism   # 全量串行回归；2026-12-31 阶段 8 销账后为 141 文件 / 1183 项全过（24 项首轮台账全部普通 it、零 it.fails 挂账；另累计新增 39 项正向测试：账本守恒 4、离场管线 8、准入定价 8、交互契约与原生退出 5、fuzzSchema 全字段专项 2、成因守卫 rootCauseGuards 12；单进程串行）
npm run build     # 生产构建成功
```

### 5.1 三道主动防线（不是一次性脚本，是永久回归）

| 测试 | 在守什么 |
|---|---|
| `fuzzSchema.sim.test.ts` | 随机删字段/置 null/塞 NaN 共 260 轮，存档恢复必须不抛异常；健康检查从 `createInitialState()` 自动派生全部非空容器字段并递归扫描非有限数，含全容器破坏与混合 NaN 专项 2 项 |
| `src/utils/interactionContracts.test.ts` | 交互与原生退出正向守卫（阶段 5 新增，5 项）：多层浮层栈只关栈顶、底层 `activePanel` 让位与幂等出入栈、原生 `exitApp` 优先/异常降级/Web 窗口关闭三分支、Android 工程 `:capacitor-app` 依赖与主菜单调用源码守卫 |
| `fuzzPlay.sim.test.ts` | 6 种子 × 180 月随机乱点，每次验证弟子/殿宇/财库/月报/经济不变量 |
| `fuzzSaveRoundtrip.sim.test.ts` | 存→读→再存→再读，零损耗比对 |
| `src/domain/reform/startingPopulation.test.ts` | 开局三组结构与占比、具名扣减守恒、具名吃粮、岗位共享容量、旧档规整 |
| `src/store/populationWiring.test.ts` + `src/store/laborWiring.test.ts` | 标准新局 10+90、人口守恒、调班与月报主账接线 |
| `src/domain/reform/centurySimulation.test.ts` | 百年人口在固定产能下收敛、不爆炸、最后一年不断粮 |
| `src/domain/reform/centuryTalent.test.ts` | 百年人才：候选 3~8、天才间隔≤12 年、掌门至少更替一次（specs/11） |
| `src/utils/breakthroughCost.test.ts` | 突破失败有根基伤/寿元/气血代价，根基伤真实降低修炼速度且有下限 |
| `reportFood.test.ts` | 月报带人口/产粮/口粮/存粮月数，旧档可选字段不崩 |
| `src/domain/powerGoals.test.ts` + `src/store/powerGoalsE2E.test.ts` | 六家势力长期目标：派生进度、阶段锁存、达成奖励与破裂惩罚、月结账本/通知/历史，旧档缺字段规整 |
| `src/domain/midGameSinks.test.ts` + `src/store/midGameSinksE2E.test.ts` | 三条灵石出口：大典档位与 12 月冷却、拍卖确定性拍品与流拍不扣灵石、区域兴修三级与商路乘区 |
| `src/domain/specialBuildings.test.ts` + `src/store/specialBuildingsE2E.test.ts` | 三座机制建筑：观星台情报推演与降险/预警、百草庐月耗灵草与突破减伤、招贤馆访才上限/悬赏招贤/冲突压制 |
| `src/store/longRun1200.sim.test.ts` | 全游戏 store 1200 月 × 3 种子 × 对照组/掌柜组：无 NaN 与负库存，对照组的灵石躺赢基线 vs 掌柜组三条出口的压制效果 |
| `src/domain/discipleRelations.test.ts` + `src/store/thirdPriorityE2E.test.ts` | 撮合 / 调解 / 托付：成功率与 12 月冷却、失败成好友、双向清宿怨与满意度、托付 6 月修炼 +15% 与期满入账本；真实 store 全链路 6 项 |
| `src/domain/discipleAllocation.test.ts` + `src/store/thirdPriorityE2E.test.ts` | 批量分配 / 批量撤回 / 一键补位：身份门槛、满员与重复逐条跳过、居所不被自动分配、空岗统计与补位 |
| `src/domain/worldSects.test.ts` + `src/store/worldE2E.test.ts`（天下自行演化段） | 供需驱动门人/实力月度演化、年末纪要与年报、两宗关系档位派生与读档规整、交兵/结盟/停战推演、玩家调停改两宗关系且不动玩家好感、旧档缺字段补全 |
| `src/store/roadRepair.test.ts` | 读档自愈：旧存档缺 roads 字段时补铺开局路网、玩家主动拆光空路不误补、缺 sectSpace 兜底、山门移位/空宗不铺 |
| `src/store/bugHuntFixes.test.ts` | 寻 Bug 专项回归（`docs/BUG_HUNTING_STANDARD.md`）：生产订单按在岗弟子推进、任务奖励材料必须在 `SPECIAL_MATERIALS` 中存在、洞府入住/挑战一人一床、赠礼/兑换装备旧装归还且灵兽同步寿元、长老任命/卸任/逐出清岗位与 `managerLocked`、停用杂役堂不再派新人、居所降级超编住户迁出或拒绝降级 |
| `src/store/pathIntegrityFixes.test.ts` | 物品与引用路径审计回归（`docs/PATH_LOGIC_STANDARD.md`）：事件/探索/任务授予的材料必须在 `SPECIAL_MATERIALS` 中定义（无幽灵材料）、商店每件可售商品买卖往返逐项对账、每件物品有商品条目+配方+材料定义、配置 `unlocked` 与开局解锁表一致、事件放行堂主弟子后清 `managerId/managerLocked`、上品符箓可在探索遭遇中被消耗且不会误扣普通库存 |
| `src/store/contentLogicFixes.test.ts` | 文案 / 弟子 / 事件逻辑专项回归（第十透镜）：事件定向效果必配 `targetDisciple`（配置守卫）、D14/D15/D16/S16/O06 群体措辞对群体效果、S05 支持大长老净 +10 其余 -10、W08 收徒不越宗门上榜与床位、事件放行/逐出归还装备与行囊、月结不再留 `status=mortal` 死弟子、杂役无床位同样扣居所不满、连锁事件 `karmaChange` 结算、招收认师写师傅 `apprenticeIds`、W12 赠丹须付回灵丹、事件丹药成本支持上品、飞升/降层人走物留、**`ascension_buff` 24 个月内通天塔渡劫胜率 +15%（过期失效）** |
| `src/data/materialRefs.test.ts` | 材料 ResourceId 卫士（路线图阶段 0→2，6 项）：注册表 ID 集 = `SPECIAL_MATERIALS` 键集、中文名唯一不混旧别名；配方/商店（基础+特殊每种恰好一件）/任务/事件/探索都查 `resourceId`；grep 守卫禁止业务代码以中文材料名作键（白名单仅 `types/resource.ts` 与 `domain/resourceMigration.ts`） |
| `src/domain/resourceMigration.test.ts` | 材料旧键规整层（阶段 2，6 项）：`resolveLegacyResourceKey` 新 ID/中文名/旧别名归一，旧档 `specialMaterials` 中文键 → ResourceId（基础旧别名折成标量增量、脏键丢弃），`normalizeBackpackItems` 旧档背包升级/合并/脏条目丢弃且幂等，奖励列表 `{name,amount}` 归一 |
| `src/store/materialSaveMigration.test.ts` | 旧档材料读档回归（阶段 2/5d，4 项）：`mergeSavedGame` 读旧中文键存档后库存数量一致，旧 `artifact + material:` 背包升级为 `kind:'material'` + ResourceId，试炼奖励归一、幂等、不拒档不升版本 |
| `src/domain/backpackItemGuards.test.ts` | 弟子背包判别联合守卫（阶段 5d，7 项）：`DiscipleBackpackItem` 五类判别联合（material 的 itemType 为 ResourceId，错配编译期报错）；业务代码不得再认 `material:` 前缀/引用 `resolveLegacyResourceKey`（白名单仅 `resourceMigration.ts`）；离宗回收按 ResourceId 结算；store 兑换→取回→库存回滚闭环、仓库命中校验、材料不占 artifact 库存筒 |
| `src/domain/reform/characterAuthority.test.ts` | 双账权威表守卫（阶段 5a，12 项）：`CHARACTER_FIELD_AUTHORITY` 20 键 + `CHARACTER_ATTRIBUTE_AUTHORITY` 9 属性全键登记；`mergeCharacterFromDisciple` 逐字段漂移自愈、政治字段保留、`mentorPinned` 不覆盖师承、新弟子播种、离宗留档、幂等；grep 守卫 `characters.ts` 不直接读弟子侧字段 |
| `src/domain/facilityRuleGuards.test.ts` | 设施规则派生守卫（阶段 5b，5 项）：维护费只认 `computeMaintenance` 不再二次 `/3`、非零 `baseOutput` 全进 `outputProfile`、`standardFacilityRule`/`deriveFacilityRuleFromBuilding` 维护费一致、规则缺失现推兜底、grep 守卫 `facilities.ts` 无 `baseMaintenance` 与二次折算 |
| `src/domain/idGuards.test.ts` | ID 规范守卫（阶段 5c，5 项）：`newId(prefix)` 形状与唯一性；业务代码不得调 `generateId(`、`generateId` 不导出、不得用 `Date.now()` 手拼实体 ID（时间戳豁免）、`SectMapPanel` 无 `Date.now()` |
| `src/domain/politicsResourceGuards.test.ts` | 政务物资口径守卫（阶段 5d，3 项）：`politics.ts` 资源字段全为 `TributeResourceId`（无裸 `string`/`string[]`）；`LEVY_RESOURCES` 每项在 `TRIBUTE_TO_MATERIAL_ID` 有映射；映射值 ∈ `RESOURCE_IDS`、`herbs→herb` 显式、`spiritStones/food/materials` 不入表 |
| `src/store/legacySectFields.test.ts` | 停用外交字段读档剥离（阶段 5d，2 项）：顶层 `otherSects` 与 `worldState.sects` 残余九个旧字段经 `mergeSavedGame` 后全部剥离 |
| `src/domain/relationIdGuards.test.ts` | 人物关系 ID 卫士（阶段 3，6 项）：业务代码不得再访问旧关系字段（白名单 `domain/discipleMigration.ts`），`Disciple` 只暴露 ID 关系字段，政务投影无 `buildDiscipleNameIndex`/`nameToId`，丹药 `targetRealm` 为 `Realm` 且配置合法，解锁 `sectLevel` 为 `SectLevel` 无 `as never` |
| `src/domain/discipleMigration.test.ts` + `src/store/discipleSaveMigration.test.ts` | 人物关系旧档规整（阶段 3，7+3 项）：姓名→ID（重名第一个胜出、查无此人丢弃、自指/脏值过滤、旧键剥离、幂等）；`mergeSavedGame` 后重名不串，同名两位师傅的修炼加成只认 `masterId` 指向者 |
| `src/domain/buildingSlimmingGuards.test.ts` + `src/store/buildingSaveRefresh.test.ts` | Building 真瘦身守卫与读档剥离（4+3 项）：编译期 `Extract<keyof Building, 14 副本键> = never` 反证、开局/建造/升降级实例纯净断言、`stripLegacyBuildingCopies` 幂等不改入参；自动档 `mergeSavedGame` 与手动档 `loadFromSlot` 均剥离 14 个旧副本字段且不升版本不拒档、实例状态保留、临时改 `BUILDING_CONFIGS` 立即生效 |
| `src/store/noAdsMonetizationGuards.test.ts` | 无广告/无变现守卫（4 项）：编译期与运行期保证 `GameState` 无 `adRewardTotal`/`grantAdReward`；`mergeSavedGame` 与 `loadFromSlot` 剥离旧档 `adRewardTotal`（不升版本不拒档、不改灵石）；静态核查 `AndroidManifest.xml`（无 `MockAdActivity` 与 8 项广告专属权限，保留 `INTERNET` 与 TapTap 登录）、`app/build.gradle`（无 Dirichlet/穿山甲/优量汇依赖，保留 tap-login/tap-compliance）、ProGuard 无广告 keep、`DirichletAd.java`/`MockAdActivity.java` 不存在、`SectApp` 无广告初始化 |
| `src/store/monthlyLedgerConservation.test.ts` | 月结账本正向守恒（阶段 2 新增，4 项）：混合订单/试炼/正负连锁连续 6 月逐月断言「余额变动=月报净额=历史净额」与连续赤字同源；月报与季报快照独立不改写；第 6 个赤字月准点破产；源码守卫禁直改 `spiritStones` 与单次 `checkSectCollapse` |
| `src/domain/departure.test.ts` | 离场唯一管线正向守卫（阶段 3 新增，8 项）：逐出/死亡/叛逃/飞升四类离场 × 全量引用矩阵（关系/岗位/试炼/遭遇/心愿/托付/行囊不双收不污染原对象）、掌门保护双口径、库存袋提取、漏挂 `positionIds` 的任期强结与掌门归档、禁手写 `disciples.filter` 赋值删人源码守卫 |
| `src/domain/accessAndPricing.test.ts` | 准入与定价契约正向守卫（阶段 4 新增，8 项）：三类派遣资格四门槛同源、UI 调共享函数与禁手填价源码守卫、全量成品/材料标准单价正整数、数量 `NaN`/小数/负数拦截、store 固定单价扣款与贡献流水一致、缺贡献不动库存、符箓成功率封顶禁用与辅助符可用、开光上品 ×1.2 |
| `src/store/runtimeIntegrityGuards.test.ts` | 运行时与跨账完整性永久正向回归（第四册标准机器守卫，共 24 条对应 15 个实锤 Bug；阶段 5 已全部摘标，零挂账）：阶段 0–4 曾以 `it.fails` 挂账逐步摘标，现已全部转为正式 `it`（`knownBug` 辅助函数已删除）：全字段容器兜底、配额容错不抛、`GameClock` finally 保帧、`ErrorBoundary` 逃生口、月报净额=余额变动、掌门保护与新开局自动水合、职位任期/关系/试炼遭遇离场清理、探索学秘籍禁派、兑换固定单价与 NaN 拦截、试炼候选成年过滤、符箓按钮禁用、弹窗锁保留与跨档 UI 重置、ESC 栈顶派发、原生 `exitApp` |
| `src/domain/derivedStateGuards.test.ts` | 派生不落盘与停用字段守卫（阶段 4→5d，6 项）：`Disciple` 无 `talentDisplay` 字段、grep 禁止业务代码读写 `.talentDisplay`（白名单仅 gameStore 剥离函数）、`deriveTalentDisplay` 现算随天赋变化、旧档落盘值读档丢弃、`OtherSect` 九旧外交字段已到期移除（不再存在于类型） |
| `src/domain/contractGuards.test.ts` | 类型卫生与数值表归位守卫（路线图阶段 1，11 项）：同名导出声明全仓唯一（`SectIdentity` 派生别名白名单 + `Exclude` 写法）、`src/types` 不得再含 `Record<…, number>` 数值表、迁出表可从 data 模块导入、功法书只在 `data/books.ts`、取名去重（撞名换名、全占满加后缀、未传集合时随机流不变）与调用点静态检查 |
| `src/domain/dataContract.test.ts` | 数据契约守卫（`docs/DATA_CONTRACT_STANDARD.md` 第三册，21 项）：身份→居所映射闭集全键、成年年龄单一数字字面量、居所类型数组单一主人；**建筑文案数字 ⟷ 配置/常量**——维护费表唯一来源（无 `baseMaintenanceCost` 副本）且文案「维护约 N 灵石起」= `computeMaintenance`、产出/贡献文案 = `baseOutput`/`BUILDING_CONTRIBUTION_BONUS`、讲经堂/演武场/居所/洞府/英灵祠/山门/阵堂/观星台/百草庐/招贤馆/藏经阁/通天塔全部数值由常量算出后与文案比对；**`eventFlag` 必须已在 `EVENT_FLAG_DURATIONS` 注册**；**`toEventView` 投影键与 `EventStateView` 类型键齐全一致，且全量 26 字段经哨兵值逐一断言取自权威字段 + `canTriggerEvent` 端到端触发反证** |

### 5.2 已建立的排查习惯

- 找 bug 先按 `docs/BUG_HUNTING_STANDARD.md` 的十条透镜逐项过，别靠猜；修完一处要同仓扫同模式、留永久回归、回填本节 §5.1
- 改数据先过 `docs/DATA_CONTRACT_STANDARD.md`（第三册）：五层地图（L0 常量/L1 配置/L2 规则/L3 状态/L4 投影）、八条契约（单一主人、闭集全键 `Record<Key,V>`、字符串走类型、单位周期挂牌、投影派生、配置字段有消费方、文案数字从数据来、哨兵不入库）；改一个事实前先 grep 全仓派生点，改完跑 `dataContract.test.ts`
- 文案涉及数字 / 群体措辞（弟子们、长老们、全体）/ 方向（赠、赚、捐）时 → 回查配置数值与结算函数同一口径；事件新增定向效果必被「定向效果 ⇒ `targetDisciple`」配置守卫覆盖
- 物品/奖励/引用类改动先过 `docs/PATH_LOGIC_STANDARD.md` 的路径判定表（来源→地址→去向→回流→终局；外键全可解析），探针见 `pathIntegrityFixes.test.ts`
- 数值表住 `src/data/`（`discipleGrowth` / `sectLevels` / `talents` / `tournaments` 等），`src/types` 只放类型、名称映射与顺序表；新建数值表放 data，别放 types
- 材料一律用 `ResourceId`（`types/resource.ts`）：新增/引用材料走 `MATERIAL_NAMES` / `SPECIAL_MATERIALS`，查库存与增减走 `domain/resources.ts` 的 `getMaterialCount`/`withMaterial`；中文材料名与旧别名只允许出现在 `domain/resourceMigration.ts`（读档归一）
- 人物关系一律存 ID（`masterId` / `friendIds` / `daoPartnerId` / `rivalId` / `parentIds`）：展示层需要姓名时按 ID 查人（查不到显示「已不在宗门」），不要按姓名反查；旧姓名只在 `domain/discipleMigration.ts`（读档归一），守卫 `relationIdGuards.test.ts`
- 派生值不落盘：能从权威字段算出来的展示文案（如 `deriveTalentDisplay(hiddenTalents)`）只在展示层现算，不进 `Disciple`/存档；读档剥掉旧落盘值（守卫 `derivedStateGuards.test.ts`）
- 建筑实例只信 `type + level`（14 个配置副本字段已从 `Building` 物理删除，禁止加回）：名称/描述/产出/升级费/门槛统一经 `domain/buildingLookup.ts`（`buildingConfig`/`buildingName`）读 `BUILDING_CONFIGS`，容量经 `buildingCapacity`/`getBuildingCapacityAtLevel` 按 `type + level` 现算；旧档副本只在读档规整层（`stripLegacyBuildingCopies`）剥离；同时禁止在函数参数类型里私藏 `discipleCapacity?: number` 之类的实例可选副本键（`tsc` 会漏报），守卫 `buildingSlimmingGuards.test.ts`
- 游戏不接广告、无任何变现方式（2026-12-31 起）：禁止重新引入广告 SDK（Dirichlet/穿山甲/优量汇等）、激励广告奖励、`adRewardTotal`/`grantAdReward`、内购/充值/月卡等变现功能及广告专属权限（位置/蓝牙/读取手机状态/查询所有应用/安装未知应用/通知）；TapTap 登录、实名合规、排行榜与商店更新唤起属于平台能力，予以保留；旧档 `adRewardTotal` 仅在读档时由 `stripLegacyAdReward` 静默剥离，守卫 `src/store/noAdsMonetizationGuards.test.ts`
- 停用字段必须登记移除期限（第三册 §七 停用字段登记表），业务代码零引用，到期后从类型删除并由读档规整层剥离（`OtherSect` 九旧外交字段已于阶段 5d 到期移除）
- 运行时实体 ID 一律 `newId(prefix)`（`utils/random.ts` 唯一出口，`generateId` 私有）；禁止 `Date.now()` 或手拼随机串造 ID，静态配置 ID 保留语义编号（事件 `D01` / 任务 `M01`）；守卫 `idGuards.test.ts`
- 双账（弟子账 `Disciple` ↔ 政务投影账 `Character`）重叠字段以 `domain/reform/characterAuthority.ts` 的 `CHARACTER_FIELD_AUTHORITY` / `CHARACTER_ATTRIBUTE_AUTHORITY` 为准：新增重叠字段先在权威表登记归属，同步只走 `mergeCharacterFromDisciple` 表驱动，别在 `characters.ts` 手写搬运或直接读弟子侧字段
- 设施规则（`FacilityRule`）是派生视图，不跨存档持久化：数值唯一源是 `BUILDING_CONFIGS` 产出/容量 + `computeMaintenance` 月维护；构造规则走 `standardFacilityRule` / `deriveFacilityRuleFromBuilding`，别手传 `baseMaintenance` 再折算
- 弟子背包 `DiscipleBackpackItem` 是五类判别联合：原材料用 `kind: 'material'` + `ResourceId`，丹药/法器/符箓/灵兽各用对应字面量类型；业务代码不得再认 `material:` 前缀，旧档升级只在 `domain/resourceMigration.ts` 的 `normalizeBackpackItems`
- 政务物资（征集/临时授权）用 `TributeResourceId`（`types/politics.ts`），只有需要落到材料库存时才查 `domain/tribute.ts` 的 `TRIBUTE_TO_MATERIAL_ID` 显式映射，别和材料 `ResourceId` 混用
- 存量数据整改（中文名键、按名关系、重复类型、数值表归位、实例瘦身、双账收敛、设施规则、ID 规范）按 `docs/STANDARDIZATION_ROADMAP.md` 的六个阶段推进：一阶段一提交，出口跑全套，阶段 2~5 走 `mergeSavedGame` 规整层映射/重刷、不升版本不拒档（阶段 0/1/2/3/4/5 及 4d `Building` 物理瘦身「真瘦身专项」全部 ✅）
- 看到"测试数莫名变少"→ **先怀疑缓存**（`node_modules/.vite`），不要怀疑自己写了 bug
- **同一时间只跑一个 vitest 实例**：并发跑多个 `npx vitest run` 会因缓存文件竞争，出现"66~67 文件 / 1~2 errors"的假失败；串行重跑即恢复 68 文件 / 584 项
- 改 CSS 变量收口后 → 必跑对比度审计，阈值 2.6:1
- 加守卫前 → 先反证"会不会把新局冻死"

### 5.3 文档—代码对账（2026-12-12 全量审计）

> 注：本节是 2026-12-12 的审计存档，当时引用的 `specs/*` 规格文档从未入库并已于 2026-12-19 清理；结论以本文件 §2/§3 为准，下列条目仅作修复记录回看。

**结论：核心事实层（架构数字、数值红线、视觉色值、20 个系统的模块存在性）全部吻合；差距集中在 6 条"规格写了但代码没接完"的规则。**

| # | 规格出处 | 规格要求 | 修复后状态 | 性质 |
|---|---|---|---|---|
| 1 | specs/05 §3 | 突破失败有进度损失 **+ 健康/寿元代价 + 可能根基伤** | **已修**：新增 `rootScar` 字段（每 20 点 -5% 修炼速度，下限 60%），失败扣寿元/气血，`attemptBreakthrough` 返回完整代价并写入通知。旧档默认 0 | 规则缺口（玩家可感） |
| 2 | specs/03 §4/§6 | 掌门风格影响资源取舍、风险判断、人才评价 | **已修**：`issueGovernanceDirective` 接通 `executeGovernanceCommand`（此前死代码），执行结果改变年度测灵的天才阈值；UI 有「颁行方针」入口与偏差反馈 | 死代码（玩家不可感） |
| 3 | specs/04 §1 / specs/11 §4 | 每年候选 **3～8 名** | **已修**：`generateAnnualCandidates` 默认上限改 8，`inspectCandidates` 显式传 8；招徒入口仍为 3~5（语义不同） | 参数收窄 |
| 4 | specs/07 §3 / specs/11 §3 | 月报中能看到未来 3～6 月供养缺口 | **已修**：`MonthlyReport` 加 `food` 可选字段，月结后回填产粮/口粮/断粮/存粮月数，弹窗显示预警；旧档自动隐藏 | 入口缺失 |
| 5 | specs/11 §2/§4 | 百年模拟覆盖掌门更替、天才间隔、候选/培养数量 | **已修**：新增 `centuryTalent.test.ts`，3 种子 × 100 年验候选 3~8、天才间隔≤12 年、掌门至少更替 1 次 | 验收覆盖不足 |
| 6 | specs/08 §4 | 旧档版本化幂等迁移，失败先备份 | **已裁定**：以项目书 4.3「拒档不迁移」为准；specs/08 §4 已加作废标注 | 文档矛盾 |

**已核对无误的事实**（逐条有代码证据）：境界系数 0.7/1.0/1.5/2.2/3.2/4.5、建筑 Lv≥2 每级 +5% 封顶 +20%、关注上限 24、英灵祠容量 2/4/6、`saveFormatVersion=2` / `SAVE_SLOT_COUNT=6` / persist v23、视觉 9 个色值在「项目书 ↔ specs/12 ↔ CSS 变量」三处完全一致、`gameStore` 7924 行 / 113 动作（接口函数字段）、20 个系统的模块与入口均存在。

> 规模数字说明：行数和动作数是**易漂移项**，每次改动都会变。本文件记录的数值为 2026-12-12 全量审计实测值，仅作量级参考；精确数字永远以代码为准，不要把它们当红线。

**裁定与收尾：** 6 条已于 2026-12-12 全部修复或裁定，其中第 1 条触发了数值红线更新（见 §3.7 变更记录）。
新增永久回归：`breakthroughCost.test.ts`（失败代价）、`reportFood.test.ts`（月报供养）、`centuryTalent.test.ts`（百年人才）及治理指令/候选数量断言。

#### 5.3.1 第二轮全量审计（2026-12-12，最后一遍）

在第一轮 6 条修复基础上再逐条核对「文档↔代码」与「文档↔文档」，又发现 8 处偏差，已全部修正：

| # | 类型 | 问题 | 处理 |
|---|---|---|---|
| 1 | 文档↔代码 | 项目书 §2.1 写「每区 4×5=40 格」，代码 `REGION_GRID` 实为每区 20 格、两区共 40 格 | 项目书改为「每区 20 格、两区共 40 格」；`spacePlanning.ts` 注释口径同步 |
| 2 | 文档↔文档 | 设计大纲末尾追加纪要同样写「每区 4×5=40 格」 | 同步为每区 20 格 / 两区共 40 格 |
| 3 | 文档↔代码 | specs/01、specs/05 写「引气」境界（7 档），代码与项目书均为 6 档、`qi` 即炼气期 | specs/01、05 改为 6 档并注明「引气已并入炼气期」 |
| 4 | 文档↔代码 | 架构数字漂移：gameStore 7882/7884→实为 7924 行、106→113 动作；gameLogic 3263→3287；specs 700→704 行；项目书自身 §4.1 与 §5.3 行数不一致 | 全部更新为实测值，并注明「规模数字是易漂移项，以代码为准」 |
| 5 | 文档↔文档 | `docs/数值体检报告-120月.md` 仍把旧红线 `+1480/+1752/+2782` 当现行值 | 头部加「红线已更新」标注，指向项目书 §3.7；历史数据保留为快照 |
| 6 | 文档↔文档 | `docs/身份体系落地规划.md` 头部仍写「第一步待施工」，实际三步已落地；正文红线条目均为旧值 | 头部状态改为「三步已落地、施工记录」，并注明历史数字快照 |
| 7 | 文档↔文档 | 项目书 §7.1 记 specs 01~11 共 498 行，实测 502 行 | 同步为 502 行 |
| 8 | 文档↔代码 | `numericAudit.sim.test.ts` 实测三条红线 `2420/2851/2782`（区间最低 106） | 与项目书 §3.7 一致，确认无漂移 |

**验收（2026-12-12 末）：** `npm run check` 0 错；`npx vitest run` **68 文件 / 584 项全过**；`vite build` 独立目录构建成功（1795 模块）。
> 注：并发运行多个 vitest 实例会出现「66~67 文件 / 1~2 errors」的假失败，串行即恢复，见 §5.2。

---

## 6. 分期重构与验收

沿用已有工程，按下表从上到下推进。每一批都要能独立开局、读档、推进月份和查看结果。实装状态统一写回 §2。旧任务按所在批次合并。

| 批次 | 玩家能做什么 | 验收场景 |
|---|---|---|
| 一 · 百人开山 | 看清全宗去向，调班、撤回、过月 | **基础已落地（PC）**：标准新局精确断言 10 + 90、百张床；58 凡民务农、20 杂役上工、12 外门待安排。调五名成年农工，粮食少 20，灵石不因人口调班增减；月末自动把待安排劳力补入农田与杂役堂。普通成员与具名苗子不重复记账。旧档保留现有人物 |
| 二 · 产业取舍 | 参考《庄园领主》：在宗门领地自由摆放建筑与道路；生产建筑可重复建造、每座独立升级；接工、加工、买粮、经营不同路线；世界地图展开资源节点与其他宗门 | **2D 灰盒闭环已落地（PC）**：领地支持建筑实例与道路布局，建筑连通山门后获得完整运输效率；重复建筑共享人口但各自计容量、维护、等级与订单。当前已接入限时生产订单：绑定具体建筑、接单核销材料、按月按劳力/等级/道路推进、完成奖励、逾期失败、月度补充；世界地图资源节点、其他宗门与商路明确转入第四阶段。3D 模型不纳入本阶段验收 |
| 三 · 识人与托付 | 设置管事权限、重点培养、安排传承 | **人物治理闭环已完成首轮验收（PC）**：堂主任命/替换/免职进入组织任期，任职范围统一为掌门全宗决策、堂主仅限所辖建筑、管事日常经营，掌门交接必须玩家确认；同一堂主任职不可跨建筑重复占位；在册角色可切换普通、重点、核心培养（核心最多6人），培养/师承加成接入月度修炼；可指定/更换/解除师承并沿人物履历追溯师徒链；凡人转修成功后同步成为主线外门弟子、自动分配居所并从指定人口组扣减，人口守恒。转修来源、师承履历、任职与掌门交接均可回看；阶段三核心验收通过，跨代长局压力测试仍归第五阶段 |
| 四 · 宗门与天下 | 以 **2D 世界地图节点图** 为第一版：查看资源节点、其他宗门与势力关系；建立商路、贸易、盟友与宿敌关系；处理商路中断、外交和危机，最终支持失地后带传人重建 | 2D 区域/势力/商路首版已落地；流亡重建进入阶段五验收。失地后跨代续局与完整长局门槛见第五阶段 |
| 五 · 百年回看 | 跨代查师承、查产业、查关键决策，随时接管 | 进行中：角色历史/师承、产业账本、宗门大事记及年度/十年总结入口已接入；流亡重建有传人/落点选择并保留旧人物档案。**已验证**：全游戏 store 1200 月常规长局、敌对势力通过真实月结夺取山门后迁址并续跑 120 月；补测：灵脉谷复兴固定情景续跑 1200 月，未再次灭宗、库存非负、期末有灵石及弟子。宗门历史已收录年末天下快照；PC Chrome 实点调班、客卿委任、同盟求援处理与年度回看。不同家底、迁址和随机种子下的经济软锁仍未穷尽 |

各批同步改相关界面和引导。第一批先完成首页人口、岗位调动和月报，再展开其余内容。不得放宽人数、住房等断言来掩盖规则冲突。

### 既有专项清单（按上表排期）

#### P0 —— 玩家能直接撞上的缺口

**炼制与御兽玩法重设计（2026-12-19）**：坊市入口已回到顶栏与底部主导航，并在 PC 实际点击中验证购买/出售与基础材料库存显示。灵兽按品种定价购买，捕捉由玩家指定栖地并按弟子战力、灵草诱饵决定风险与成本；灵契在灵兽苑投入灵草合练，装备灵兽还参与探索遭遇与灵兽原月产。26 种配方已按材料来源、售价、用途与解锁节奏重排，生产目标直接显示材料和成品作用，手动开炉与月结共用生产规则，任务计数同步。探索遭遇支持九种符箓的一次性战术消耗；法器与灵兽的专属探索效果表驱动；战后磨损可用灵石保养；丹药与符箓可用灵玉/七宝砂开光为上品，效果 +20%。PC 已验证坊市入口、交易与弟子装备页开光入口。

| 事项 | 现状 | 为什么是 P0 |
|---|---|---|
| ~~发布上线摸手感~~ | **已完成 2026-12-12** | 已发布至 `xianxia-sect-game-89056.app.workbuddy.host`；云存档条已随 WorkBuddy 登录移除，线上记录仅作追溯 |
| ~~发布域名上验证云登录~~ | **跳转曾验证 2026-12-12，现已移除** | 历史记录：点击「登录同步」曾跳转 `www.workbuddy.cn` 授权页；该入口已按用户要求撤下 |
| ~~炼丹 / 炼器 / 制符深化~~ | **已完成 2026-12-19** | 配方分阶段解锁、手动开炉与月结共用核销规则、生产目标显示材料与用途；丹药贯通突破/修为，九种符箓可用于探索战术，法器与灵兽有专属探索加成，战后磨损可保养，丹药/符箓可开光为上品（+20%）。范围伤害/反弹/传送等纸面效果不实现 |
| ~~手机端 UI 适配（已搁置）~~ | 不列入本阶段待办 | 用户明确只做 PC 端；手机端仍按竖屏游玩（横屏不能游玩），UI 暂不适配，后面再说 |

### P1 —— 体验与内容

| 事项 | 说明 |
|---|---|
| ~~农业承载力随人口扩张~~ | **已完成 2026-12-19**：`farmSlotsForLevel` 让灵田岗位随等级提升（Lv1=60 → Lv5=120，每级 +15），`farmCarryingCapacity` 把岗位换算成可养人口；设施生成（`facilitiesFromBuildings`）与 UI 预览（`laborOverview`）统一口径，升级/扩建灵田都真实提升月结产粮。经济面板「资源库存」直接显示「承载力 N 人 · 现有人口 M · 升灵田可多养」。长局 1200 月经济红线回归通过 |
| ~~事件池扩容与连锁~~ | **已完成 2026-12-19**：事件 24 → 57、事件链 6 → 12（含宗门 / 战事 / 商路 / 师徒 / 游历 / 派系六类新链）、委托订单模板 2 → 10（每期 5 张轮换）、世界 4 区 3 势力 → 8 区 6 势力，舆图同步补 4 处重地与 7 条道路。后续可继续做「势力长期目标 / 对手线」 |
| ~~第二优先：中期目标 + 灵石出口 + 机制建筑 + 1200 月验收~~ | **已完成 2026-12-19**：六家势力长期目标（`powerGoals.ts`）；三条灵石出口——山门大典 / 万宝拍卖会 / 区域兴修（联动区域地图与商路月运量乘区）；三座机制型建筑——观星台 / 百草庐 / 招贤馆（含 3 张水墨配图与 3D 沙盘造型，建筑 21 → 24）；全 store 1200 月 × 3 种子 × 双路线验收通过（对照组期末 26.8~33.8 万灵石、掌柜组压到 3.7~7.2 万，未灭宗、无 NaN/负库存） |
| ~~第三优先：温度与手感~~ | **已完成 2026-12-19**：掌门牵线三动作——撮合良缘 / 调解宿怨 / 托付照拂（`domain/discipleRelations.ts`，弟子详情 → 经历 → 师承交友）；批量分配 / 批量撤回 / 一键补位（`domain/discipleAllocation.ts`，领地 → 弟子分配按弟子查看）；ESLint 360 → 0 条，文档与记忆同步。实机 PC 1582×848 截图 10 张、console 错误 0 |
| ~~仓库整理批量操作~~ | **已完成 2026-12-19**：仓库物品详情新增「整理数量」输入与 1 / 10 / 可买上限 / 全部库存快捷档位，配套 `buyShopItemBatch` / `sellShopItemBatch` 一次结算灵石与库存（配方降级为单次解锁、灵石/库存不足按可承担数量部分成交）。PC 实机点击验证：批量买入筑基丹 3 件花费 600 灵石，console 错误 0 |
| ~~负债的真实代价~~ | **已完成 2026-12-19**：`domain/debtPressure.ts` 统一定义负债压力——灵石为负时弟子满意度 -2～18、修炼效率最低打 9 折，随负债深度与连续赤字月数递进、有硬上限，偿还转正即自动恢复。接入月结满意度与修炼速度，月报「灵石告急」通知点明代价。设计约束：小额短期赤字仅 -2～6 满意度，不击穿离宗线；1200 月经济红线回归通过 |

### P2 —— 长期

| 事项 | 说明 |
|---|---|
| 失地后带传人重建与天下长局 | 重建闭环基础入口已实现并专项覆盖（传人/安全落点选择、十分之一资源、普通人口保留、旧产业与商路清空、新址落图、掌门任命与旧人物留档）；已用真实月结触发敌对势力占领山门，验证旧地不可作为避难点、传人迁至灵脉谷并续跑 1200 月；PC Chrome 重建按钮已实点通过；其他经济压力情景未穷尽 |
| 1200 月完整游戏长局 | 全 store 1200 月验收已通过（2026-12-19，3 种子 × 对照组/掌柜组，见 §2.1 与 `longRun1200.sim.test.ts`）；经济面板新增「掌柜手札」：看月净与存粮、按需办大典/兴修/参拍；拍卖交割按仓库储备调整，玄铁≥88 或灵纸≥96 时，对应批次改发开光稀材，旧库存不强制变动 |
| PC 端流程验收 | 已完成：调班、客卿委任、同盟求援处理、年度历史回看均有实机点击记录（截图见 `acceptance-shots/`、`pc-acceptance-*.png`、`world-sects-verify/`，console 错误 0）；手机端仍竖屏游玩、横屏不能游玩，UI 暂不适配（已搁置，不列入本阶段待办） |
| 灵兽专属能力与产出联动 | 基础灵契成长已落地，灵兽主动技能和灵兽原产出对战斗/经营的专属联动仍可深化 |
| 百年长局数值校准 | 对照组已能稳定跑到 100 年（不再出现早期持续负灵石），后期灵石冗余由三条出口承接；可继续按阶段提高出口价格与解锁门槛以延长「有钱可花」的曲线 |

### 明确不做

- 一次性大重构
- 千人实时战斗、寻路、个体可视化模拟
- 完整家谱、血统遗传、无限社会学模拟
- 用压缩寿命解决节奏问题
- 把自动化永久删除（应作为可配置制度）
- 为填"忙碌感"每月强制弹多个窗口

---

## 7. 文档地图：谁准、谁只是历史

### 7.1 现行文档

| 文件 | 地位 |
|---|---|
| **本文件 `PROJECT.md`** | **唯一真相源**。规则看 §3、现状看 §2、验收看 §6，冲突时以此为准 |
| `README.md` | 对外说明与运行/构建/测试命令（索引指向本文件与游戏介绍） |
| `docs/游戏介绍.md` | 面向玩家的玩法与世界观介绍 |
| `docs/BUG_HUNTING_STANDARD.md` | 第一册：怎么找（15 条排查透镜） |
| `docs/PATH_LOGIC_STANDARD.md` | 第二册：东西通不通（路径与外键） |
| `docs/DATA_CONTRACT_STANDARD.md` | 第三册：字段与口径谁说了算 |
| `docs/RUNTIME_INTEGRITY_STANDARD.md` | 第四册：运行时与跨账完整性权威标准（8 条契约、R1–R5 成因分类学、两轮 21 例反例库） |

> 原先反复引用的 `docs/specs/`（01~12 规格）**从未入库**，已于 2026-12-19 清理全部失效引用；有效规则已收口进本文件 §3、§5、§6。

### 7.2 旧设计文档（不在仓库内，勿作路径引用）

早期设计基线（`修仙宗门管理_设计文档大纲.md`、`修仙宗门管理_改造规划.md`、`docs/身份体系落地规划.md`、`docs/重构开发任务规划.md`、`docs/数值体检报告-120月.md`、`output/…` 导出稿等）均不在本仓库中，相关路径已失效；其中仍然有效的定案已回填到本文件。

### 7.3 已清理的过期文档（2026-12-19，可查 git 历史）

| 已删除文件 | 为什么删 |
|---|---|
| `UI设计规范.md` | 「夜色墨金」深色版，与现行暖纸体系完全相反 |
| `spec.md` + `tasks.md` | 阶段四·英灵祠规格与清单，全部完成、纯档案 |
| `docs/下一阶段开发计划.md` | 长期滞后，清单零勾选但一半已实现 |
| `docs/竞品分析与优化建议.md` | 草稿 |
| `docs/superpowers/plans/` × 5 | 2026-08-02 旧实现计划 |
| `.trae/documents/` × 2 | 早期 PRD 与技术架构 |

同日一并清理了冗余构建与临时文件：`dist-*` 验证构建、`release-final/fixed/assets` 旧包、`preview/`、`fulltest-latest.log`、3 个代理调试脚本、`pnpm-lock.yaml`；并重建了 `dist/`。

### 7.4 维护规则

1. **新增规格或报告 → 放进 `docs/`，并在 §7.1 登记。** 不要再引用不存在的 `docs/specs/`。
2. **过期文档直接删除，不在仓库内保留归档。** 需要回溯查 git 历史；删除前确认不是现行文档。
3. **改变任何红线 → 先改第 3 节，再改代码。** 顺序反了就等于制造第二份真相。
4. 每次版本号变动，更新本文件头部的时间与版本。

---

## 8. 运行与发布

```bash
npm install && npm run dev        # 本地开发（默认 5173，端口冲突时会顺延）
npm run build                     # 网页版
npm run build:h5-zip              # H5 压缩包
npm run electron:build            # Windows 桌面端
npm run apk                       # Android APK
```

- 技术栈：React + TypeScript + Vite + Zustand + Tailwind
- 多端：Capacitor（Android）、Electron（Windows）
- 移动端含 TapTap 合规登录与实名准入，未通过不进入存档
- 存档仅保存在本机 6 个槽位；WorkBuddy 账号登录与云同步已于 2026-12-15 移除
- **当前线上（2026-12-12 发布，`verified=true`）：** `https://xianxia-sect-game-89056.app.workbuddy.host/?sharecode=XBU5ATAJJ6`；域名仅作发布记录，云登录链路已撤下
- 旧版试玩：`https://xianxia-sect-game.vercel.app`
- 预览面板读的是 `dist/` 目录——**代码改动后必须重新构建进 `dist/`**（`npm run build` 即可完整清空并重建，2026-12-19 实测约 9 秒），否则预览看到的还是旧版。

---

> 这不是一个"点点按钮就结束"的宗门模拟器，而是一部由你执笔的修仙史。
>
> 从一间茅屋开始，到万古长青为止。
