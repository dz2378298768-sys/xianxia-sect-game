# 寻 Bug 标准（权威）

> 立规原因：此前两轮玩家反馈的 bug（自动生产只有丹堂产、内外门居所人数重复）并非不可发现——测试全绿但全漏，是因为缺少"从权威事实出发反推代码"的固定动作。本文件是此后每次寻 Bug 的**唯一执行标准**，不靠灵感、不靠玩家反馈。

## 一、什么算 Bug（判定阈值）

必须满足以下任一条，且附**可复现证据**（失败测试 / 实机截图+store 快照 / 精确文件行号），否则只能记为"疑点"，不算发现：

| 类型 | 定义 | 例子 |
|---|---|---|
| A 文档冲突 | 行为与 `PROJECT.md` §3 红线、`README.md` 玩法说明、或 `src/data/*` 配置声明（`unlocked`、价格、奖励、材料）矛盾 | 配置写 `unlocked:true` 但开局未解锁 |
| B 不变式破坏 | 违反单一权威源 / 一人一岗一床 / 账本守恒 / 库存非负 / 无幽灵引用 / 不重复计数 | 居所入住用岗位字段统计 |
| C 玩家可见错误 | 显示数字或文案与真实状态不符；操作无效果却无提示；扣资源不给货 / 给货不扣资源；可重复领取 | 跳过后月报无任何记录 |
| D 死路径 | 条件永远不成立、赋值永不被读、动作永不获调用，导致功能名存实亡 | 治理指令接口未接 |

**不算 Bug（禁止报）**：有文档依据的设计取舍；纯审美偏好；`PROJECT.md` §6 明确"不做"的内容；未实现的新需求。

## 二、十五条透镜（1–10 为基础透镜，11–15 为运行时与跨账透镜；每轮必跑，逐条留痕）

1. **权威源透镜**：同一事实有没有第二份派生副本？UI 读的是权威源还是副本？（`PROJECT.md` §3.1 表逐行查）
2. **配置交叉透镜**：`src/data/*` 之间 id、解锁标志、价格、材料、奖励物品全量互检；配置字段与真实逻辑引用互检。
3. **生命周期透镜**：创建 → 变更 → 晋升/降级 → 死亡/离开 → 读档迁移 → 存档往返，每条路径是否同步更新全部关联字段（岗位、居所、主管、账本）。
4. **静默失败透镜**：所有 `continue` / 早退 `return` / 空数组 / 空 `catch`，玩家能不能感知到原因？
5. **边界透镜**：0 / 负 / 满 / 上限 / 重复点击 / 同月重复操作 / 跨月结算 / 旧档缺失字段。
6. **幂等透镜**：领奖、建造、升级、兑换、接委托、一次性事件、月结——重复执行会不会重复发奖励或重复扣费？
7. **显示一致性透镜**：同一数字在所有面板、月报、历史、账本里口径一致；界面显示值 === `gameStore` 计算值。
8. **迁移透镜**：旧存档的旧 id / 旧字段 / 假 id（如 `'servant_hall'`）读入后是否被规整，会不会变幽灵数据。
9. **路径透镜**：把物品/实体从"来源 → 存放 → 可见 → 去向 → 回流/终局"连成一条线，逐段验证不断链；外键引用能否全部解析。判定表、grep 模板与回归骨架见第二册 **`docs/PATH_LOGIC_STANDARD.md`**，每轮寻 Bug 必须一起跑。
10. **文案一致性透镜**（2026-12-31 新增）：逐条核对「玩家读到的字」与「代码里发生的事」：
    - **承诺必须兑现**：选项文案/结果文本承诺的效果，结算里必须真实发生。典型反例：事件配了 `satisfaction/realmProgress` 等**定向效果**却没声明 `targetDisciple`，`applyEventEffects` 只在 `targetId` 存在时才生效 → 数字静默消失，文案却写「弟子们被及时寻回」；或配了 `allEldersSatisfaction: -10` 又把受嘉奖的长老算进「全体」，净结果变成「受支持的长老和其余长老一起扣 10」，与「其威望更隆、其余长老面有愠色」相反。
    - **群体措辞对群体效果**：写「弟子们 / 长老们 / 全体 / 门中人心」的，必须是 `allSatisfaction / allRealmProgress / allEldersSatisfaction / randomDisciplesSatisfaction`；写「一名 / 目标弟子」的才用定向字段 + `targetDisciple`。
    - **方向对得上**：文案说「你赚了 / 对方重谢」的选项不能是净支出；说「慷慨 / 赠予 / 捐」的必须在成本里真实扣掉物品或灵石。典型反例：W12「慷慨赠丹」既不扣丹、还算上郡守回赠灵石，净赚 20 灵石。
    - **数字量级对得上**：文案里出现具体数字（「+50 防御」「每月约 40 灵石」「每级 +10 人」「Lv1 可供奉 2 位」）时，去配置与结算函数里回查同一数值；`×1/3` 折算、等级上限、封顶都要一起算。
    - **配置字段有主**：文案/条件里写的字段（如 `eventFlag`、`karmaChange`、`requiredResidenceType`）必须真有消费点；只写不读 = 死数据，按 D 类记。
    - **身份/岗位口径统一**：同一身份在不同函数里的映射（`RESIDENCE_STATUS_MAP` vs 月结 `requiredResidenceTypeMap` vs `monthlyReassign.requiredResidenceType`）必须逐键一致，缺键即静默不扣/不派。
    - 配置守卫测试：给事件数据加一条「定向效果 ⇒ 必须声明 `targetDisciple`」的全量断言（见 `src/store/contentLogicFixes.test.ts` 第 1 条），以后新增事件自动受检。
