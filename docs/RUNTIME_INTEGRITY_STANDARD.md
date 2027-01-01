# 运行时与跨账完整性标准（第四册 · 权威）

> 立规日期：2026-12-31（阶段 0–5 于同日全部落地销账，24 条台账清零转为永久正向回归；阶段 6 成因入典、阶段 7–8 第二轮 6 条清零、阶段 9 第三轮纪元闸门补强、阶段 10 实机走查弹窗关闭回归修复亦于同日闭环）
>
> 定位：前三册分别管「怎么找」（`docs/BUG_HUNTING_STANDARD.md`）、「东西通不通」（`docs/PATH_LOGIC_STANDARD.md`）、「字段与口径谁说了算」（`docs/DATA_CONTRACT_STANDARD.md`）。本册管**运行时的四大事故高发区**：人怎么离场、钱怎么入账、账与账怎么同步、环境出错时怎么扛住。

## 零、立规复盘：为什么「标准全绿」漏掉了 2026-12-31 那 15 个 bug

2026-12-31 全仓专家级排查在测试基线 135 文件 / 1120 项全绿的前提下，实锤了 15 个玩家可触发的 bug（3 个致命级、3 个严重账权错、4 个逻辑漏洞、5 个交互故障，部分互相组合）。复盘发现不是「没有规则」，而是现有防线存在五个结构性缺口：

1. **规则只写了文字，机器测试只抽查了单一路径**：第二册早已规定「删除弟子时必须清试炼、清堂主」，但 `pathIntegrityFixes.test.ts` 只测了「事件 D06 放行堂主」一个格子；`kickDisciple`、`demoteReformCharacter` 各写各的删人 `filter`，各自漏清一半。
2. **行囊回收共用了，社会关系与在途业务没有**：`reclaimDisciplesInventory` + `mergeDepartureInventories` 在 4 处离场动作里重复粘贴（人走物留统一了），但 `masterId` / `daoPartnerId` / `friendIds` / `trials` / `pendingEncounters` / `reformStore.positions` 没有统一出口。
3. **查账只查「账本自洽」和「无 NaN」，没查「钱包变化 === 账本净额」**：订单奖励走「直接加余额」和「进收入表统一加余额」两条通道各加一次；天灾/连锁事件直接改余额不进明细；月报引用外部数组导致后段 push 改数据；破产判定与连续亏损落库用两套公式。
4. **跨账同步挂在 UI 面板 `useEffect` 上**：`reformStore` 的水合由 `ReformOverviewPanel` 挂载触发，`!hydrated` 时同步器静默跳过；玩家不开政务面板，派系月结一直拿空组织跑。
5. **模糊测试判定标准（oracle）太窄 + 写盘/循环无容错**：`fuzzSchema` 只手写检查十几个数值字段，24 个非空对象/数组字段塞 `null` 原样透传；自动档 persist 写满 `QuotaExceededError` 直接抛给业务调用方（内存半更新），`GameClock` 下一帧调度写在函数末尾导致一次异常永久停走。UI 候选人列表和 store 资格判断各抄一份过滤条件，漏抄字段无测试报警。

### 零·2 第二轮复盘：为什么「24/24 全绿」之后还能再挖出 6 条 bug

六阶段收官后换「玩家动线 + 边界拷问」视角只读复查，又实锤 6 条玩家可触发 bug（详见 §5.3）。**它们不是 6 个孤立事故，而是 5 种反复发作的成因换了马甲**。把成因写成可识别、可拦截的规条，比逐个补洞更重要——这是本册从「事后救火手册」升级为「防复发疫苗」的关键一步。

#### 成因分类学（R1–R5，两轮 21 条实锤全覆盖）

| 代号 | 成因名 | 通俗解释 | 第一轮旧案 | 第二轮新案 | 禁止写法 | 必须写法 | 机器守卫 |
|---|---|---|---|---|---|---|---|
| **R1** | **规则复抄**（Copy-Paste Rules） | 同一条判定被 store、domain、UI 各抄一份；改了真规则，副本还活着 | #9 准入、#10 定价、#11 候选过滤、#12 符箓可用性、#5 各自手写删人 | #3 藏经阁 UI 挡死 store 自动替换；#4 `EventModal` 只认普通库存漏认上品丹；#1 `SystemMenu`「读取」按钮与真读档入口分叉；#2 `ChoiceEventModal` 选项未按余额禁用 | UI 里手写 `learnedTechnique` / `pillInventory.some` / `spiritStones >=` 等资格与负担条件 | 判定收口到 `src/domain/` 唯一纯函数，store 与 UI **共同调用**；UI 只负责展示 `reason` | 源码同源断言 + `accessAndPricing.test.ts` / `interactionContracts.test.ts` 双端覆盖 |
| **R2** | **快路径特权**（Fast-Path Bypass） | 月结主通道有完整校验与下限保护，但「月中即时」「超时自动」「手动收支」走了旁门，直接改余额或跳过校验 | #4 订单双入账、天灾/连锁事件直接改余额不入明细 | #2 月中建筑变故与分支抉择无下限钳制；#5 超时 `auto=true` 跳过 `canAffordChoice`；#6 手动收支绕开 `pendingLedgerNotes` | 在某条 action 里直接 `spiritStones += X` / `spiritStones: s.spiritStones + X`，或用 `if (!auto)` 包裹校验 | 所有余额/声望增减必须过统一数值闸门（下限钳制 + 明细/备注留痕）；`auto`/超时**不是**跳过可负担性的通行证，付不起就跳过或无害降级 | 边界余额探针（灵石 5 连跑月事件/分支/超时）+ 负余额与白拿收益断言 |
| **R3** | **状态驱动缺位**（Screen-Coupled Capability） | 本该由状态或全局机制负责的能力，错挂在某个面板挂载、某个按钮、某个组件监听上，换条路径就失灵 | #5 `reformStore` 水合靠面板挂载；#13 `reset` 偷清弹窗锁；#14 多个 window ESC 监听并发；#15 `window.close()` 无平台分支 | #1 `SystemMenu` 三个自绘弹窗绕开 `Modal.tsx` 不入 `overlayStack`，ESC 穿透关底层面板；「读取存档」只关弹窗不调 `loadFromSlot` | 自绘 `<div className="...-backdrop">` 弹窗、各处私加 `window.addEventListener('keydown')`、按钮里只改本地 `showXxx` | 全局能力只有一个注册中心：浮层出入栈、ESC 仅栈顶响应、读档/退出统一调 store action 或 `appExit` | `overlayStack` 层级测试 + 源码守卫「系统菜单必须调用 `loadFromSlot` / `useOverlay`」 |
| **R4** | **清单手抄**（Hand-Maintained Inventory） | 校验兜底或记账靠手写字段/动作清单，数据结构或业务动作一扩张，新成员自动成为盲区 | #3 `safeArray` 手抄漏项、`fuzzSchema` oracle 只查十几个数；#7 关系外键清单不全；#6 职位任期漏写 | #6 `pendingLedgerNotes` 靠每个花钱 action 手动 push 一条，新增兑换码/任务/商店/建造退款/保养即漏记 | 写死「需要检查的字段数组」「需要备注的 action 名单」 | 从 `createInitialState()` 自动派生检查全集；账本备注按**前后余额差额自动生成**，不逐 action 手抄 | `fuzzSchema` 全容器自动派生 + 「任意手动收支后月报备注可解释」差额测试 |
| **R5** | **乐观假设未设闸**（Optimistic Invariant） | 把「玩家肯定付得起」「默认选项一定免费」「余额天然非负」当前提，从不把不变量写成断言 | #10 `x < NaN` 恒 false、#8 假设离场者仍在、#1 假设槽位必然存在 | #2 灵石/声望被扣成负数；#5 W06「商队来访」两个选项全付费，超时回退默认项造成零成本白拿材料 | 用 `if (cost > balance)` 之外的裸加减，或假设 `config.defaultChoiceId` 一定可负担 | 不变量写成机器断言：`balance >= 0`、超时结算后「收益不得无对应支出」、不可负担选项 UI 禁用且 store 拒绝 | `runtimeIntegrityGuards.test.ts` 新增边界不变量用例 + 全付费事件超时专项 |

> **一句话记忆法**：R1 是「两份说明书」，R2 是「后门不查岗」，R3 是「钥匙挂在某个房间」，R4 是「名单靠手抄」，R5 是「默认世界很温柔」。五类成因对应两条新红线（契约 7、契约 8），两轮 21 条实锤无一漏网。

---

## 一、十条契约（新红线）

> 落地状态说明：以下均为**现行强制契约**，阶段 1–5 已全部落地并通过全套验证。历史台账曾由 `src/store/runtimeIntegrityGuards.test.ts` 以 `it.fails` 锁定目标态，现已 **24/24 摘标转为普通 `it` 永久正向回归**，`knownBug` 辅助函数正式删除。契约 6 第 2 条的 `!hydrated` 极短持久化窗口保留显式跳过语义，已如实注记。

