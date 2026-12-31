# 数据契约与口径标准（权威）

> **立规原因**：前几轮修掉的 bug，根因越来越不像是"写错一行代码"，而是"同一个事实被写了不止一遍，且没有任何机器保证它们一致"。三个真实例子：
> - 月结满意度自己抄了一份 `requiredResidenceTypeMap: Record<string, string>`，漏了 `servant` → 一整类身份无床位却不算居所不满；
> - `EventStateView` 手抄 24 个状态字段，新增"上品丹药"字段时漏抄 → 事件里上品丹药"有丹却付不起"；
> - `ADULT_AGE = 16` 与 `RELATION_ADULT_AGE = 16` 各写一份 → 改一个，另一个悄悄不跟。
>
> 本文件是**第三册**（第一册：`docs/BUG_HUNTING_STANDARD.md` 怎么找；第二册：`docs/PATH_LOGIC_STANDARD.md` 物品怎么走），专门管"数据长什么样、谁说了算、怎么保证不走样"。每轮修完 bug 都要回头看：这次的坑，能不能用本册的某一条契约 + 一条守卫测试钉死。

## 一、五层数据地图：谁有资格放什么

| 层 | 位置 | 放什么 | 不许放什么 |
|---|---|---|---|
| L0 常量/类型 | `src/types/*.ts`、`src/store/clockStore.ts`（时间常量）、`src/domain/balance.ts`（数值常量） | 枚举类型、`as const` 数组、全键映射、唯一常量 | 运行时分支逻辑、`any` |
| L1 配置 | `src/data/*.ts` | 静态表：数值、名称、描述、解锁标志 | 派生值、互相引用的计算结果 |
| L2 规则 | `src/domain/*.ts` | 纯函数：公式、判定、映射、系数 | 读 store、写 state |
| L3 状态 | `src/store/gameStore.ts` | 唯一的写入点；必须调 L2 算完再落库 | 内联公式（纯格式化除外）、手抄映射表 |
| L4 投影 | `toEventView`、组件 selector、月报 | 只读整形、显示格式化 | 长期保存的"状态副本" |

**口诀**：数值属于 L0/L1，公式属于 L2，写入属于 L3，展示属于 L4。**越层 = bug 的温床。**

## 二、八条契约

| # | 契约 | 判定（做不到就算违约） | 已吃过的反例 |
|---|---|---|---|
| 1 | **单一主人** | 一个事实只有一个定义处，其余位置只能 import / 派生 | `ADULT_AGE` 与 `RELATION_ADULT_AGE` 各写 16 |
| 2 | **闭集全键映射** | 身份、境界、建筑类型等闭集必须写成 `Record<Key, V>`（TS 编译期报缺键）；禁止 `Record<string, ...>` 手抄 | `requiredResidenceTypeMap` 漏 `servant`；`RESIDENCE_STATUS_MAP` 曾漏 `mortal` |
| 3 | **字符串走类型** | 状态串、类型串只允许出现在 L0 定义处或 `as const`/`satisfies` 表里；业务代码用类型、常量、数组 | 多处各自硬编码 `['outer_residence','inner_residence','core_residence','cave_mansion']` |
| 4 | **单位与周期挂牌** | 每个数值字段必须能回答"多少、什么周期、含不含折算"；周期系数只从 `balance.ts` 引用（如 `MAINTENANCE_MONTHLY_SCALE = 1/3`），禁止手写 0.33 | 建筑描述"维护约 5 灵石"= `15 × 1/3`，全靠人肉核对 |
| 5 | **投影从权威派生** | 视图/补丁类型尽量从权威状态类型派生（`Pick` / 映射类型）；手抄字段表必须配一条"键齐全"守卫 | `EventStateView` 手抄字段，加 `refinedItems` 时漏同步 |
| 6 | **配置字段必须有消费方** | 新增配置字段必须同时有读取点 + 一条测试；否则删掉 | `eventFlag` 全仓无读；连锁事件 `karmaChange` 写了没人结算 |
| 7 | **文案数字从数据来** | 面向玩家的文案里出现的任何数字/数量，要么由配置插值生成，要么有守卫断言它等于配置值；文案描述的行为方向必须与效果方向一致 | "慷慨赠丹"不扣丹反赚 20 灵石；"支持大长老威望更隆"净扣 10；"弟子们"配定向效果 |
| 8 | **空值有语义，哨兵不入库** | 缺失 = `null`/`undefined`，有专门的类型或字段表达；不许用合法枚举值临时充当"已离开/已死亡"这类哨兵 | 月结曾把低满意弟子写成 `status='mortal'` 当离开标记，无人过滤 → 永久幽灵弟子 |