11. **离场全引用矩阵透镜**（第四册契约 1，2026-12-31 新增）：把所有能删弟子的入口（`kickDisciple` / `demoteReformCharacter` / 死亡 / 叛逃 / 飞升 / 事件移除）逐个拉出来，对每一张引用表（岗位/居所/堂主/试炼/遭遇单/`masterId`/`daoPartnerId`/`friendIds`/`reformStore` 职位任期与掌门指针）做笛卡尔积交叉检查。掌门是否受保护、在途区域锁是否释放。判定规则与矩阵测试见第四册契约 1。
12. **账本逐月守恒透镜**（第四册契约 2）：不看「账本内部加总自洽」，而看跨口径恒等式——每月末 `期末灵石 − 期初灵石 === 收入合计 − 支出合计 === 历史曲线末条 netIncome === 顶栏月净`。检查同一笔奖励是否既直接 `+=` 又进明细数组（双通道入账），检查月报数组是否被后段 push 共享引用污染，检查破产判定与 `monthsConsecutiveNegative` 是否用同一个净额。
13. **跨 Store 生命周期透镜**（第四册契约 6）：核心跨账同步（`gameStore` ↔ `reformStore` 的在册弟子、掌门、任期）是不是挂在某个 UI 面板的 `useEffect` / `hydrateFromGame` 上？纯跑 store（不开任何组件）执行 `newGame` → `nextMonth` → 离场动作，验证 `reformStore` 已水合、投影齐全、`!hydrated` 不会静默跳过留下空账。
14. **持久化与后台循环容错透镜**（第四册契约 3、4）：
    - 自动档 persist 与手动槽写入模拟 `QuotaExceededError` / `SecurityError`，确认业务调用方收不到裸异常、内存状态自洽、UI 不谎报「已保存」；
    - `mergeSavedGame` / `loadFromSlot` 对全量非空容器字段（从初始状态自动派生清单，而非手抄名单）塞 `null` / `undefined` 后仍保持容器类型，且不残留把 UI 锁死的主菜单/弹窗态；`ErrorBoundary` 是否有清坏档逃生口而非只有刷新；
    - `requestAnimationFrame` 循环体是否 `try/catch` 包裹且下一帧在 `finally` 调度；弹窗锁是否在 `reset`/`restoreSnapshot` 后被偷清导致弹窗开着时间照跑。