### 契约 1 · 离场唯一管线与掌门保护（防「幽灵人 / 幽灵单 / 幽灵职」）【✅ 阶段 3 已落地】

1. **唯一离场入口**：任何让弟子从 `disciples` 消失的业务动作——手动逐出（`kickDisciple`）、降层（`demoteReformCharacter`）、死亡结算、叛逃/低满意流失、事件移除弟子、飞升离宗、流亡重建筛选等——对「清理引用与关联单据」这一步，必须收口到统一离场模块 `src/domain/departure.ts`（纯函数计算 `disciples` / `buildings` / `trials` / `pendingEncounters` / 行囊库存补丁 + `reformStore` 离场指令），禁止在 action 内各自手写 `state.disciples.filter(x => x.id !== id)` 了事。
2. **离场必清引用全集**（双向/外键全清）：
   - 建筑侧：`assignedDisciples` 移除、`clearManager`（`managerId` + `managerLocked`）、弟子侧 `assignedBuilding` / `managingBuilding` 置空；
   - 关系侧：其他人的 `masterId`（同时为师父 `apprenticeIds` 去反向清理，若适用）、`daoPartnerId`、`friendIds`、清理/重置指向已离场者的师承指派与传承指针；
   - 业务侧：在途 `trials`（普通试炼回 `available` 并清 `assignedDiscipleId/progress`，探索试炼移除或复位以释放区域占用锁，随行弟子 `onTrialId` 一并解除）、`pendingEncounters` 中属于这些试炼的未处理遭遇、`followedDiscipleIds`、相关 `wishes`/`entrustments` 的失效引用；
   - 政务侧（`reformStore`）：`organization.positions` 中该角色的在任职位必须写 `endedAt`（不得留下永不结束的任期）；若该角色为 `leadership.currentMasterCharacterId` 则不得直接删人（见第 3 条）。
3. **掌门保护（2026-12-31 用户拍板定案）**：掌门**不可被直接逐出山门**。`kickDisciple` 对满足以下任一条件的弟子返回 `{ ok: false, reason: '掌门之位不可轻废，请先禅让或另立掌门' }`（非掌门不得删人）：
   - `disciple.identity === 'master'`；或
   - 其 ID 为 `reformStore.organization.leadership.currentMasterCharacterId`。
   UI（`DisciplesPanel`）驱逐按钮同步禁用并给出说明；传位/禅让后原掌门身份转为非掌门才可逐出。
4. **行囊回收继续统一**：沿用 `reclaimDisciplesInventory` + `mergeDepartureInventories`，并入离场管线统一产出库存补丁，人走物留、不凭空蒸发。

### 契约 2 · 账本单一入账通道与逐月守恒（防「白嫖双份 / 三套账 / 破产口径漂移」）【✅ 阶段 2 已落地】

1. **灵石只过一条入账通道**：月结中每一笔灵石收入或支出，**要么**只写明细（`spiritStoneIncome` / `spiritStoneExpense`）由汇总统一增减余额，**要么**直接改余额的同时必须写明细——严禁同一笔收益既 `spiritStones += X` 又 push 进 `spiritStoneIncome`（订单奖励双倍入账即此反例）。
2. **明细与总账同归一**：天灾（`calamity.effects.spiritStoneChange`）、连锁事件（`chainEvent.effects.spiritStoneChange`）等一次性收支必须作为独立明细行（如「天灾冲击」「连锁事件」）写入 `spiritStoneExpense` / `spiritStoneIncome`，保证下式在**非破产/正常结算月份**恒成立：
   `期末灵石 − 期初灵石 === 收入合计 − 支出合计`（如存在破产罚没等特例，须单列「破产结算调整」明细行使等式闭环，不允许有隐形加减项）。
3. **月报存快照、不存引用**：`generateMonthlyReport`（或月结落库处）写入 `monthlyReport.spiritStoneIncome` / `spiritStoneExpense` 时必须做数组切片拷贝（`[...list]` 与元素拷贝），且月报必须在**全部收支明细生成完毕之后**生成，或在全部明细生成后统一构造月报快照——禁止先建月报再后续 push 共享数组。
4. **四处同源**：顶栏「月净」（`spiritStoneHistory` 末条 `netIncome`）、月报弹窗净收益、历史曲线 tooltip、`monthsConsecutiveNegative` 累计与 `checkSectCollapse` 破产判定的净额口径，必须使用同一个已对齐的月净额；先算完整明细净额，再判破产与连续亏损，最后统一落库。
5. **进度完成判定禁止裸浮点累加等号陷阱**：试炼进度用 `startMonth + durationMonths` 或已结算月数计数判定完成（或容差 `>= 100 - 1e-6`），不依赖多次小数相加后精确 `>= 100`。

### 契约 3 · 存档输出契约与持久化容错（防「坏档死循环 / 配额满连锁崩」）【✅ 阶段 1 主链路已落地，阶段 5 全字段健康检查闭环】

1. **恢复层输出类型契约**：
   - `mergeSavedGame` 与 `loadFromSlot`（手动槽恢复）对所有**非可选、非空容器字段**（数组与普通对象）都必须保证恢复结果类型与初始状态一致——不得靠手抄 `safeArray` 名单漏项。实现方式：从 `createInitialState()` 自动派生「非空数组键集合 / 非空普通对象键集合」，逐项做 `Array.isArray` / `isPlainObject` 校验兜底（对缺失或错误类型的值回退到当前安全默认对象），排除明确拒档的骨架字段（`disciples` / `buildings` / `settlementGuard`）。
   - `settlementGuard` 等骨架门槛拒档时必须整档干净降级（`reject()` 返回完整初始态 + `unsupportedSaveNotice`），不得半新半旧。
   - 【阶段 5 补全】`mergeSavedGame` 通用兜底扩展至字符串/布尔/初始 `null` 可空字段与嵌套容器非有限数值（拦截 `NaN ?? 默认值` 穿透），被污染为非对象的 `reformSnapshot` 载荷直接剥离；`fuzzSchema.healthIssues` 改为从 `createInitialState()` 自动派生全部非空容器字段逐个校验并递归扫描非有限数值，新增全容器破坏与混合 NaN 专项测试（全量 140 文件 / 1171 项验证通过）。
2. **UI 临时态不作为存档恢复事实**：
   - `showMainMenu` 属于会话导航态：自动档恢复（`mergeSavedGame`）恢复出「游戏已开始」的进度时，`showMainMenu` 必须为 `false`（玩家重新打开网页应直接回到上次宗门，而不是撞上一个「继续游戏」灰掉的主菜单）。
   - `uiStore` 的临时弹窗开关（`showShop`、`activePanel`、`showNotifications`、`showNotifications` 面板态、`siegeReport` 等）在 `newGame` 与 `loadFromSlot` 时显式重置（新开局引导 `showOpeningGuide` 按新开局既定设计单独处理）。
3. **写盘失败绝不外抛**：
   - `gameStore` 自定义 persist storage 的 `setItem` 在捕获写入异常（含 `QuotaExceededError`、序列化异常）后**不得再次裸调 `storage.setItem` 兜底重抛**；捕获后吞掉写盘异常并记录一次节流提示/告警标记（可写入非持久化运行时变量或 console.warn），保证 zustand persist 的 `set` 链不向外抛错、内存状态完整一致。
   - `src/utils/saveSlots.ts` 的 `saveToSlot` / `deleteSlot` 改为返回 `{ ok: true } | { ok: false; reason: string }`（返回结构不破坏忽略返回值的旧调用方），`getSlots` / `readRawSlots` / `loadFromSlot` 把 `storage.getItem` 纳入 `try/catch`（`getLocalStorage()` 获取失败也安全返回空/失败结构），**任何读写异常均不外抛**。
   - `gameStore.saveToSlot` action 与 `SystemMenu` 的 `handleSave` 必须接收并处理 `{ ok: false, reason }`：保存失败明确 toast「保存失败：存储空间不足…」，不得显示「已保存」。
4. **崩溃恢复有逃生口**：`ErrorBoundary` 除「重新载入」外，必须提供：
   - **返回主菜单**（仅切内存态 `showMainMenu: true`，不写坏自动档）；
   - **清除损坏自动档并回主菜单**（`localStorage.removeItem('sect-game-save')` + `removeItem` 政务持久缓存或复位后跳转主菜单/刷新），玩家在坏档导致的无限刷新循环中能自救且可保留手动槽。

### 契约 4 · 后台循环容错与弹窗暂停锁生命周期（防「时钟猝停 / 弹窗照走时」）【✅ 全部已落地】

