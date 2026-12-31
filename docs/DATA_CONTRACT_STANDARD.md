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
- 居所层级顺序：全仓唯一导出 `RESIDENCE_TIER_ORDER`，月结满意度与自动分配共用同一顺序；
- 居所类型数组唯一：除 `types/building.ts` 与 `gameLogic.ts` 常量定义处外，任何源码文件不得手写 `'outer_residence', 'inner_residence'` 数组；
- 建筑维护费：`MAINTENANCE_COST_TABLE` 是唯一来源（`getBaseMaintenanceCost(type)` = 表首项）；每个 `BuildingType` 必须有表，`computeMaintenance(type,1)` === 表首项 × 1/3 取整，文案「维护约 N 灵石起」的 N 必须等于它且收维护费的建筑必须写明；配置与建筑实例不得再存 `baseMaintenanceCost` 副本（grep 守卫：非测试源码不得出现 `.baseMaintenanceCost` 属性访问或 `baseMaintenanceCost: 数字` 字面量）；
- 建筑产出文案：文案里「每月资源+N」「每月固定+N声望」「满编时每月产出约 N 灵石」必须等于 `baseOutput` 对应字段；反向要求配置里有产出的资源，文案必须写出同一个数；
- 建筑贡献文案：文案「每月+N贡献」必须等于 `BUILDING_CONTRIBUTION_BONUS`，表里每个正值堂口文案必须写出该数（讲经堂负值写「约耗 N 贡献」）；
- 建筑等级/百分比/容量文案：讲经堂 20/35/55、演武场三档人数/贡献/经验、居所修炼与床位公式、洞府 35%~55% 与最高 9 人、英灵祠 2+2 位与 1~3 档、山门每级 5%（10 级 50%）、阵堂 10%+5%/级（Lv3 20%）、观星台风险 -10%/级与预警提前 1 月、百草庐耗草 2/4/6 与 -10%/级、招贤馆 +1/+2/+3、200/400/800、≥82/86/90 与 -10%/级、藏经阁 100~2000、通天塔 20 万战力与 500 灵石遗泽——全部由常量算出后再与文案比对，文案改字不改数时必红。
- 事件标记注册：`GAME_EVENTS` 里所有 `eventFlag`（含 `gamble` 成功/失败分支）必须在 `EVENT_FLAG_DURATIONS` 注册且时长 > 0，避免「写入 `state.eventFlags` 却无人消费」；
- 事件投影键齐全与值源正确（`dataContract.test.ts` 该组 4 项）：`Record<keyof EventStateView, true>` 在编译期卡死键表，运行期把 `toEventView(state)` 返回的键与类型键逐一比对；**全量 26 个字段**用非空且互不相同的哨兵值逐一断言取自各自权威源（标量比值、引用型比引用，杜绝串字段与「两边都是 undefined」假通过）；`worldState.sects/treaties` 空/缺省回退安全；并把哨兵视图喂给 `canTriggerEvent` 做端到端验证（年份/等级/灵石/丹药/建筑/同盟/敌对宗门/冷却/历史/待处理逐一单点破坏反证）。后续 `EventStateView` 扩展新字段时，`EVENT_VIEW_KEYS` 与哨兵映射断言必须同步补齐。
- 类型卫生与数值表归位（`src/domain/contractGuards.test.ts`，阶段 1）：同名导出声明全仓只允许一处定义（派生别名白名单仅 `reform/types.ts` 的 `SectIdentity`，且必须写成 `Exclude<弟子SectIdentity, …>`）；`src/types` 不得出现 `Record<…, number>` 数值表；迁出数值表可从 `@/data/*` 导入；功法书符号只在 `data/books.ts`；取名去重函数与调用点静态检查。
- 材料 ResourceId 卫士（`src/data/materialRefs.test.ts`，阶段 0 红旗 → 阶段 2 升级，6 项）：注册表 ID 集合 = `SPECIAL_MATERIALS` 键集合、`MATERIAL_NAMES` 覆盖全 ResourceId 且中文名唯一不混旧别名；丹药/法器/符箓配方、商店材料条目（基础+特殊每种恰好上架一次）、任务奖励、事件（含豪赌分支）、探索遭遇都改查 `resourceId`；grep 守卫「业务代码不得再把中文材料名当键」（下标/比较/`name:` 写法、`materialName` 字段残留），白名单仅 `types/resource.ts`（唯一中文名表）与 `domain/resourceMigration.ts`（唯一旧键归一入口）。
- 材料读档规整（`src/domain/resourceMigration.test.ts` 6 项 + `src/store/materialSaveMigration.test.ts` 4 项）：旧档 `specialMaterials` 中文键/旧别名（灵铁·矿石·符纸·spirit_*）→ ResourceId，基础材料旧别名折算成标量库存增量，脏键丢弃；背包统一走 `normalizeBackpackItems`——旧 `kind:'artifact' + 'material:<旧名>'` 升级为 `kind:'material' + ResourceId`（中文名/别名归一、同类合并、无法识别的旧材料键按灵草兜底、未知/脏条目丢弃）；试炼奖励材料列表旧 `{name,amount}` → `{resourceId,amount}`；规整幂等、不升版本不拒档。
- 人物关系 ID 卫士（`src/domain/relationIdGuards.test.ts`，阶段 3，6 项）：业务代码不得再访问旧关系字段（`.master`/`.friends`/`.daoPartner`/`.rival`/`.parents`，白名单仅 `domain/discipleMigration.ts`）；`Disciple` 只暴露 `masterId/friendIds/daoPartnerId/rivalId/parentIds`；政务投影不再按姓名反查（`buildDiscipleNameIndex`/`nameToId` 绝迹）；丹药 `targetRealm` 为 `Realm` 且配置值合法；建筑/区域 `unlockRequirement.sectLevel` 为 `SectLevel` 且建造判断无 `as never`。
- 人物关系读档规整（`src/domain/discipleMigration.test.ts` 7 项 + `src/store/discipleSaveMigration.test.ts` 3 项）：旧档按名存的关系 → ID（重名第一个胜出并记 `duplicateNames`、查无此人丢弃、脏值/自指过滤、旧键剥离、幂等）；`mergeSavedGame` 后同名两位师傅的修炼加成只认 `masterId` 指向的那位。
- 建筑实例零配置副本与派生不落盘（「Building 真瘦身」6a/6b：`src/domain/buildingSlimmingGuards.test.ts` 4 项 + `src/store/buildingSaveRefresh.test.ts` 3 项 + `src/domain/derivedStateGuards.test.ts` 6 项）：`Building` 已从类型上物理删除全部 14 个配置副本字段（`name/maxLevel/baseOutput/upgradeCosts/discipleCapacity/description/category/primaryOutput/buildCost/minDiscipleStatus/monthlyContributionCost/unlockRequirement/discipleEffect/facilityRule`），只存 `type + level` 与实例状态；名称/产出/费用/门槛读取与容量派生统一走 `domain/buildingLookup.ts`（`buildingConfig`/`buildingName`/`buildingCapacity`/`getBuildingCapacityAtLevel`）；读档（自动档 `mergeSavedGame` 与手动槽 `loadFromSlot`）统一经 `stripLegacyBuildingCopies` 剥离旧档残留副本，不升版本不拒档；守卫含编译期 `Extract<keyof Building, 副本键> = never` 反证与创建/建造/升降级运行时纯净断言；临时改 `BUILDING_CONFIGS` 数值后读旧档立即生效。`Disciple` 不得再有 `talentDisplay` 字段/读写（白名单仅 `gameStore` 旧字段剥离函数），展示走 `deriveTalentDisplay` 现算；`OtherSect` 九个停用外交字段阶段 5d 已到期移除（守卫 `legacySectFields.test.ts` 读档剥离）。
- 双账权威表（阶段 5a，`src/domain/reform/characterAuthority.test.ts` 12 项）：`CHARACTER_FIELD_AUTHORITY` 全键登记 `Character` 除 `attributes` 外 20 个键归属 `disciple`/`political`，`CHARACTER_ATTRIBUTE_AUTHORITY` 全键登记 9 个属性归属；`mergeCharacterFromDisciple` 逐字段自愈（drift 后同步回权威值）、政治字段不被弟子账覆盖、`mentorPinned` 时 `mentorId` 不覆盖、新弟子建档播种、离宗留档、幂等；grep 守卫 `characters.ts` 不得再直接读弟子侧字段。
- 设施规则派生（阶段 5b，`src/domain/facilityRuleGuards.test.ts` 5 项）：`FacilityRule` 是派生视图，数值唯一源是 `BUILDING_CONFIGS` 产出/容量 + `computeMaintenance` 月维护；月维护不再二次 `/3`；非零 `baseOutput` 必须进 `outputProfile`；`standardFacilityRule` 与 `deriveFacilityRuleFromBuilding` 的维护费 === `computeMaintenance`；规则缺失现推兜底；grep 守卫 `facilities.ts` 无 `baseMaintenance` 与二次折算。
- ID 规范（阶段 5c，`src/domain/idGuards.test.ts` 5 项）：运行时实体 ID 唯一出口 `newId(prefix)`（`utils/random.ts` 内 `generateId` 私有不导出），业务代码不得调用 `generateId(`；不得用 `Date.now()` 手拼实体 ID（时间戳字段豁免）；`SectMapPanel` 不得出现 `Date.now()`；`newId` 产出 `<prefix>:<随机>` 且不重复。
- 政务物资口径与旧字段剥离（阶段 5d，`src/domain/politicsResourceGuards.test.ts` 3 项 + `src/store/legacySectFields.test.ts` 2 项）：`types/politics.ts` 的征集/临时授权物资字段全部是 `TributeResourceId`（不再裸 `string`），`LEVY_RESOURCES` 每项在 `TRIBUTE_TO_MATERIAL_ID` 有显式材料映射且值 ∈ `RESOURCE_IDS`（`herbs→herb` 拼写差异显式登记，`spiritStones/food/materials` 不入表）；旧档顶层 `otherSects` 与 `worldState.sects` 残余的九个停用外交字段经 `mergeSavedGame` 后全部剥离。
- 弟子背包判别联合（阶段 5d，`src/domain/backpackItemGuards.test.ts` 7 项）：`DiscipleBackpackItem` 是五类判别联合（`pill/artifact/talisman/beast` 各自 itemType 为对应字面量联合，`material` 的 itemType 为 `ResourceId`），类型层面错配编译期报错；业务代码（`gameStore`/`gameLogic`/`DisciplesPanel`）不得再认 `material:` 前缀或引用 `resolveLegacyResourceKey`（白名单仅 `domain/resourceMigration.ts`）；`normalizeBackpackItems` 读档升级/合并/幂等；离宗回收按 ResourceId 入基础/特殊材料库存；store 兑换→取回→库存回滚闭环与仓库命中校验；材料条目与 `artifact` 库存互不串筒。