15. **UI / Store 准入与价格对称透镜**（第四册契约 5）：
    - 把 UI 候选人 filter 条件与 store action 开头的 `if` 拒绝条件逐字段比对（年龄、`onTrialId`、`isBreakingThrough`、`isLearningSecret`…），理想形态为双方调用同一 `domain` 纯函数；
    - 检查玩家点击触发的 `!r.ok` 分支是否空块（含 `/* should not happen */`）并静默关窗，失败原因有没有到玩家眼前；
    - 检查 UI 是否允许玩家手动填写本应固定的「价格/贡献成本」参数，或向 store 传 `0` / 负数 / `NaN` 测试 `x < NaN` 穿透与贡献 `NaN` 化。

## 三、执行手段（每次按顺序）

1. **静态扫描**：grep 十五条透镜对应的模式（见 §五 检查清单）；`tsc --noEmit`、`eslint` 之外，写一次性 node/vitest 交叉校验脚本跑数据表。
2. **对局模拟**：vitest 驱动真实 store（固定种子）推进 ≥ 24 个月，逐月断言不变量：无幽灵引用、无重复计数、无负库存/NaN、账本之和 === 余额变化。存量 `fuzz*` 已覆盖部分，新增检查项直接复用。
3. **实机走查**：Playwright 启动 dev server，至少走一遍"新局 → 建堂 → 派工 → 月结 → 读月报 → 读档"主循环，把界面上关键数字与 store 快照逐项比对。
4. **先红后绿**：每个确认 bug 先写失败测试（证明旧代码确实错），再修，再跑全量；修完用同模式 grep 全仓找同类。分批跨阶段修复时曾使用 `it.fails` 台账锁定目标态（历史机制，已于阶段 5 清零退役，见第四册 §三）；**现行做法是每条确认 bug 直接写永久正向 `it` 回归**，不再新增 `.fails` 挂账。
5. **检索与探针纪律**（2026-12-31 补，血泪教训）：
   - **禁止拿 `| head -N` 截断后的结果下「某函数/导出不存在」的结论**——`head` 只能用来抽样看前 N 条；下「零匹配」结论必须看完整输出或用 `grep -c` 核对计数。典型案例：曾因 `grep -n "redeem" | head` 截断在 `domain/tribute.ts` 前，误报 `gameStore.ts` 里的 `useRedeemCode` 不存在。
   - **临时探针夹具先核对真实字段名与类型**：写假 `Trial` / 订单前先读真实 interface 或调真实创建 action，字段名写错（如 `duration` 代替 `durationMonths`）会造出 `NaN` 伪象误报。验证「已排除误报」同样重要。
   - **探针测持久化必须先挂 storage 再 import store**：zustand `createJSONStorage` 在模块加载时只调一次 `getStorage()`，在 Node 环境 import 之后才补 `globalThis.localStorage` 会让 persist 永久降级为 noopStorage，导致配额满测试「测了个寂寞」。临时探针放系统临时目录（注意 Windows Git Bash `/tmp` 与 Node 原生 `C:\tmp` 不是同一目录，跨工具传文件用 `cygpath -w` 转换），用完不留在仓库。

## 四、分级

- **P0**：卡死、坏档、资源凭空增减、进度不可达
- **P1**：错误数值 / 错误显示 / 静默失败 / 幽灵数据 / 幽灵引用
- **P2**：文案错位、边界提示缺失

## 五、快速检查清单（grep 模板）