1. **rAF / 定时循环永不丢下一帧**：`GameClock.tsx`（及任何 `requestAnimationFrame` / `setInterval` 驱动器）循环体内业务调用（`advance`、`nextMonth`、`tickWorldEvents` 等）必须包在 `try/catch` 中，下一帧 `requestAnimationFrame(loop)` 必须在 `finally` 块中注册。捕获异常时自动置时钟暂停（或进入保护性暂停）并给出可见提示，绝不允许静默无限抛错，也绝不允许静默永久停走。
2. **弹窗锁与弹窗生命周期一致，不被 reset 偷清**：`clockStore` 的 `pauseForModal` / `resumeForModal` 继续按 `id` 协调（`useModalPause` 以 `useId()` 保证每实例唯一 id）；但 `reset()` 与 `restoreSnapshot()` **不得直接清空仍被挂载弹窗持有的锁字典**：
   - 若仍存活弹窗锁存在，`reset()` 之后 `paused` 必须保持 `true`；
   - `restoreSnapshot()` 保持读档后 `paused: true`（等待玩家手动继续），且保留仍挂载弹窗的锁——这样玩家点击「继续」（`setPaused(false)` / `togglePause`）时，`hasModalLock()` 仍强制 `paused = true`，直到最后一个弹窗真正卸载释放锁（`useModalPause` 卸载清理调用 `resumeForModal`）。
   - 这样既防「上一局死弹窗残留锁卡死新局」（新开局/读档若关闭旧 UI 弹窗，旧弹窗 `useEffect` 卸载自然释放对应锁；跨档 `uiStore` 已同步清空），又防「弹窗还开着，锁却没了」。
3. **ESC 只关栈顶浮层与原生退出（阶段 5 已落地）**：共享浮层栈 `src/utils/overlayStack.ts`（`pushOverlay`/`popOverlay`/`isTopOverlay`/`hasOpenOverlay`）由 `Modal.tsx` 挂载/卸载时入栈/出栈，window ESC 仅在 `isTopOverlay(id)` 时关闭当前弹窗；`Game.tsx` 的 `GameLayout` 在 `hasOpenOverlay()` 为真时让位不关底层 `activePanel`；内联子状态（`SectMapPanel` 规划态、`ReformOverviewPanel` 改名输入框）消费 ESC 时同步 `stopPropagation()`。主菜单「离开此界」经 `src/utils/appExit.ts` 在原生平台调用 `@capacitor/app` 的 `App.exitApp()`（Android 原生插件已注册进 `android/app/capacitor.build.gradle`），非原生端走 `window.close()`，原生桥异常自动降级且不向外抛异常。

### 契约 5 · 准入同源、失败回音与价格收归（防「候选骗点 / 静默失败 / 0 价白嫖」）【✅ 阶段 4 已落地】

1. **资格只有一份**：派遣试炼、外出探索（领队与随行助手分别判定）等资格判断抽为 `src/domain/` 纯函数（如 `canDispatchTrial(disciple, trial)`、`canExplore(disciple, opts)`），包含完整且一致的规则（`age >= ADULT_AGE`、`!onTrialId`、`!isBreakingThrough`、`!isLearningSecret`、探索额外区域解锁/在途区域检查）。store action 与 UI 候选人 filter **共同调用这些函数**，UI 不再手写第二份过滤条件。
2. **失败必有回音**：
   - 玩家点击触发的动作若返回 `{ ok: false, reason }`，`reason` 必须非空且说明人话；
   - UI 回调中遇到 `!r.ok` **禁止空分支（含只写 `/* should not happen */` 的空块）并照常关闭选择弹窗**——必须将 `r.reason` 展示给玩家（toast / 内联错误提示 / 通知），只在 `r.ok` 时关闭派遣弹窗；
   - 业务拒绝条件在 store 中不得以「静默裸 `return`」处理玩家可见的操作（如遭遇符箓无加成时应由 UI 提前禁用按钮并展示原因；若 store 也保留防御分支，返回结构或状态必须可观测，不得假死）。
3. **兑换贡献价格收归 store（2026-12-31 用户拍板定案：固定标准单价）**：
   - 弟子从宗门仓库兑换原材料（`exchangeMaterialByDisciple`）与成品（`exchangeItemByDisciple`），消耗的贡献值**由 store 内部按固定标准单价计算**（复用/收敛现有 `referencePrice` 参考价公式为 `src/domain/` 共享纯函数，不再依赖 UI 输入框）。
   - UI（`WarehousePanel`）展示「标准单价 × 数量 = 总贡献」，玩家只能选择数量，**移除可任意填写总价/贡献单价的手动输入框**（或改为只读合计展示）。
   - store 对所有数量、价格、数量计算结果先校验 `Number.isFinite` 与整数性（数量 ≥1 整数，标准单价为正整数或 ≥0 整数按配方规定），杜绝 `x < NaN` 为 `false` 穿透校验导致 `contributionPoints` 变 `NaN` 或负数成本倒赚贡献。
   - **落地口径**：共享单价模块 `src/domain/contributionPricing.ts`——丹/器/符取配置表 `contributionCost`，灵兽取 `max(50, spiritStoneCost × 3)`（弟子自动兑换 AI 亦改为调用同一函数），材料取原 `referencePrice` 公式；第 4 参保留为可选 `legacyCostParam` 仅兼容旧调用，绝不参与定价，显式传入 `NaN`/`Infinity`/负数/非整数直接拒付。资格共享函数位于 `src/domain/dispatchEligibility.ts`；符箓加成与可用性共享函数位于 `src/domain/craftingEffects.ts`。
4. **符箓按钮与可用性一致**：`ExplorationModal` 的「消耗 1 张xx」按钮绑定 `disabled`：当该符箓对所选选项无法提供任何正向战术收益（如成功率加成 >0 但被 0.95 封顶导致 `boosted <= choice.successChance` 且无其他收益）时禁用并明示「成功率已达上限」；注意**回春符等 `successChance` 加成为 0 但提供免伤/草药收益的辅助符仍须可用**，禁用条件不能一刀切误伤辅助符。文案改为明确说明「点下方带符按钮才消耗符箓，点普通选项不用符」。

### 契约 6 · 跨 Store 同步状态驱动（防「不开面板就不同步」）【第 1 条阶段 3 已落地；第 2 条离场同步已接入，`!hydrated` 窗口注记保留】

1. **同步跟着 store 状态走，不跟着 UI 面板走**：`newGame` / `resetGame` / `loadFromSlot` 等状态切换动作必须在 store action 内直接完成 `reformStore` 的初始化与投影（`newGame` 后 `reformStore.hydrated === true`，`organization.characters` 覆盖全部开局弟子，`leadership.currentMasterCharacterId` 指向开局掌门，政治/治理画像就绪），使玩家**不打开 `ReformOverviewPanel`** 直接月结时，`advancePoliticalMonth` 也能拿到非空的 `organization` 与正确的 `leaderAffinity`。`ReformOverviewPanel` 的 `useEffect` 仅做幂等兜底同步，不再是首次水合的必要条件。
2. **离场同步同一入口**：`reformStore` 的弟子投影同步、`positions` 任期结束、掌门交接均随主 store 离场管线/离场动作即时执行；`syncFromDisciples` 不得在 `!hydrated` 时无声跳过后留下脏账（未水合状态只允许出现在持久化缓存尚未 hydrate 的极短窗口，由 `persist` onRehydrateStorage 或显式初始化收口）。

### 契约 7 · 判定同源、收支闸门与边界不变量（防 R1 / R2 / R5）【✅ 阶段 7–8 已落地】

1. **判定只有一份，UI 不自带规则**：事件选项可负担性（普通丹 + 上品开光丹双通道）、功法/战技学习替换资格、派遣/探索/兑换资格、符箓可用性、驱逐掌门保护，一律收口在 `src/domain/` 纯函数；UI 候选过滤与按钮 `disabled` **必须调用同一函数**并把返回的 `reason` 展示给玩家。严禁 UI 直接读 `pillInventory.some` / `learnedTechnique` / `spiritStones >=` 自造第二套判定。
2. **所有资源增减过闸门**：月中建筑变故、分支抉择、天灾连锁、任务奖励、商店买卖、超时结算等一切 `spiritStones` / `reputation` 变更，统一经带下限钳制（`Math.max(0, ...)`）的数值闸门；**任何路径都不允许把宗门灵石或声望扣成负数**。月结之外的手动收支同时按契约 8 留痕。
3. **`auto` 不是免检通行证**：事件超时回退默认项时，`resolveEvent` 仍须执行 `canAffordChoice`；当默认项与所有其他选项都负担不起时，不得「照常结算白拿收益」，应安全作废该超时事件并给玩家可见提示。事件配置不得出现「全部选项均需付费」却无兜底的设计，确有全付费事件时必须有超时跳过分支。
4. **不变量进机器守卫**：`runtimeIntegrityGuards.test.ts` 固定覆盖「低余额（灵石 5）连跑月中事件/分支抉择/超时结算不出现负余额、不出现零支出获收益」「不可负担选项 UI 禁用与 store 拒绝同源」等边界用例；探针式边界扫描纳入回归而非一次性手工检查。
5. **落地模块（阶段 7–8）**：`domain/resourceGuards.ts`（`boundedResourceChange` / `getResourceAffordability`）、`domain/learnBookEligibility.ts`（`getLearnBookAvailability`，store 与 `LibraryPanel` 共用含自动替换）、`domain/eventEngine.ts::canAffordChoice`（`EventModal` 同源认上品开光丹）、`expireEvents` 全付费安全作废分支与 `resolveEvent` 取消 `if (!auto)` 免检；`domain/rootCauseGuards.test.ts` 固定覆盖低余额、上品丹与 W06 超时白拿边界。