新契约落地时**先加守卫、再加实现**；守卫允许先红后绿。

## 六、反例库（见一次记一条，只增不删）

> 本表专收**字段口径/契约/值源映射**类反例；离场引用、账本守恒、持久化容错、跨 Store 水合与准入价格类的反例库登记在第四册 `docs/RUNTIME_INTEGRITY_STANDARD.md` §五（含误报撤回库，同样只增不删），两册交叉查阅。

| 日期 | 反例 | 违约条款 | 修法 | 守卫 |
|---|---|---|---|---|
| 2026-12-31 | `requiredResidenceTypeMap` 用 `Record<string, string>` 手写、漏 `servant` | §二.2 | 改用 `requiredResidenceTypeOf`（全键 `Record<DiscipleStatus, BuildingType>`） | 身份全键守卫 |
| 2026-12-31 | `EventStateView` 手抄字段，漏 `refinedItems` → 上品丹药付不了事件成本 | §二.5 | 补字段 + `canAffordChoice`/`applyEventEffects` 同口径 | `contentLogicFixes.test.ts` |
| 2026-12-31 | `ADULT_AGE` / `RELATION_ADULT_AGE` 双份字面量 | §二.1 | 后者 import 前者 | 单一主人守卫 |
| 2026-12-31 | 连锁事件配置了 `karmaChange` 却无消费点 | §二.6 | 月结累加进 karma | `contentLogicFixes.test.ts` |
| 2026-12-31 | 月结用 `status='mortal'` 充当"弟子离去"哨兵 | §二.8 | 删除旧分支，流失只走 `processDiscipleDepartures` | `contentLogicFixes.test.ts` |
| 2026-12-31 | 事件文案"弟子们"配定向效果（无 `targetDisciple`）静默失效 | §二.7 | 改全体效果 + 配置守卫 | `contentLogicFixes.test.ts` |
| 2026-12-31 | 灵田/灵矿不在 `MAINTENANCE_COST_TABLE` → 月维护恒为 0，文案却写「维护约 5/7 灵石起」 | §二.6 + §二.7 | 表补两行，首项对齐 `baseMaintenanceCost`（15/20） | 维护表全键守卫 + `contentLogicFixes.test.ts` |
| 2026-12-31 | 后勤署不在 `BUILDING_CONTRIBUTION_BONUS` 与天赋贡献表 → 文案承诺「每月+5贡献」实际为 0，且无灵韵加成 | §二.6 + §二.7 | 贡献表补 6、天赋表补 `spiritRhythm/25`；四座第二步建筑文案的「+5贡献」订正为「+6贡献」 | 贡献文案守卫 + `contentLogicFixes.test.ts` |
| 2026-12-31 | 灵材作坊文案写「按根骨加成」，代码用「根骨 + 灵韵」 | §二.7 | 文案改为「按根骨与灵韵加成」 | 贡献文案守卫（数值）+ 人工核对属性名 |
| 2026-12-31 | 讲经堂文案写「消耗 5 贡献」，实际 `-5 + floor(灵韵/30)`；灵兽原/百草庐等文案缺维护或产出前提 | §二.7 | 文案改为「约耗 5 贡献（灵韵高者略减）」「维护约 20 灵石起」「在岗时每月灵草+2（随在岗人数与天赋浮动）」 | 文案守卫（维护费全建筑必须写明） |
| 2026-12-31 | 通天塔「500 灵石」在代码里写了两遍（budget/文案/通知），文字与数字各写各的 | §二.4 + §二.7 | 抽出 `SKYSCRAPER_ASCENSION_STONES = 500`，结算/通知/史书共用；山门/阵堂防御百分比也抽常量 | 文案守卫 |
| 2026-12-31 | `demoteReformCharacter` 摘名册、`challengeSkyscraperTower` 飞升后带走装备与行囊（同 kick/事件放行漏项） | §二.8 之外的生命周期 | 两处都回收装备 + 行囊到库房，清关注与任务 | `contentLogicFixes.test.ts` 飞升用例 |
| 2026-12-31 | `eventFlag: 'ascension_buff'` 写入 `state.eventFlags` 后全仓无读取点（事件文本承诺「气运为之一振」落空） | §二.6 | 新建 `domain/eventFlags.ts` 注册时长 24 个月 + 通天塔渡劫胜率 +15% 消费点，UI 显示剩余月数与加成 | eventFlag 注册守卫 + `contentLogicFixes.test.ts` 气运用例 + 投影守卫 |
| 2026-12-31 | `baseMaintenanceCost` 在配置、建筑实例、维护表存了三份；升级时还把月维护费覆写进 `baseMaintenanceCost`，facilities 再 /3 又打一次折 | §二.1 + §二.4 | 删除字段，`MAINTENANCE_COST_TABLE` 唯一来源；`getBaseMaintenanceCost` 派生；`getMaintenanceCostByLevel` 与 `computeMaintenance` 合并为一份实现；`facilitiesFromBuildings` 直接按 `computeMaintenance(type, level)` | 维护表守卫 + grep 守卫（无 `.baseMaintenanceCost` / 数字副本） |
| 2026-12-31 | `EventStateView` 手抄 26 个字段，无键齐全守卫（漏同步只能靠碰巧的用例发现） | §二.5 | 导出 `toEventView`，`Record<keyof EventStateView, true>` 编译期卡键 + 运行期比对键集合；后续已补全量 26 字段哨兵值源断言与 `canTriggerEvent` 端到端反证 | 投影键齐全与全量值源守卫（`dataContract.test.ts`） |
| 2026-12-31 | 通天塔 UI 胜率未计护法气运加成，且「20 万」「500 灵石」在 JSX 里又写了一遍数字 | §二.4 + §二.7 | 胜率改走 `winRateOf`（含 `ASCENSION_BUFF_WIN_RATE_BONUS`），数字改引 `SKYSCRAPER_TOWER_COMBAT_POWER` / `SKYSCRAPER_ASCENSION_STONES` | 文案守卫 + 气运用例 |
| 2026-12-31 | 材料以中文名当键（配方 `materials[].name`、库存 `specialMaterials`、商店 `materialName`、背包 `material:灵玉`），写错一个字静默失败，旧别名（灵铁/矿石/符纸）散在业务层 | §二.1 + §二.2 + §二.8 | 阶段 2 全面 ResourceId 化：`types/resource.ts` 注册表 + `domain/resources.ts` 统一读写；旧中文键只在 `domain/resourceMigration.ts` 读档归一 | `materialRefs.test.ts`（resourceId + grep 守卫）、`resourceMigration.test.ts`、`materialSaveMigration.test.ts` |
| 2026-12-31 | 人物关系按姓名存（`master/friends/daoPartner/rival/parents`），重名串关系；师徒/道侣/传功/大比冠军/继承全按名反查 | §二.1 + §二.2 | 阶段 3 全面 ID 化：`masterId/friendIds/daoPartnerId/rivalId/parentIds`，旧名只在 `domain/discipleMigration.ts` 读档归一；政务投影直传 ID、大比奖励只认 `ourChampionId/ourPodiumId`；`Pill.targetRealm`→`Realm`、`unlockRequirement.sectLevel`→`SectLevel` | `relationIdGuards.test.ts`、`discipleMigration.test.ts`、`discipleSaveMigration.test.ts`、`master.test.ts` |
| 2026-12-31 | 建筑实例抄着一份过期的配置副本（旧名/旧产出/旧升级费/旧描述/旧容量），改配置后老档吃不到新数值；`Disciple.talentDisplay` 派生文案落盘；`OtherSect` 停用外交字段无期限 | §二.1 + §二.5 | 阶段 4 先以 `refreshBuildingFromConfig` 读档重刷过渡；「Building 真瘦身」6a/6b 进一步把 14 个副本字段从 `Building` 物理删除、消费层全改走 `buildingLookup`、读档（含 `loadFromSlot`）统一剥离，`buildingConfigRefresh.ts` 已删除；`deriveTalentDisplay(hiddenTalents)` 现算、`Disciple` 删除 `talentDisplay` 字段、读档剥离旧值；`OtherSect` 九字段阶段 5d 已删除并读档剥离 | `buildingSlimmingGuards.test.ts`、`buildingSaveRefresh.test.ts`、`derivedStateGuards.test.ts`、`legacySectFields.test.ts` |
| 2026-12-31 | 双账同事实两处写：`Character`（政务投影）手写逐字段搬运 `Disciple` 的姓名/境界/天赋/师承，改一处漏一处即漂移 | §二.1 + §二.5 | 阶段 5a：`characterAuthority.ts` 权威表（字段 + 属性全键登记）→ `mergeCharacterFromDisciple` 表驱动自愈；`characters.ts` 不再直接读弟子侧字段 | `characterAuthority.test.ts` |
| 2026-12-31 | 删 `Building` 字段时 `tsc` 只报显式访问点，漏掉函数参数自己声明的可选 `discipleCapacity?: number`「结构类型后门」（`syncSpaceWithBuildings`、`facilitiesFromBuildings`），导致删字段后 `placement.capacity` 静默退回旧值而类型检查全绿；`loadFromSlot` 手动读档此前也未走 `sanitizeBuildings` | §二.1 + §二.5 | 6b 专项清查所有非测试代码中带副本名的可选参数属性并改为 `getBuildingCapacityAtLevel` / `laborCapacityOf` 派生；`loadFromSlot` 接入 `sanitizeBuildings`（`stripLegacyBuildingCopies`）；`placeFacility` 新建放置的 `capacity` 同步改走 `getBuildingCapacityAtLevel`，不再用 `baseCapacity × level` 粗乘 | `buildingSlimmingGuards.test.ts`、`capacityPanel.test.ts`、`integrationConsistency.test.ts` |
| 2026-12-31 | `FacilityRule` 的维护费按调用方手传 `baseMaintenance` 再 `/3`，与 `computeMaintenance` 各算一遍；`baseOutput` 只有主产出进 `outputProfile`；规则可被存成第二份数值 | §二.1 + §二.4 | 阶段 5b：规则改由 `deriveFacilityRuleFromBuilding` / `standardFacilityRule` 派生，月维护只认 `computeMaintenance`，`FacilityRule` 注明派生视图不持久化 | `facilityRuleGuards.test.ts` |
| 2026-12-31 | 运行时 ID 无前缀（`generateId()` 各处裸用）、组件层用 `Date.now()` 手拼 `road:`/`facility:`/`decor:` ID | §二.3 | 阶段 5c：`newId(prefix)` 唯一出口（`generateId` 私有），全仓替换并清零 `Date.now()` 拼接 | `idGuards.test.ts` |
| 2026-12-31 | 材料伪装成法器住进背包（`kind:'artifact' + 'material:<中文名>'`），业务层到处拆前缀/查中文名；政务物资 `resourceId` 与材料 `ResourceId` 混用（`herbs` vs `herb`） | §二.2 + §二.3 + §二.8 | 阶段 5d：`DiscipleBackpackItem` 五类判别联合 + 独立 `kind:'material'`（itemType `ResourceId`），旧档 `normalizeBackpackItems` 读档升级；政务物资独立 `TributeResourceId` + `TRIBUTE_TO_MATERIAL_ID` 显式映射 | `backpackItemGuards.test.ts`、`politicsResourceGuards.test.ts`、`resourceMigration.test.ts`、`materialSaveMigration.test.ts` |