```bash
# 1. 岗位/居所字段是否混用（B 类高发）
grep -rn "assignedBuilding" src/components src/store --include=*.ts --include=*.tsx | grep -v test
grep -rn "assignedDisciples" src/store src/domain --include=*.ts | grep -v test

# 2. 静默跳过
grep -rn "continue;\|return \[\];\|return { ok: false" src/store/gameStore.ts | head -80

# 3. 硬编码假 id / 字面量
grep -rnE "'(servant_hall|outer_residence|inner_residence|core_residence)[^']*'" src --include=*.ts --include=*.tsx | grep -v test

# 4. 未使用的配置字段（配置里有、逻辑不读）
grep -rn "unlocked: true" src/data
grep -rn "\.unlocked\b" src --include=*.ts | grep -v test

# 5. 一次性标记 / 可疑注释
grep -rn "临时\|占位\|暂不\|未实现\|TODO\|FIXME" src --include=*.ts --include=*.tsx | grep -v test

# 6. 领奖 / 幂等
grep -rn "claimed\|reward\|unlockPillRecipes\|unlockArtifactRecipes" src/store/gameStore.ts | head -60

# 7. 数值写入后谁读（死字段）
grep -rn "satisfaction\b" src/store/gameStore.ts | head -40

# 8. 跨面板同一数字的表达式
grep -rn "sectHousingCapacity\|sectJobSlots\|sectWorkers" src/components src/domain --include=*.ts --include=*.tsx | grep -v test

# 9. 文案承诺静默失效：定向效果却没配 targetDisciple（见第十透镜）
grep -nE "(^|[^A-Za-z])(satisfaction|realmProgress|spiritRootQuality|contribution|learnRandomTechnique|removeDisciple):" src/data/events.ts | grep -vE "allSatisfaction|allRealmProgress|allEldersSatisfaction|randomDisciplesSatisfaction|minRealmProgress"
grep -n "targetDisciple" src/data/events.ts

# 10. 文案里的数字 vs 配置：抽一段描述原文回查对应字段
grep -nE "维护约|每月|每级|Lv1|可供奉|约 ?[0-9]+" src/data/buildings.ts | head -40

# 11. 只写不读的配置字段（死数据）
grep -rn "eventFlag\|karmaChange" src --include=*.ts --include=*.tsx | grep -v test

# 12. 删人入口全集（离场矩阵，不用 head 截断）与关系外键引用
grep -rnE "disciples\s*=\s*.*\.filter\(|disciples:\s*.*\.filter\(" src/store --include=*.ts
grep -rnE "masterId|daoPartnerId|friendIds" src/store/gameStore.ts

# 13. 月结直接改灵石与明细共享引用（账本守恒）
grep -nE "spiritStones \+=|spiritStones -=|finalSpiritStones \+=|finalSpiritStones -=" src/store/gameStore.ts

# 14. 自动档持久化写入与 rAF 调度位置
grep -n "storage.setItem" src/store/gameStore.ts src/utils/saveSlots.ts
grep -n "requestAnimationFrame" src/components/GameClock.tsx

# 15. 静默失败分支与可编辑价格输入（UI/Store 对称）
grep -rn "should not happen" src/components src/pages --include=*.tsx
grep -nE "matContrib|inputContribution" src/components/WarehousePanel.tsx
```

## 六、防复发（每个修复必须做）

1. 在 `src/store/` 或对应 `domain/` 留一条**能复现原 bug 的永久正向 `it` 回归**（不是临时脚本，也不再新增 `it.fails` 挂账；历史台账模板留档见第四册 §三，`runtimeIntegrityGuards.test.ts` 24 条已全部转为普通 `it`）。
2. 用同模式 grep 全仓扫同类问题，一起修（不拿 `head` 截断结果下无匹配结论）。
3. 在 `PROJECT.md` §5.1 质量基线表追加一行（若属新防线），在 `docs/DATA_CONTRACT_STANDARD.md` / 第四册反例库登记案例（只增不删）。
4. 在当日项目日志记录：透镜编号、根因、修复文件、验证方式。
5. 运行时与跨账类问题（离场、账本、持久化、跨 Store 同步、准入对称）除满足第一册/第二册要求外，还须满足第四册 `docs/RUNTIME_INTEGRITY_STANDARD.md` 的契约检查单。