### 契约 8 · 全局能力单一注册中心与差额记账（防 R3 / R4）【✅ 阶段 7–8 已落地】

1. **浮层与全局能力只有唯一入口**：任何弹窗（含 `SystemMenu` 的存档/兑换/设置自绘弹窗）必须复用共享浮层原语 `overlayStack`（`Modal.tsx` 或等价 hook）入栈/出栈，ESC 仅栈顶响应；「读取存档」必须调用 store 的 `loadFromSlot(slotIndex)`，不得出现只关闭弹窗的空按钮；原生退出统一走 `appExit.ts`。
2. **手动收支留痕不能靠逐 action 手抄**：月结之外每一笔手动灵石收支，必须在同一 action 内向 `pendingLedgerNotes` 写入可读说明，使当月月报的「期初 + 收入 − 支出 = 期末」可被玩家逐项核对；实现方式收敛到统一记账原语按前后差额自动生成备注，机器守卫扫描月结外 `spiritStones` 变更点，禁止「改余额但不留备注」的新增写法。
3. **落地模块（阶段 7–8）**：`hooks/useOverlayModal.ts` 统一入/出栈与 ESC 栈顶派发（`Modal.tsx` 与 `SystemMenu.tsx` 的三个自绘弹窗共用），系统菜单「读取」调用 `loadFromSlot`；`gameStore` 在 persist 工厂内包装 `set`，配合 `autoLedgerEpoch` 对同月内未具名的手动余额变化自动补「月内其他收支」备注，兑换码/任务奖励/坊市买卖/装备保养另写具名说明。
4. **整局切换纪元闸门（阶段 9 补强）**：`bumpAutoLedgerEpoch`（`newGame` / `loadFromSlot` / `resetGame`）发生在 `set` 之前，包装器若只在 set 入口比对「set 内纪元」就永远看不见递增——唯一防线只剩「月份相等」，同月新开局/读档的余额差会被误记成「月内其他收支」假备注。修正为包装器维护 `autoLedgerLastSeenEpoch`（上次经过包装器所见的纪元）：**纪元 ≠ 上次所见 ⇒ 本笔 set 属于整局切换，跳过自动记账**。正向回归见 `rootCauseGuards.test.ts`「整局切换纪元闸门」组（同月 newGame / resetGame / loadFromSlot 三路 + 探索盘缠具名备注）。

### 契约 9 · 文案同源：玩家可见枚举必须经唯一翻译表（防英文枚举泄漏与名表私抄）【✅ 已落地】

1. **枚举值禁止裸渲染**：凡有类型定义的枚举（`DiscipleStatus` / `SectIdentity` / `Realm` / `BuildingType` 等）出现在玩家可见文案、标签、提示中，必须经对应 `XxxNames` 映射表转中文；禁止 `{entity.status}`、`{character.identity}` 这类直吐内部键的写法（曾实锤「身份准入：outer」与重构名册直吐 `elder/guest`）。一次性内联标签（如 UI 状态徽章三元）允许，但必须输出中文且语义与枚举档位对齐。
2. **名表与类型同居，组件不得私抄副本**：翻译表的法定住所是与枚举类型同文件的 `src/types/*`，必须写成强类型 `Record<EnumType, string>`（新枚举漏档编译期即报错）。需要紧凑短名（如准入徽章「外门」而非「外门弟子」）时在权威位置加 `XxxShortNames` 变体；严禁组件内定义 `DiscipleStatusDisplayNames` 之类的第二份副本——两份表迟早漂移（R4 手抄变体）。
3. **兜底策略**：带 `?? 原值` 或 `|| '无'` 的查表兜底仅作为未知档位的安全网，不得作为「没建表」的借口；兜底文案必须仍是中文（如 `'未明身份'`、`'无'`）。
4. **机器守卫**：`rootCauseGuards.test.ts`「文案同源」守卫——扫描 `src/components/*.tsx` 禁止私抄名表副本、断言 `DiscipleStatusShortNames` 唯一定义于 `types/disciple.ts`、断言重构名册身份经 `SectIdentityNames` 翻译。

### 契约 10 · 画位属美术：画面落位只是展示层常量，不进玩法与存档（防空间布局借尸还魂）【✅ 阶段 12 已落地】

1. **画位唯一住所**：建筑在地图画面上的屏幕位置（百分比锚点 `left/top`、画幅宽度 `width`、所属片区）只允许定义在 `src/components/sectBuildingSlots.ts`（`SECT_BUILDING_SLOTS`）与 `src/components/sectBaseMapLayout.ts`（片区印锚点）这类纯静态展示配置中。立绘资产路径表同此约束。
2. **玩法层与存档零坐标**：`src/store/**` 与 `src/domain/**`（测试文件除外）禁止 import 或引用画位表/立绘资产常量；建筑实体类型（`Building`）与 Zustand 存档不得新增 `x`/`y`/`slotId`/`gridX` 等位置字段。玩法判定（建造资格、产出、容量、委托进度）只读 `buildings` 列表事实，不得因画位改变数值。
3. **准入与虚位同源**：地图上的「虚位」（已解锁未建台基）显隐与可建状态必须由唯一资格函数 `domain/buildEligibility.ts` 的 `getBuildEligibility`（返回 `unlocked` / `ok` / `reason`）裁决，UI 不得私抄 `unlockRequirement` 判定（契约 2 / R1 延伸）。
4. **机器守卫**：`src/domain/sectLivingMap.test.ts`「画位表（sectBuildingSlots）」组——24 座画位全覆盖且片区与 `sectDistricts` 一致；扫描 `src/store`、`src/domain` 非测试源码禁止出现 `sectBuildingSlots` / `SECT_BUILDING_SLOTS` / `BUILDING_SPRITE_SRC` / `EMPTY_PLOT_SRC` / `resolveBuildingSpriteSrc` / `buildingSpriteTier` / `BUILDING_TIER_READY` / `sectBaseMapLayout` / `DISTRICT_ANCHORS`；T1 与 `BUILDING_TIER_READY` 的 T2/T3 WebP 逐座存在、单张 `<120KB`、总和 `<2.4MB`，且同族三档像素宽高原等大（解析 WebP 头校验）；`buildingSpriteTier` 分档边界、`resolveBuildingSpriteSrc` 23 座就绪换档 / 通天塔恒 T1 与 D8 双沙盘归一源码守卫；`getBuildEligibility.unlocked` 与解锁条件一致。

---

## 二、分阶段落地路线（任务 #23–#31，阶段 9 增补 #33）