### 关于"必须缓存"的例外
同一个数字确实需要缓存时（性能/展示），只能放在 L4 投影层，并写明：**同步时机**（何时重算）、**失效条件**（何时清空）、**守卫**（一条测试断言缓存 === 权威实时值）。

## 三、改数据的 60 秒检查单

1. **查归属**：这个事实定义在哪一层、谁是主人？（grep 字段名/常量名）
2. **查派生**：全仓 grep，列出所有读它、抄它、映射它的地方（模板见 §五）
3. 改主人**一处**；派生处改成 import / 调用 L2 纯函数
4. 跑 `npx vitest run --no-file-parallelism src/domain/dataContract.test.ts` + 相关领域测试 + 全量
5. 新踩的坑：把反例补进 §七，能钉死的加进 §六 守卫测试

## 四、grep 模板（改前先跑一遍）

```bash
# 同一常量是否有多份定义（举例：成年年龄 / 居所层级）
grep -rn "ADULT_AGE\s*=" src --include=*.ts --include=*.tsx | grep -v test
grep -rn "cave_mansion" src --include=*.ts --include=*.tsx | grep -v test | grep "\["

# 同一个身份→资格映射是否被手抄（看是否出现字面量身份对照）
grep -rn "elder: '\|inner: '\|outer: '" src --include=*.ts --include=*.tsx | grep -v test

# 新增状态字段后，检查所有手抄投影表是否跟上
grep -rn "EventStateView\|toEventView\|applyEventEffects" src --include=*.ts | grep -v test
```

## 五、机器守卫：`src/domain/dataContract.test.ts`

守卫测试只放**能用断言表达**的规则，当前覆盖：
- 身份全键：`DiscipleStatusNames` 的每一种身份，经 `requiredResidenceTypeOf` 都能得到合法居所类型（闭集映射缺键立即红）；
- 单一主人：`RELATION_ADULT_AGE === ADULT_AGE`，且全仓只允许一处把成年年龄写成数字字面量（防止再分叉）；
- 居所层级顺序：全仓唯一导出 `RESIDENCE_TIER_ORDER`，月结满意度与自动分配共用同一顺序。

新契约落地时**先加守卫、再加实现**；守卫允许先红后绿。

## 六、反例库（见一次记一条，只增不删）

| 日期 | 反例 | 违约条款 | 修法 | 守卫 |
|---|---|---|---|---|
| 2026-12-31 | `requiredResidenceTypeMap` 用 `Record<string, string>` 手写、漏 `servant` | §二.2 | 改用 `requiredResidenceTypeOf`（全键 `Record<DiscipleStatus, BuildingType>`） | 身份全键守卫 |
| 2026-12-31 | `EventStateView` 手抄字段，漏 `refinedItems` → 上品丹药付不了事件成本 | §二.5 | 补字段 + `canAffordChoice`/`applyEventEffects` 同口径 | `contentLogicFixes.test.ts` |
| 2026-12-31 | `ADULT_AGE` / `RELATION_ADULT_AGE` 双份字面量 | §二.1 | 后者 import 前者 | 单一主人守卫 |
| 2026-12-31 | 连锁事件配置了 `karmaChange` 却无消费点 | §二.6 | 月结累加进 karma | `contentLogicFixes.test.ts` |
| 2026-12-31 | 月结用 `status='mortal'` 充当"弟子离去"哨兵 | §二.8 | 删除旧分支，流失只走 `processDiscipleDepartures` | `contentLogicFixes.test.ts` |
| 2026-12-31 | 事件文案"弟子们"配定向效果（无 `targetDisciple`）静默失效 | §二.7 | 改全体效果 + 配置守卫 | `contentLogicFixes.test.ts` |

## 七、已知欠账（先记账，下轮收口）

- 居所类型数组 `['outer_residence','inner_residence','core_residence','cave_mansion']` 仍在 `EconomyPanel.tsx`、`discipleAllocation.ts` 等多处手写 → 应统一引用 `RESIDENCE_TIER_ORDER` / `RESIDENCE_TYPES_WITH_CAVE`；
- 建筑描述里的数值（"满编月产约 40 灵石""每级 +10 人"等）尚未与 `BUILDING_CONFIGS` / `calculateBuildingOutput` 建立守卫断言，属于 §二.7 的待补项。