## 七、已知欠账（先记账，下轮收口）

- `eventFlag` 已有注册表 + 首个消费点（`ascension_buff` → 通天塔渡劫胜率），后续新增标记必须同时在 `EVENT_FLAG_DURATIONS` 注册并在对应系统接消费点（守卫会在漏注册时红）；
- `deriveFacilityRuleFromBuilding` 的 `maintenance` 已收口为月维护（阶段 5b）：调用方直接传 `computeMaintenance(type, level)`，函数内不再做二次折算；新增设施规则一律走 `standardFacilityRule` / `deriveFacilityRuleFromBuilding`；

### 存量整改欠账（路线图见 `docs/STANDARDIZATION_ROADMAP.md`，第三册 · 路线图）

1. **材料中文名当键**：✅ 阶段 2 已根治——全仓材料一律 `ResourceId`（`types/resource.ts` + `data/specialMaterials.ts` 注册表），库存读写走 `domain/resources.ts`，旧中文键/别名只在 `domain/resourceMigration.ts` 读档规整；`specialMaterials` 类型收窄为 `Partial<Record<SpecialResourceId, number>>`（基础材料仍住标量字段，单一来源）；守卫 `materialRefs.test.ts` 含 grep 检查。
2. **人物关系按姓名**：✅ 阶段 3 已根治——`Disciple.masterId/friendIds/daoPartnerId/rivalId/parentIds` 全按 ID 存，旧姓名只在 `domain/discipleMigration.ts` 读档归一；政务投影直接搬运 ID（`buildDiscipleNameIndex` 已删）；守卫 `relationIdGuards.test.ts` 含 grep 检查。遗留的背包 `itemType` 宽类型与政务物资口径 ✅ 阶段 5d 已收口：`DiscipleBackpackItem` 收成五类判别联合（材料独立 `kind:'material'` + `ResourceId`，旧档 `material:` 前缀读档升级）；政务物资独立 `TributeResourceId` + 显式映射；守卫 `backpackItemGuards.test.ts`、`politicsResourceGuards.test.ts`。
3. **同名导出类型重复定义 4 组**：✅ 阶段 1 已合并（`GameDate`/`BuildingDiscipleEffect`/`DiplomacyPolicyId` 各留权威一处；`SectIdentity` 改为 `Exclude` 派生别名），守卫 `src/domain/contractGuards.test.ts` 防复发。
4. **数值表住在 `src/types`**：✅ 阶段 1 已迁出（`data/discipleGrowth.ts` / `sectLevels.ts` / `talents.ts` / `tournaments.ts` / `events.ts` 的 `EventRarityWeights`）；`src/types` 只留类型、名称映射、顺序表与结构常量（守卫禁止 `Record<…, number>` 常量回流）。
5. **实例复制配置 / 派生值落盘**：✅ 已彻底根治（阶段 4 + 「Building 真瘦身」专项 6a/6b）——`Building` 上的 14 个配置副本字段已从类型与生产代码物理删除（`c172a82`），消费层统一走 `domain/buildingLookup.ts` 读 `BUILDING_CONFIGS` 或按 `type + level` 现算容量，自动/手动读档均由 `stripLegacyBuildingCopies` 剥离旧档残留副本（原过渡用的 `domain/buildingConfigRefresh.ts` 已删除）；`Disciple.talentDisplay` 已从类型/存档删除，展示走 `deriveTalentDisplay(hiddenTalents)` 现算、读档剥离旧值。守卫：`buildingSlimmingGuards.test.ts`、`buildingSaveRefresh.test.ts`。
6. **双账收敛 / 设施规则 / ID 规范**（阶段 5）：✅ 阶段 5 已落地——`Character` 与 `Disciple` 重叠字段由 `domain/reform/characterAuthority.ts` 权威表登记并表驱动同步（5a）；`FacilityRule` 为派生视图，数值只认 `BUILDING_CONFIGS` + `computeMaintenance`（5b）；运行时 ID 统一 `newId(prefix)`、`Date.now()` 手拼清零（5c）；`OtherSect` 旧外交字段到期删除并读档剥离、政务物资 `TributeResourceId`、背包五类判别联合（5d）。守卫：`characterAuthority.test.ts`、`facilityRuleGuards.test.ts`、`idGuards.test.ts`、`politicsResourceGuards.test.ts`、`legacySectFields.test.ts`、`backpackItemGuards.test.ts`。

### 停用字段登记（移除期限）

| 字段 | 位置 | 停用原因 | 移除期限 |
|---|---|---|---|
| `baseFavorability` / `karmaFavorApplied` / `diplomaticStatus` / `tradeActive` / `tradeFavorBonus` / `tradeInvestment` / `combatPowerAtTradeStart` / `truceUntilYear` / `lastInteractionYear` | `OtherSect`（`types/game.ts`） | 旧外交月结已停用，唯一驱动数值是 `favorability` | ✅ 阶段 5d（`44492c6`）已到期：类型字段与 `DiplomaticStatus/DiplomaticStatusNames` 删除，读档 `toWorldSect` 只挑现行字段剥离；守卫 `derivedStateGuards.test.ts` + `legacySectFields.test.ts` |
6. **ID 规范**：运行时 `generateId()` 无前缀、组件层手拼 `Date.now()` ID、静态配置五种风格并存；成文与统一在阶段 5。