| 阶段 | 任务 ID | 业务改造范围（覆盖 bug 编号） | 本阶段摘标转正式 `it` 的测试组 | 基线风险与处置 |
|---|---|---|---|---|
| **阶段 0 · 立旗** | #23 | 不改业务逻辑；落本标准文档、扩写第一册/第二册/项目书红线；建 24 条 `knownBug` 台账测试 | （全部以 `it.fails` 挂账；严格模式验证 24/24 因目标断言失败） | 零玩法影响；测试基线 +1 文件 +24 项（`it.fails` 计为通过项，文档如实标注） |
| **阶段 1 · 保命** | #24 | Bug #1、#2、#3（主菜单/槽位/自动档继续；persist 与 `saveSlots` 配额容错；`GameClock` try/finally；`mergeSavedGame` 全字段类型兜底；`ErrorBoundary` 逃生口） | 「Bug #1」「Bug #2」「Bug #3」三组共 7 条 | 低，不动月结数值 |
| **阶段 2 · 钱账一致** | #25 | Bug #4（订单去双入账、月报快照、意外收支入明细、破产/连续赤字月数同口径） | 「Bug #4」1 条（已摘标）+ 新增 `monthlyLedgerConservation.test.ts` 4 条正向守恒测试 | 去双份白嫖使灵石下降，长局灵石基线重标并记档（用户已定案同意） |
| **阶段 3 · 离场与跨账** ✅ | #26 | Bug #5、#6、#7、#8、#13（唯一离场管线 `domain/departure.ts`、掌门保护、官职任期结束、关系/试炼/遭遇清理、`newGame`/`loadFromSlot` 内聚水合与 `uiStore` 重置、弹窗锁保留）——**已落地** | 「Bug #5」「#6」「#7」「#8」「#13」五组共 8 条（已全部摘标）+ 新增 `departure.test.ts` 8 条正向测试 | 1200 月实测基线零漂移（180,685 / 180,839 / 180,787）；`populationWiring` 单组旧档断言修正为扣除已水合具名人口（总人口仍守恒 100） |
| **阶段 4 · 准入与价格** ✅ | #27 | Bug #9、#10、#11、#12（共享资格函数 `dispatchEligibility.ts` 接入 store+UI、失败 reason 内联展示且不关窗、贡献固定单价 `contributionPricing.ts` 收归与 NaN/非整数/负数拦截、符箓 `getTalismanUseAvailability` 同源禁用与文案）——**已落地** | 「Bug #9」「#10」「#11」「#12」四组共 6 条（已全部摘标）+ 新增 `accessAndPricing.test.ts` 8 条正向测试；剩余挂账仅阶段 5 的 2 条 | 1200 月实测基线零漂移（对照 180,685 / 180,839 / 180,787，掌柜 2,440 / 2,310 / 2,370） |
| **阶段 5 · 交互与收口** ✅ | #28 | Bug #14、#15（`overlayStack.ts` 浮层栈只关栈顶、`GameLayout` 让位；原生 `@capacitor/app` `exitApp` + Android 插件注册与 `appExit.ts` 降级）；升级 `fuzzSchema` 为全量容器自动派生 + 非有限数递归扫描健康检查，并补齐 `mergeSavedGame` 全类型与嵌套 NaN 兜底；全套文档与 `PROJECT.md` 基线销账 | 「Bug #14」「#15」2 条已摘标；`knownBug` 辅助函数与 `STRICT` 常量已删除，**24 条全部为普通 `it`、零 `it.fails` 挂账**；另新增 `interactionContracts.test.ts` 5 条 + `fuzzSchema` 专项 2 条正向测试 | 1200 月实测基线零漂移（180,685 / 180,839 / 180,787；2,440 / 2,310 / 2,370） |
| **阶段 6 · 成因入典** ✅ | #29 | 不改业务逻辑；把第二轮 6 条新 bug 与首轮 15 条的共性抽象为 **R1–R5 成因分类学**，落为本册 §零·2、契约 7/8、grep 模板与 §5.3 反例矩阵 | 新增成因与契约文字红线；业务修复由阶段 7–8 承担 | 零玩法影响、零数值漂移；CI #48 success |
| **阶段 7 · 手感止血** ✅ | #30 | 新 Bug #2（月中变故/分支抉择下限钳制 + UI 余额禁用同源）、新 Bug #1（`SystemMenu` 真读档 + 自绘弹窗入浮层栈）、新 Bug #3（藏经阁放行自动替换） | 新增 `domain/rootCauseGuards.test.ts` 7 条 + 交互契约读档守卫；141 文件 / 1179 项全过 | 仅修非法负数与失效入口，不改正常月结公式；1200 月基线零漂移；CI #49 success |
| **阶段 8 · 口径与账本收口** ✅ | #31 | 新 Bug #4（事件弹窗认上品丹）、新 Bug #5（超时结算不跳 `canAffordChoice`、全付费事件安全作废）、新 Bug #6（手动收支差额自动入 `pendingLedgerNotes` + 具名备注 + 源码守卫）；销账与 `PROJECT.md` 基线更新 | `rootCauseGuards.test.ts` 扩至 12 条；6 条全部清零；**141 文件 / 1183 项全过** | 1200 月基线零漂移（180,685 / 180,839 / 180,787；2,440 / 2,310 / 2,370），无需重标；CI #50 success |
| **阶段 9 · 纪元闸门补强** ✅ | #33 | 第三轮只读复查实锤 1 条：契约 8.2 的 `autoLedgerEpoch` 闸门失效（bump 在 set 前、包装器不可见），同月 newGame/读档余额差被误记成「月内其他收支」假备注；修正为 `autoLedgerLastSeenEpoch`「上次所见纪元」识别整局切换并跳过自动记账。观察项一并收口：`claimTaskReward` 声望/灵石改走 `boundedResourceChange`，探索盘缠写具名备注 | `rootCauseGuards.test.ts` 扩至 16 条（新增「整局切换纪元闸门」组 4 条：同月 newGame / resetGame / loadFromSlot / 盘缠具名备注） | 零数值改动（只拦假账备注与契约字面合规），1200 月基线零漂移 |
| **阶段 10 · 实机走查弹窗关闭回归修复** ✅ | #36 | 玩家视角实机走查（虚拟桌面浏览器实操）实锤：阶段 7 提交 `84c65b8` 在 `SystemMenu.tsx` 把三个 close 写成 `useCallback(() => closeXxx(), [])` 自递归——存读档/兑换码/设置三弹窗的「关闭」按钮、遮罩、ESC 全部 RangeError 栈溢出，弹窗永远关不掉、保存 toast 被吞。修正为直写 `setShowXxx(false)`；`tsc`/`eslint`/1187 项测试均拦不住此病，验证「静态全绿 ≠ 运行时正确」 | `rootCauseGuards.test.ts` 扩至 17 条（新增源码守卫：禁止 close 自引用模式、三个 close 必须直写 setState、三条关闭路径不得另起内联关窗） | 零数值改动；1200 月基线零漂移；修复后实机复测弹窗关闭 / ESC / 兑换码 / 设置 / 藏经阁 |

每阶段独立执行全套验证（`npx tsc --noEmit` → `npx eslint .` → `npx vitest run --no-file-parallelism` → `npm run build`），通过后单独提交推送并确认 GitHub Android 构建工作流成功。

---

## 三、先红后绿台账机制（`it.fails` + `KNOWN_BUGS_STRICT`）——【✅ 已于阶段 5 清零退役，机制文字留档】

1. 台账位置：`src/store/runtimeIntegrityGuards.test.ts`。
2. 默认运行（CI/全量回归模式）：`knownBug(name, fn)` 展开为 `it.fails(name, fn)`。
   - 当前代码未修 → 测试内部断言失败 → Vitest 判为「预期失败（通过）」，套件全绿。
   - 业务 bug 被修好 → 测试内部断言通过 → Vitest 判为失败并抛出 `Expect test to fail` → **开发者必须当场把该用例的 `knownBug(...)` 改为普通 `it(...)`**。
3. 严格验伤模式：设置环境变量 `KNOWN_BUGS_STRICT=1` 运行本文件，`knownBug` 展开为普通 `it`，直接暴露每一条未修复用例的真实失败信息，用于新立台账验收与阶段内验伤：
   - Windows Git Bash：`KNOWN_BUGS_STRICT=1 npx vitest run src/store/runtimeIntegrityGuards.test.ts --no-file-parallelism`
4. 台账清零定义（已达成）：任务 #28 完成时，`knownBug` 辅助函数与 `STRICT` 常量已从测试文件中删除，24 条用例全部成为普通 `it` 永久正向回归；后续若开启新专项需要挂账，可参照本条机制重新引入。

---

## 四、快速 grep 模板（改前先跑）

> 纪律：**`head -N` 只用于抽样浏览前 N 条，绝不许拿「被 `head` 截断后没看到」当作「全仓不存在该函数/导出」的证据**；下「不存在」结论必须看完整输出或用 `grep -c` 计数确认。

```bash
# 1. 绕过离场管线的删人写法（阶段 3 落地后业务代码应为 0，白名单仅 domain/departure.ts）
grep -rn "disciples\.filter\|disciples\.filter" src/store/gameStore.ts
grep -rn "id !== discipleId\|id !== targetId\|id !== characterId\|id !== fallenId" src/store/gameStore.ts

# 2. 月结直接增减余额变量（检查每笔是否同时入明细或属于统一汇总，防双通道入账）
grep -nE "spiritStones \+=|spiritStones -=|finalSpiritStones \+=|finalSpiritStones -=" src/store/gameStore.ts

# 3. 静默失败分支（玩家动作拒绝后 UI 空块）
grep -rnE "if\s*\(\s*!\s*r\.ok\s*\)\s*\{" src/components src/pages
grep -rn "should not happen" src/components src/pages

# 4. 贡献兑换手动输入入口（阶段 4 后应为 0）
grep -nE "matContrib|inputContribution|花费贡献（手动|需花贡献（手动" src/components/WarehousePanel.tsx

# 5. 时钟与弹窗锁清理点
grep -n "modalPauseLocks\|delete modalPauseLocks" src/store/clockStore.ts
grep -n "requestAnimationFrame" src/components/GameClock.tsx

# 6. 全局 ESC 监听（window 监听只应出现在 Modal.tsx 与 Game.tsx，且均已接浮层栈；React 局部 onKeyDown 消费 ESC 时必须 stopPropagation()）
grep -rn "'Escape'" src/components src/pages --include=*.tsx

# 7. R1 规则复抄：UI 不得手写资格/负担/丹药库存判定（应调用 src/domain/ 同源纯函数）
grep -rnE "pillInventory\.some|learnedTechnique|learnedBattles\.length|spiritStones >=|spiritStones <" src/components

# 8. R2 快路径：月中/超时/分支不得跳过下限或负担校验
grep -nE "spiritStones \+=|reputation \+=|if \(!auto\)" src/store/gameStore.ts

# 9. R3 状态缺位：系统菜单读档必须调用 loadFromSlot；自绘弹窗必须接入浮层栈
#    阶段 7 后 setShowSavePicker(false) 已由 closeSavePicker() 取代（关闭前先读档），第一行应为 0
grep -rn "setShowSavePicker(false)" src/components/SystemMenu.tsx
grep -rn "loadFromSlot(" src/components/SystemMenu.tsx
grep -rn "useOverlayModal(" src/components/SystemMenu.tsx

# 10. R4 清单手抄：月结外所有手动灵石收支必须同步写入 pendingLedgerNotes
grep -n "spiritStones:" src/store/gameStore.ts

# 11. 契约 9 文案同源：玩家可见枚举裸渲染与名表私抄（应全为 0）
#    排除 ListPanel 等合法传参（status={d.status} 是头像组件 props，非文案）
grep -rnE "\{(disciple|d|character|c)\.(identity|status|realm)\}" src/components --include="*.tsx" | grep -v "SimpleAvatar\|MiniAvatar\|DiscipleAvatar"
grep -rn "const DiscipleStatusDisplayNames" src/components --include="*.tsx"

# 12. 契约 10 画位属美术：玩法层不得引用画位/立绘常量（应为 0 行；测试文件除外）
grep -rnE "sectBuildingSlots|SECT_BUILDING_SLOTS|BUILDING_SPRITE_SRC|EMPTY_PLOT_SRC|resolveBuildingSpriteSrc|buildingSpriteTier|BUILDING_TIER_READY|sectWalkers|WALKER_ROUTES|walkersForPopulation|walkerCountForPopulation|sectTimeOfDay|SECT_TIMES_OF_DAY|TOD_AUTO_INTERVAL_MS|sectBaseMapLayout|DISTRICT_ANCHORS" src/store src/domain --include="*.ts" | grep -v "\.test\.ts"
```

---

## 五、首批反例库（只增不删）

### 5.1 正例实锤（15 个已确认 Bug → 台账映射）

| Bug # | 现象与复现 | 根因位置（阶段 0 基线行号，仅作追溯参考） | 为什么旧测试没拦住 | 负责阶段 |
|---|---|---|---|---|
| #1 | 返回主菜单 → 自动档写入 `showMainMenu:true` → 手动槽为空时主菜单「继续游戏」禁用 → 重开覆盖进度；「开辟新宗」选的 `newSlotIndex` 被 `confirmNewGame` 丢弃 | `gameStore.ts` `returnToMenu`；`MainMenu.tsx:218` `onStartNew(name)`、`:327` `disabled={savedCount===0}`；`Game.tsx` `onStartNew` | 存档测试只验快照数值不验主菜单交互链；槽位选中只测 UI state 没测落盘 | 阶段 1 |
| #2 | localStorage 配额满 → persist 先改内存后抛 `QuotaExceededError`、自定义 storage catch 内二次裸写重抛 → `newGame`/`nextMonth` 半更新异常；`GameClock` rAF 在末尾注册，异常后永久停走 | `gameStore.ts:9526–9542` storage；`GameClock.tsx` `loop`；`saveSlots.ts:62`（getItem 在 try 外）、`:91`（setItem 无 catch） | node 测试环境 persist 退化为 noopStorage 永远不抛错，无配额满注入测试；rAF 无异常单测 | 阶段 1 |
| #3 | 坏档 `spiritStoneHistory: null` 被 merge 原样透传 → `TopBar` 读 `.length` 白屏 → `ErrorBoundary` 只有刷新 → 刷新重新 hydrate 同一坏档无限循环 | `gameStore.ts:1553` `mergeSavedGame`（手抄 `safeArray` 漏项）；`ErrorBoundary.tsx`（只有 reload）；`TopBar.tsx:44` | `fuzzSchema.healthIssues` 只手写查十几个数值字段，未按 `GameState` 全量容器字段自动派生检查；merge 不崩就算过 | 阶段 1 |
| #4 | 1000 灵石订单完成余额实涨 +2000；同月月报净收益 +1008、顶栏月净 +2008；天灾扣钱不进明细；破产判定与落库连续赤字月数口径不一 | `gameStore.ts:2292` 与 `:2295` 双重入账、`:3413` 汇总、`:4341/:4385` 直接改余额、`:4305` vs `:4866` 两套 `monthsNeg`；`gameLogic.ts:1518` 存数组引用 | `numericAudit`/`fuzzPlay` 查非负与无 NaN，未断言 `期末-期初 === 收入-支出` | 阶段 2 |
| #5 | 掌门可被 `kickDisciple` 直接逐出，`reformStore` 掌门指针月结后仍指向已删弟子（status 仍 active）；新开局不开政务面板则 `reformStore.hydrated` 一直 `false`、角色表为空 | `gameStore.ts:5851` `kickDisciple`；`reformStore.ts:431` `resetForNewGame` 置 `hydrated:false`、`:181` `!hydrated` 跳过；`ReformOverviewPanel.tsx:39` | 掌门保护未写入测试；store 集成测试总手动调 `hydrateFromGame` 或在面板挂载下跑，掩盖了不水合分支 | 阶段 3 |
| #6 | 任命管事后降层或驱逐，`reformStore.organization.positions` 仍有 `endedAt` 为空的任期 | `reformStore.ts:612–640` `demoteCharacterToRoster` 只改 character status；`gameStore.ts:5851` 不碰 positions | 职位测试只测任命成功与主动结束 `endCharacterPosition`，未测离场联动 | 阶段 3 |
| #7 | 驱逐弟子后其他人 `masterId`、`daoPartnerId`、`friendIds` 悬空；无核心/长老时 `autoAssignMasters` 提前 return 跳过清洗 | `gameStore.ts:5851`；`gameLogic.ts:171` `if (masters.length === 0) return disciples;` | 离场测试只查建筑 manager 与行囊，未查三类社交外键；师徒清洗测试只造了有大师的数组 | 阶段 3 |
| #8 | 探索领队被逐后试炼仍 `in_progress` 数月锁死区域「该区域已有探索队」；期间照刷遭遇，`resolveExplorationEncounter` 不查弟子存在，照常发灵石/材料而失败零伤害 | `gameStore.ts:1849` `resolveExplorationEncounter`、`:3848` 遭遇生成未查弟子、`:1787` 区域在途锁；`kickDisciple` 未调取消逻辑 | `cancelTrial` 有测试但驱逐未走 `cancelTrial` 语义；遭遇结算测试只用活着的弟子 | 阶段 3 |
| #9 | 正在学秘籍（`isLearningSecret`）的弟子可被派去探索（领队和助手都行），普通试炼却拒绝 | `gameStore.ts:1775–1791` `initiateExploration` 与 `WorldPanel.tsx:225` 漏 `isLearningSecret` | 普通试炼测了闭关禁派，探索测试只测未成年/在途/突破 | 阶段 4 |
| #10 | 仓库兑换「花费贡献」自由输入填 0 → 0 贡献白拿材料/成品；store 传负数倒赚贡献、传 `NaN` 使贡献变 `NaN` | `WarehousePanel.tsx:208`（`matContrib`）、`:959`（`inputContribution`）；`gameStore.ts:9185` `exchangeMaterialByDisciple`、`:8818` `exchangeItemByDisciple` | 兑换测试只传正常正价格，未传 0/负数/NaN 攻击参数；UI 把价格当玩家自由参数 | 阶段 4 |
| #11 | 普通试炼候选列表含未成年弟子，点了之后 store 返回未成年拒派，UI `if (!r.ok) {}` 静默关弹窗 | `WorldPanel.tsx:47` `TrialCard` 无 `ADULT_AGE`、`:159–162` 吞 `!r.ok` | store 拒未成年有覆盖但 UI 候选过滤无对称测试；源码含注释 `should not happen` 未被视为红旗 | 阶段 4 |
| #12 | 基础成功率 ≥95% 时「消耗符箓」黄按钮仍亮可点，点击后 `boosted <= choice.successChance` 静默 return，界面毫无反应；文案误导 | `ExplorationModal.tsx:117,158–166` 无 `disabled`；`gameStore.ts:1885` | 逻辑层测了「不浪费符」，UI 层未测「不可用选项按钮必须禁用」 | 阶段 4 |
| #13 | 弹窗开着时触发 `reset` 或 `restoreSnapshot` 后玩家点继续 → 时钟锁已被清空，弹窗未关时间照跑；`newGame`/`loadFromSlot` 残留 `uiStore.showShop` 等弹窗跨档 | `clockStore.ts` `reset`、`restoreSnapshot` 清 `modalPauseLocks`；`gameStore.ts` `loadFromSlot` 未清 `uiStore` | 时钟快照测试只测 `paused` 数值恢复，没测「恢复后玩家点继续 + 未关弹窗」组合 | 阶段 3 |
| #14 | 弹窗叠在侧面板上或多层弹窗并存时按一次 ESC，所有 `window` 监听同时响应，把弹窗和底层 `activePanel` 一起关掉 | `Modal.tsx:38–45` window ESC 直调 `onClose`；`Game.tsx:374–382` window ESC 不查是否有浮层打开 | 无浮层栈层级测试；单个组件测试测不出多监听并发触发 | 阶段 5 |
| #15 | Android 主菜单点「离开此界」确认后无反应 | `MainMenu.tsx:358` `window.close()` | 退出逻辑无平台分支测试 | 阶段 5 |

### 5.2 排查中撤回的误报（作为「什么不算 Bug」的反面教材）

以下线索在深挖后证实不成立或不具玩家可达性，已从修复清单永久剔除，登记在此防止后人重复报功：

1. **试炼进度 `12` 个月浮点累加得 `99.99999999999999` 多拖 1 月**：算术模拟确实存在（`durationMonths = 12/36` 时多 1 月），但随机普通试炼时长区间只有 `[1,2]/[2,3]/[3,4]/[4,6]`，探索 `baseDurationMonths` 为 `1/2/3/6`，正常游玩不生成 12/36 月单 → **不可达，不报**。契约 2.5 仅作为防御性编码习惯建议，不立独立 bug 项。
2. **回春符等 `successChance = 0` 符箓会被 `boosted <= successChance` 误拒**：误读了代码块嵌套——`if (boosted <= ...)` 位于 `if ((tactic.successChance ?? 0) > 0)` **内部**，纯免伤符跳过该内层判断、正常生效 → **撤回**。
3. **`placeSectFacility` 建造白嫖不扣灵石**：只读到 5930 行就下结论，实际 `gameStore.ts:5951` 有 `spiritStones: s.spiritStones - buildCost` → **误报撤回**。
4. **`useRedeemCode` 在 store 中不存在**：因 grep 管道 `head -20` 截断在 `domain/tribute.ts` 前而漏看了 `gameStore.ts` 内的定义 → **误报撤回**，并立规矩「禁拿 `head` 截断结果证明不存在」。
5. **手搓试炼夹具写错字段名 `duration` 导致 `progress = NaN`**：真实字段为 `durationMonths`，`dispatchDiscipleToTrial` 创建的单据字段齐全 → **探针夹具伪象，非游戏 bug**。
6. **弟子掌门身份与开局 `status: 'servant'` 混淆**：开局 10 名弟子待遇档均为 `servant`（设计定案），治理层掌门由 `reformStore` leadership 桥维护，不可把「`status` 是 `servant`」误报成「宗门无掌门」；真正的 bug 是**掌门被逐后治理层指针不更新**（Bug #5）。

### 5.3 第二轮实锤（6 条新 Bug → 成因 → 契约映射）

> 发现方式：玩家动线 + 边界拷问，静态扫描 + `vite-node` 内存动态探针（余额 5、60 月月结、W06 超时、D04 上品丹、升降级套利、39 任务奖励）。**6 条已于阶段 7–8 全部清零**，正向回归见 `src/domain/rootCauseGuards.test.ts` 与 `src/utils/interactionContracts.test.ts`。

| 新 Bug | 现象与动态复现 | 位置 | 成因 | 红线契约 | 负责阶段 |
|---|---|---|---|---|---|
| #1 | 局内「读取存档」点击槽位「读取」只关弹窗不读档；`SystemMenu` 三个自绘弹窗绕开 `Modal.tsx` 不入浮层栈，ESC 穿透关底层 `activePanel` | `SystemMenu.tsx:127`；对照 `Game.tsx:475` | R3 状态驱动缺位（+R1 入口分叉） | 契约 8.1 | 阶段 7 |
| #2 | 灵石 5 连跑月中建筑变故第 33 tick 后 `spiritStones = -15`；点分支抉择「举办大典」后 `-75`；选项未按余额禁用 | `gameStore.ts:5190 / 5218 / 1862`、`ChoiceEventModal.tsx:195-203` | R2 快路径特权 + R5 乐观假设 | 契约 7.2 / 7.4 | 阶段 7 |
| #3 | 藏经阁对「已学功法」「已学 2 本战技」一律禁用，挡死 store 已支持的更高加成自动遗忘/替换 | `LibraryPanel.tsx:140-145` vs `gameStore.ts:7079-7107` | R1 规则复抄 | 契约 7.1 | 阶段 7 |
| #4 | D04「服用回灵丹」支付上品开光丹时 store 扣成功，UI 却只查普通库存误禁用并提示「缺少回灵丹」 | `EventModal.tsx:122-125` vs `eventEngine.ts:42-45 / 220-234` | R1 规则复抄 | 契约 7.1 | 阶段 8 |
| #5 | W06「商队来访」两选项全付费，`expireEvents` 回退默认项后 `resolveEvent(..., auto=true)` 跳过 `canAffordChoice`，灵石 50 → 0 仍白得 `refined_steel ×2` | `gameStore.ts:5347-5352 / 5493-5508`、`events.ts` W06 | R2 快路径特权 + R5 乐观假设 | 契约 7.3 / 7.4 | 阶段 8 |
| #6 | 兑换码 +1000、任务奖励、商店买卖、建造/降级退款、装备保养等手动灵石收支漏写 `pendingLedgerNotes`，月报解释性缺口 | `gameStore.ts:4757, 6490-8016` | R4 清单手抄 | 契约 8.2 | 阶段 8 |

**已排除的纸老虎（防止重复报功）**：Capacitor Android `BridgeWebChromeClient.java` 已实现 `onJsAlert`/`onJsConfirm`/`onJsPrompt`，17 处 `alert/confirm` 非原生失效；60 个月月结余额变化与月报净额 100% 一致；升级→降级零套利；39 个任务奖励与文案一致；57 条事件无重复 id、无悬空引用、默认选项全部命中、赌博概率范围合理。

### 5.4 第三轮实锤（阶段 9 清零：新代码 + 组合技视角）

> 发现方式：换「刚修完的阶段 7–8 新代码 + 系统组合技」视角只读复查，静态审读 + `vite-node` 内存动态探针（同月 newGame / resetGame / loadFromSlot、离场×试炼/探索、多付费事件连环超时、手动收支备注逐笔审计）。

| 条目 | 现象与复现 | 位置 | 成因 | 处置 |
|---|---|---|---|---|
| 实锤 1（机制性） | 契约 8.2 差额记账的 `autoLedgerEpoch` 闸门失效：`bumpAutoLedgerEpoch()` 发生在 `set` 之前，包装器在 `set` 入口取 `beforeEpoch` 永远看不见递增；唯一防线只剩「月份相等」。实测同月 `newGame('6666')` 注入假备注「+8008」、普通新开局「+995」、同月读档（存档 992 → 兑换码 1992 → 读档）注入「-1000」进已读档案 | `gameStore.ts` set 包装器、`bumpAutoLedgerEpoch` 三处 | R4 清单手抄（机制绕过） | 阶段 9 修正为 `autoLedgerLastSeenEpoch`「上次所见纪元」识别整局切换并跳过自动记账；4 条正向回归见 `rootCauseGuards.test.ts`「整局切换纪元闸门」组 |
| 观察项 A | `claimTaskReward` 灵石/声望加法未走非负闸门（当前奖励全为正，无实害） | `gameStore.ts` `claimTaskReward` | R2 快路径特权（字面） | 阶段 9 改走 `boundedResourceChange` |
| 观察项 B | `initiateExploration` 盘缠扣除无具名备注，被自动兜底成「兑换/任务/坊市等手工往来」错文案 | `gameStore.ts` `initiateExploration` | R4 清单手抄 | 阶段 9 写具名备注「探索「XX」盘缠：耗 X 灵石」 |

**第三轮排除项**：离场×探索在途（试炼移除、助手 `onTrialId` 清除）、离场×普通试炼（回 `available`、进度清零、无幽灵引用）、多个全付费事件连环超时作废（灵石不动、双双作废）、赌局失败 `{spiritStones:-100}`（`applyEventEffects` 收尾 `Math.max(0, ...)` 钳制）、新三件套 `resourceGuards`/`learnBookEligibility`/`useOverlayModal`、手动收支备注逐笔审计（购入/售出/兑换码每笔恰好 1 条且金额一致）全部干净。

### 5.5 实机走查实锤（阶段 10 清零：玩家视角实操）

> 发现方式：玩家视角实机走查——dev server（独立端口避开宿主占用）+ 浏览器实操：开局 → 引导 → 面板走查 → 事件抉择 → 月结月报 → 存/读档 → DevTools 控制台取证。静态全套出口（`tsc` / `eslint` / 1187 项测试 / 源码守卫）对本条**全部放行**，铁证「静态全绿 ≠ 运行时正确」。

| 条目 | 现象与复现 | 位置 | 成因 | 处置 |
|---|---|---|---|---|
| 实锤（ship-stopper） | 存读档/兑换码/设置三个系统弹窗的「关闭」按钮、遮罩点击、ESC 全部失效，弹窗永远关不掉；保存成功 toast 被崩溃吞掉 | `SystemMenu.tsx:38-40`，阶段 7 提交 `84c65b8` 引入 | 新病：`useCallback(() => closeXxx(), [])` **自引用递归**——调用即 RangeError 栈溢出，事件处理器静默死亡（`tsc` 合法、`eslint` 不查、渲染级行为无人测） | 阶段 10 修正为直写 `setShowXxx(false)`；源码守卫三件套（禁 close 自引用 / 必须直写 setState / 三条关闭路径不得内联另起）见 `rootCauseGuards.test.ts` |

**实机走查排除项（均验证通过）**：新开局与 4 步引导、月结与月报（第 1 年 3 月净 +8，无「月内其他收支」假账——阶段 9 修复实机确认）、事件抉择弹窗（效果标签与结算一致、默认选项按钮可用、不可 ESC 属防挂机设计）、存档保存与槽位元数据刷新、读档 `loadFromSlot` 真正应用（崩溃发生在关窗步骤之后）、时间控制（日/月/倍速）、月结锁暂停、窄屏移动端布局。

**走查沉淀**：① 涉及弹窗/按钮/钩子的 UI 交互改动，除静态验证外必须补「点击后断言弹窗关闭」级别的行为测试或源码守卫；② 重要版本发布前做一次实机走查；③ 宿主 5173 端口常驻其他项目，dev server 用 `--port 5199 --strictPort`。

### 5.6 文案泄漏实锤（契约 9 立规：玩家指认 + 全库审计）

> 发现方式：玩家试玩时指认「身份准入：outer」中英混搭 → 触发全库翻译口径审计（枚举裸渲染 + 名表私抄双线 grep），另揪出一条同类实锤。

| 条目 | 现象 | 位置 | 成因 | 处置 |
|---|---|---|---|---|
| 实锤 1 | 空堂口候选提示显示「身份准入：outer」（看内门/洞府则泄漏 inner/elder） | `BuildingsPanel.tsx:1783` | 配置枚举 `minDiscipleStatus` 未经翻译表直渲染；同文件 855 行早已用名表，独此一处手漏 | 改走 `DiscipleStatusShortNames`（提交 `e8427f8`，CI #54） |
| 实锤 2 | 重构名册角色详情直吐 `character.identity` 英文枚举（elder/guest/master…） | `ReformOverviewPanel.tsx:256` | `SectIdentity` 枚举裸渲染，绕过 `SectIdentityNames` | 改经 `SectIdentityNames[character.identity] ?? 原值` |
| 结构病 | `DiscipleStatusDisplayNames` 短名表在 `AllocationPanel` / `BuildingsPanel` 各私抄一份 | 两文件头部 | R4 手抄变体：同一概念多处渲染，副本迟早漂移 | 收编为 `types/disciple.ts` 唯一强类型短名表 `DiscipleStatusShortNames`，立契约 9 + grep 模板 #11 + 源码守卫 |

**审计排除项（验证干净）**：store 层生成文案（月报/通知/日志模板串）无枚举嵌入；`FactionPanel.identityText`、`SectCombatPanel.statusText/realmText` 均为带中文兜底的正规帮手；头像组件 `status=`/`realm=` 传参属样式用途非文案；`DisciplesPanel` 灵根 `quality` 为 0–100 数字纯度非枚举；`RealmNames`/`BuildingTypeNames` 等 30+ 张权威名表本身强类型齐档。

### 5.7 立绘叠图与层叠校对实录（契约 10 立规 + 静态全绿之外的画面验收）

> 阶段 12–13 把 24 座立绘叠上 AI 底图后，**用无头浏览器对真实 CSS 渲染结果截图逐张目检**，抓到 4 类「测试与 tsc 永远抓不到、玩家一眼就看到」的画面病（实锤 1–3 等）；M1 建筑设定与美术校准时又补录 4 条深层病灶（实锤 4–7）。沉淀为规矩：**凡动地图图层/画位/片印锚点，必须出图目检初始与全量两档，不能只看单测绿；禁区多边形也必须先画红框叠底图目检后再求解。**

| 条目 | 截图里看到的现象 | 根因 | 处置与沉淀 |
|---|---|---|---|
| 结构风险 | 若把立绘位置写回建筑实例，阶段 11 删掉的 8×8 空间链就会借尸还魂 | 「好看」诱惑下最容易把美术坐标塞进玩法状态 | 立契约 10：画位只住 `components/sectBuildingSlots.ts`，store/domain 禁引用（源码守卫锁死）；存档零字段变更，1200 月基线六数字逐位复现 |
| 实锤 1 | 虚位（空台基）一屏浮着七八个黑底名牌，像贴满便利贴的工地 | 给 `.is-wait` 虚位名牌设了默认 `opacity: 0.82` | 虚位默认只画淡墨小台基 + 居中「+」号，名牌改悬停/选中才浮现 |
| 实锤 2 | 「灵植牧养」片区印正好压住灵兽原/药园立绘主体；宗门草创期虚位台基显得过淡 | 片区印沿用旧大印尺寸（印章 28px + 字号偏大），锚点按片区均值未避让立绘外接矩形 | 片区印整体缩小一档，锚点按立绘外接矩形重叠面积脚本扫描避让（灵植印移至右下 `85%,94%`）；虚位亮度提到 1.14 / 不透明 0.52 |
| 实锤 3 | 「紫气东来」紫光从画面左侧漫入，与成语「紫气东来（东=右）」相反 | 线性渐变起始角写成了 `115deg`（从左上） | 改 `250deg` 自右侧（东）漫入——方位文案与画面方向也要同源 |
| 实锤 4（D8） | 安卓/手机端玩家根本没看到活宗卷：紧凑横屏首页、竖屏首页、以及**任何视口打开面板时的背景**仍是旧 `MountainScene` 旧 JPG 全景，且只有 15 座坐标、其余 **9 座回退 `(50%,50%)` 叠罗汉**，炼器堂/符堂插画张冠李戴 | `Game.tsx` 三元分支只在 `isDesktop && activePanel === null` 走 `SectHomeMap`，其余分支全回退 `MountainScene`——「桌面全绿截图」完全掩盖了第二套沙盘 | 删除 `MountainScene.tsx`，非桌面首页与抽屉背景统一走 `SectHomeStage`（同一 `SectHearthCanvas`，外层 CSS 容器查询保持严格 16:9 cover，竖屏窗口对齐原山景区域）；`sectLivingMap.test.ts` 源码守卫禁 `MountainScene` 复活。注：`buildingImages.ts` 与 `public/buildings/*.jpg` 仍作建筑卡片缩略图保留，不属地图沙盘 |
| 实锤 5 | 山门贴偏在路边（旧 `(32.5,95.5)` 踩左下神道）、讲经堂掉出台坪、观星台压登山石阶 | ① 禁区多边形手画坐标北移约 2.5%（把广场前右栏杆**柱帽顶**当栏杆**地脚线**，把黄土内场错划成禁区，逼建筑往后排挤）；② 未做底座椭圆与禁区的重叠校验 | 铁律：先画「禁区红框叠底图」目检红框确实压在路/阶/栏杆地脚上，再跑「正向安全区 + 底座 16 周界点零压禁区 + 两两 alpha 遮挡 <22%」求解；山门归位中央广场中轴 `(49.8, 72.4)`，观星台按 1% 细网格实测转角石台落 `(37.83, 40.21)`；画位表加山门/观星台区间护栏 |
| 实锤 6 | 立绘叠图前后关系反了（前排矮虚位被后排已建无条件盖住，或反之）；Lv1 立绘莫名缩小 10% | `.is-ghost` / `.is-built` 容器写死 `z-index: 1/2` 各自形成层叠上下文，跨层按钮的 `zIndex = top` 失效；`grow = 0.9 + …` 与三档尺寸双重缩放 | 两个 `.sect-slot-layer` 改 `z-index: auto`（不建层叠上下文），由按钮自身 `zIndex`（仍在 `.sect-hearth-scene` 内、低于雾层/片印）按 `top` 南压北；删除 `--grow` 传参与 `0.9 + …` 公式，尺寸变化只交给三档立绘本体 |
| 实锤 7 | 立绘「升级只调光不换房」，或三档图叠一起忽大忽小/上下拉长压扁 | 升级只改气象光效；立绘清洗只裁底边没裁顶边（透明顶边算进高度），或 T1 用了缩小后的 PNG 导致同族比例尺错乱 | 三档立绘规范入典（`docs/SECT_BUILDING_DESIGN.md` §4）：图生图保持同一座房子扩建、三系 T3 色彩（不全宗土豪金）；清洗顶底双裁 + 底部 20% 基座带重心锚 + **同族共用 T1 比例尺**输出同像素画布（WebP 头测试强制 `t2 === t1 === t3`）；`resolveBuildingSpriteSrc` 对未备齐三档的建筑安全回退 T1，杜绝引用未生成文件裂图 |
