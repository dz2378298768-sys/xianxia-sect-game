# 数据标准化整改路线图（第三册 · 路线图）

> 依据：Muse AI《宗门游戏数据梳理与标准化建议》（2026-12-31，基于 `main`）+ 本仓 `feature/sect-continuity` 当时的实测核对；**阶段 0–5 已全部完成并合入 `main`**。
> 定位：三册标准（寻 Bug / 路径逻辑 / 数据契约）管「以后怎么写」；本文管「以前的账怎么还」——把契约从「事后校验」推进到「存量清偿」（现已全部清偿完毕，留作历史落地记录）。
> 终点一句话：同物一名（材料有 ID）、同人一账（关系走 ID）、同数一处（数值单源）、同物一档（实例不抄配置）。

## 零、总原则

1. **红旗先行**：每阶段先补守卫测试，再动存量。
2. **一段一提交**：每阶段独立提交，出口统一过 `tsc` → `eslint` → `vitest`（串行）→ `build`。
3. **不拒档**：材料/关系 ID 化**不升 `formatVersion`、不拒档**，走 `mergeSavedGame` 规整层做一次性字段映射（旧字段读一次即弃），旧档样本进 fuzz 夹具。玩家无感，符合现有「字段缺失规整补全」哲学。
4. **止血优先于根治**：先堵新债（取名去重、材料引用守卫），不等大迁移。
5. **动骨头单独立项**：双账收敛、`facilityRule` 统一不混进整改批次，留给阶段 5。
6. **阶段 2 与 3 都改存档形状但不升版本**：映射写在规整层，`mergeSavedGame` 仍是唯一恢复入口。

## 阶段一览

| 阶段 | 主题 | 状态 | 风险 | 存档影响 | 前置 | 代表动作 |
|---|---|---|---|---|---|---|
| 0 | 立旗：路线图 + 红旗守卫 | ✅ 完成（`c62f4fd`） | 低 | 无 | — | 配方/商店/任务/掉落材料引用守卫 |
| 1 | 搬家：重复类型 / 数值表归位 / 取名止血 | ✅ 完成 | 低 | 无 | 0 | 合并 4 组同名类型；数值表迁出 `src/types` |
| 2 | 身份证：材料资源 ID 化 | ✅ 完成 | 中 | 读档映射（不升版本） | 1 | `ResourceId` + `Record<SpecialResourceId, Config>` |
| 3 | 认人：人物关系 ID 化 + 弱类型收紧 | ✅ 完成 | 中 | 读档映射（不升版本） | 2 | `master` → `masterId`；枚举字段收口 |
| 4 | 瘦身：实例不抄配置 / 派生不落盘 | ✅ 完成 | 中 | 读档重刷 | 3 | `Building` 读档按 `BUILDING_CONFIGS` 重刷 |
| 5 | 动骨头：双账收敛 / `facilityRule` 统一 / ID 规范 | ✅ 全部完成（含 4d「Building 真瘦身」专项 `d8e180b`/`c172a82`） | 高 | 结构变更（不升版本） | 4 + 长局矩阵全绿 | 弟子账为权威、政务账降为政治投影 |

---

## 阶段 0 · 立旗（路线图 + 红旗守卫）

**目标**：把 Muse 的七步折进第三册体系，先给「材料引用」这类静默失败挂上报警器，不动存量。

**动作**
- 本文档入库；第三册 §七 登记四条整改欠账并指向本文。
- 红旗守卫（新建 `src/data/materialRefs.test.ts`，不迁移只校验；已落地 7 项）：
  1. 丹药 / 法器 / 符箓三类配方的 `materials[].name` 归一后必须 ∈ `SPECIAL_MATERIALS ∪ BASIC_MATERIALS`；
  2. 商店 `SHOP_ITEMS` 中材料类条目的 `materialName` 同上；
  3. 任务奖励 / 事件效果 / 探索掉落里出现的材料名同上；
  4. 别名（灵铁/矿石/符纸）不得反客为主出现在 `SPECIAL_MATERIALS` 里。

**出口**：红旗测试全绿；若扫出把已坏数据则顺手修掉；`git` 提交一笔记 `chore: roadmap + material reference guards`。

## 阶段 1 · 搬家（零存档风险，tsc 验证）

**目标**：清掉「同名类型漂移」「数值表住 types」「重名止血」三笔低风险账。

**动作**
- **1a 合并 4 组同名导出类型**（纯机械，tsc 兜全）：
  - `GameDate`：`domain/reform/types.ts:28` 改为 re-export `types/game.ts:113`；
  - `BuildingDiscipleEffect`：`data/buildings.ts:3` 删，改 import `types/building.ts:91`；
  - `DiplomacyPolicyId`：`store/worldBridge.ts:49` 删，改 import `types/politics.ts:116`；
  - `SectIdentity`：`domain/reform/types.ts:6` 改为 `Exclude<SectIdentity, 'master' | 'departed' | 'deceased'>` 的显式子集（从 `types/disciple.ts` import），值集合不再手抄。
- **1b 数值表归位**：`src/types/` 只留类型、`*Names` 名称映射、顺序表与阈值联合。把 `PERSONALITY_*_MULT/MOD`、`SectLevelRequirements*`、`BreakthroughData`、`SCHOOL_TALENT_TREES` 迁到 `src/data/`（新建 `levels.ts` / `talents.ts`）或 `domain/balance.ts`；types 只留接口。
- **1c 拆文件**：`data/buildings.ts` 614 行起的功法书体系（`BOOK_TIER_COSTS` / `INITIAL_LIBRARY_BOOKS` / `LECTURE_CONFIG`）拆到 `data/books.ts`，建筑文件只管建筑。
- **1d 止血 · 取名去重**：`generateDiscipleName` / `generateChildName` 接受已用名集合并拒绝重名；同时新增守卫测试「新增弟子不得与现存弟子同名」。
  - ⚠️ 注意：去重会改变随机流，`longRun1200.sim.test.ts` 等种子断言可能需重新校准——照上次「删死路径」的先例，记录校准结果。

**出口**：tsc 0 错；新增守卫「导出类型同名数 = 0」；`src/types` 无连续数值表（白名单为空或仅映射）；全量测试全过。

**已落地（阶段 1 完成记录）**
- 守卫：`src/domain/contractGuards.test.ts`（11 项）——同名导出只允许一处定义（`reform/types.ts` 的 `SectIdentity` 为白名单派生别名，且断言其 `Exclude` 写法）；`src/types` 不得再有 `Record<…, number>` 常量；迁出表可从 data 模块导入；建筑文件不含功法书符号；`generateDiscipleName/generateChildName` 去重与「调用点都传已用名集合」静态检查。
- 1a：`GameDate` → `types/game.ts`（reform/types 再导出）；`BuildingDiscipleEffect` → `types/building.ts`（data/buildings 删定义）；`DiplomacyPolicyId` → `types/politics.ts`（worldBridge 再导出）；`SectIdentity` → `Exclude<DiscipleSectIdentity, 'master'|'departed'|'deceased'>`。
- 1b：数值表迁至 `data/discipleGrowth.ts`（性格 4 表 + 背景/志向效果 + `BreakthroughData`）、`data/sectLevels.ts`（门槛/解锁/上限/声望增长）、`data/talents.ts`（`SCHOOL_TALENT_TREES`）、`data/tournaments.ts`（频率间隔/月份）、`data/events.ts`（`EventRarityWeights`）。
- 1c：`data/books.ts` 拆出功法书体系（书种/品阶/属性/价格/加成/初始藏书/讲经堂配置/`getRootBoneEffectiveness`），`data/buildings.ts` 只剩建筑；8 个引用文件改导入。
- 1d：`generateDiscipleName(usedNames?)` / `generateChildName(parentNames, usedNames?)` 先去重：随机重抽 100 次 → 固定顺序扫 1600 组合 → 仍占满加 `·N` 后缀；不传 usedNames 时随机流与旧行为一致。接入点：`createInitialDisciple`（第 6 参）、`createChildDisciple`（第 6 参）、`processMonthlyLineage`、事件收徒、悬赏保底弟子、`reformStore.discoverRecruits`。
- 全量回归：120 文件 / 1041 项全过；长局 3 种子未因去重偏流需要重校准。

## 阶段 2 · 身份证（材料 / 资源 ID 化）★ 收益最大

**目标**：消灭「中文名当键」这一整类静默失败。改名只改 `ResourceNames` 一处，写错 ID 编译器报错。

**范围决策**：`ResourceId` 只覆盖**可入配方/库存的材料**——基础材料 3 种（`herb` 灵草 / `iron` 玄铁 / `paper` 灵纸）+ 特殊材料 20 种。灵石、口粮、贡献等「非材料资源」保持标量字段不动，不入本阶段。

**动作**
- **2a 注册表**：新增 `src/types/resource.ts`：`ResourceId` 联合 + `MATERIAL_NAMES: Record<ResourceId, string>`；`SPECIAL_MATERIALS` 从数组改为 `Record<ResourceId, SpecialMaterialConfig>`（与 `PILL_CONFIGS` 等同构）；`BASIC_MATERIALS` 与别名表只允许出现在迁移/规整代码里。
- **2b 数据形状**：
  - 配方 `materials: { name; amount }[]` → `{ resourceId: ResourceId; amount: number }[]`（三类配方同改）；
  - 库存 `specialMaterials: Record<string, number>` → `Partial<Record<ResourceId, number>>`；统一走 `getMaterialCount(state, id)`；
  - 商店 `materialName` → `materialId: ResourceId`；任务 / 事件 / 探索掉落 / 秘境奖励同步跟进。
- **2c 规整层映射**（`mergeSavedGame`）：旧存档中文键（含灵铁/矿石/符纸别名）→ `ResourceId`，一次性写回；**不升 `formatVersion`、不拒档**；手动档 v2 旧样本落成回归夹具进 fuzz。
- **2d 守卫升级**：阶段 0 的红旗测试改查 `resourceId`；新增 grep 守卫「业务代码不得出现中文材料名作键」；`itemNaming.test.ts` 风格新增「注册表 id 集合 = 配置表 id 集合」。

**出口**：全仓业务代码无中文材料名键；旧档样本读出数量一致；配方 / 商店 / 任务引用全部编译期可查；长局与 fuzz 绿。

**已落地（阶段 2 完成记录）**
- 2a 注册表：新建 `src/types/resource.ts`——`BASIC_RESOURCE_IDS`（herb/iron/paper）、`SPECIAL_RESOURCE_IDS`（20 个）、`ResourceId` 联合、`MATERIAL_NAMES: Record<ResourceId, string>`（全仓唯一中文名表）、`MaterialAmount`（配方：可基础可特殊）/`SpecialMaterialAmount`（奖励：只特殊）、`isBasicResourceId`/`getMaterialName`。`src/data/specialMaterials.ts`：`SPECIAL_MATERIALS` 改为 `Record<SpecialResourceId, SpecialMaterialConfig>`（配置不再带 `name` 副本），删 `SPECIAL_MATERIAL_MAP`/`BASIC_MATERIALS`/`BASIC_MATERIAL_LABELS`/`getMaterialDisplayName`/`isSpecialMaterial`；贡献价 `BASIC_MATERIAL_CONTRIBUTION` 改 `Record<BasicResourceId, number>`。
- 2b 数据形状：
  - 配方（丹药 23 处 / 法器 15 / 符箓 17）`materials: { name, amount }[]` → `{ resourceId: ResourceId; amount }[]`；
  - 库存 `specialMaterials` 类型定为 `Partial<Record<SpecialResourceId, number>>`（**比路线图原案 `Record<ResourceId, number>` 更窄**：基础材料只住 `herbInventory/ironInventory/paperInventory` 标量，避免一种材料两个家）；统一读写走 `src/domain/resources.ts`（`getMaterialCount` / `withMaterial` / `withMaterials`）；
  - 商店 `materialName` → `materialId: ResourceId`（每条材料恰好一件，基础+特殊 23 件）；
  - 任务 / 事件 / 探索 / 神兽栖地 / 拍卖 / 世界生成掉落全部改 `resourceId`；`TrialReward.specialMaterials`、`EventEffect.specialMaterial`、`AuctionReward.specialMaterial` 改 `SpecialMaterialAmount`。
- 2c 规整层：新建 `src/domain/resourceMigration.ts`（**唯一允许出现旧中文名/别名的地方**）：`resolveLegacyResourceKey`（新 ID / 中文名 / 灵铁·矿石·符纸·spirit_* 旧键 → ResourceId）、`normalizeSavedSpecialMaterials`（旧档 `specialMaterials` 中文键归一为 ID，基础材料旧别名折算成标量库存增量，非数字/负数/未知键丢弃）、`normalizeBackpackMaterialItemType`（`material:寿元花` → `material:longevity_flower`）、`normalizeMaterialRewardList`（旧 `{name,amount}`/新 `{resourceId,amount}` 都收成新形状）。`mergeSavedGame` 接入四处：库存、门人背包材料条目、试炼奖励列表；不升 `formatVersion`、不拒档。
- 2d 守卫升级：`src/data/materialRefs.test.ts` 重写（6 项）——注册表 ID 集合 = `SPECIAL_MATERIALS` 键集合、中文名唯一且不混旧别名；配方 / 商店 / 任务 / 事件 / 探索改查 `resourceId`；新增 grep 守卫（中文材料名作下标/比较/`name:` 写法、`materialName` 字段残留）白名单仅 `types/resource.ts` 与 `domain/resourceMigration.ts`。新增 `src/domain/resourceMigration.test.ts`（6 项）与 `src/store/materialSaveMigration.test.ts`（4 项，旧档夹具：中文键库存/背包 `material:`/试炼奖励/幂等）。
- 全量回归：122 文件 / 1048 项全过；长局 1200 月 3 种子、fuzzPlay 6 种子、fuzzSchema 均绿（fuzz 卖材料样本的商店 id 同步为 `material:herb`）。

## 阶段 3 · 认人（人物关系 ID 化 + 弱类型收紧）

**目标**：消灭「按名找人」与重名串关系；顺带把塞进 string 的枚举收口。

**动作**
- **3a 字段换轨**：`Disciple.master/friends/daoPartner/rival/parents` → `masterId / friendIds / daoPartnerId / rivalId / parentIds`（与政务账 `mentorId / friendIds / parentCharacterIds` 命名对齐）；`~52` 处 `.master` 引用 + 展示层按 ID 取名。
- **3b 规整层映射**：旧档按名 → ID；重名取首个并记规整日志（存量歧义只此一次）；与阶段 2 共用旧档样本夹具。
- **3c 删除按名查找**：`gameStore.ts` 8018 / 8040（师徒 / 道侣）、2476（传功）、1144 / 1150（大比冠军 / 领奖）、`DisciplesPanel.tsx` 415 / 1764 等；「大比结果回填」改为结果对象直接携带 `discipleId`，不再按名反查。
- **3d 弱类型收紧**（`tsc` 替我们抓漏）：`Pill.targetRealm` → `Realm`；`unlockRequirement.sectLevel` → `SectLevel`；`DiscipleBackpackItem.itemType` → 四类物品并集；`treaty/politics.resourceId` → `ResourceId`（依赖阶段 2）。

**出口**：grep 无 `.master ===` / `name === disciple.*` 类关系比较；构造重名弟子用例，师承 / 道侣关系不串；弱类型字段全部枚举化。

**已落地（阶段 3 完成记录）**
- 3a 字段换轨：`Disciple.master/friends/daoPartner/rival/parents` → `masterId / friendIds / daoPartnerId / rivalId / parentIds`（`types/disciple.ts` 只留 ID 关系字段）。调用点全部换轨：`autoAssignMasters`（陈旧师承按 ID 判在册、徒弟数按师傅 ID 统计、道侣不结师徒按 ID）、`findHeirId`（亲传/师傅/好友全按 ID）、`getMasterDiscipleCultivationBonus`、`generateDiscipleRelationships`、`processMonthlyLineage`（道侣配对按 ID）、`processDiscipleDepartures`（衣钵继承判 `heir.masterId === dep.id`）、`discipleRelations.ts`（撮合/调解/托付全按 ID；`matchmakeEligibility` 已有道侣的拒绝文案改为「已有道侣，不可再结良缘」）、`gameStore.ts`（开局师承/好友、事件结交、招募师承好友、传功亲传判定、心愿师徒贴补与道侣同行、`sanitizeDisciples`）、`wishes.ts`（宿敌按 ID 取姓名写文案）、`DisciplesPanel.tsx`（师傅/徒弟/好友/道侣/血脉/宿怨全部按 ID 取名，对方不在宗门时显示「已不在宗门」）。
- 3b 规整层：新建 `src/domain/discipleMigration.ts`（与 `resourceMigration.ts` 同定位，唯一允许读旧字段名处）：`normalizeSavedDiscipleRelations` 把旧档姓名 → ID（新键有效用新键、旧键回落，兼容半迁移对象），重名归第一个出现者并记 `duplicateNames`，查无此人/失效 ID 丢弃并记 `unresolvedNames`，脏值/自指过滤，旧键剥离；`mergeSavedGame` 在 `normalizeDiscipleIdentities` 之前接入。不升 `formatVersion`、不拒档、幂等。
- 3c 删按名查找：政务投影 `adaptDiscipleToCharacter` 直接搬运 `masterId/friendIds`，删除 `buildDiscipleNameIndex` 与 `nameToId` 参数（`reformStore.ts` 三处调用同步去掉）；大比奖励 `applyTournamentRewards` 只按结果对象携带的 `ourChampionId / ourPodiumId` 认人，删除按 `ourChampionName / ourPodiumName` 反查兜底；`gameStore` 传功亲传判定、心愿师徒/道侣查找全部改按 ID。
- 3d 弱类型收紧：`Pill.targetRealm` → `Realm`；`unlockRequirement.sectLevel`（`types/building.ts` 两处、`types/space.ts`、`domain/buildRequirements.ts` 输入/配置）→ `SectLevel`，`SectMapPanel` 去掉对 `SectLevelOrder.indexOf` 的 `as never`。
- **与路线图原案的两处偏差（留档）**：
  1. `DiscipleBackpackItem.itemType` 未收口为四类物品并集——原材料目前以 `kind:'artifact' + itemType:'material:<id>'` 借住背包（阶段 2 规整层围绕这个约定写），要收成严格并集须先给材料一个独立的 `kind: 'material'`，属结构变更，留阶段 5；
  2. `treaty/politics.resourceId` 未改为 `ResourceId`——它实际是政务/物资口径（`spiritStones` / `herbs` / `iron` / `paper` / `food` / `materials`，且 `herbs` 与材料 `herb` 拼写都不同），与材料 `ResourceId` 不是同一命名空间；贸然套用会错。归阶段 5「双账收敛」一并统一口径。
- 守卫：`src/domain/relationIdGuards.test.ts`（6 项）——业务代码不得再访问旧关系字段（白名单仅 `discipleMigration.ts`）；`Disciple` 类型只暴露 ID 字段；`buildDiscipleNameIndex` / `nameToId` 绝迹；规整层剥离全部五个旧键；`Pill.targetRealm` 为 `Realm` 且配置值合法；`sectLevel` 为 `SectLevel` 且建造判断无 `as never`。新增 `src/domain/discipleMigration.test.ts`（7 项）与 `src/store/discipleSaveMigration.test.ts`（3 项，旧档样本含重名、已故师傅、父母，并验证同名的两位师傅修炼加成只认 ID 指向的那位）；`master.test.ts` 增重名不顶包用例。
- 顺手清一笔阶段 2 残留：`numericAudit.sim` / `longRun.sim` / `longRun1200.sim` 三个模拟脚本的「自动卖草」仍调用 `sellShopItem('material:灵草')`，阶段 2 改名为 `material:herb` 后该调用静默失败（模拟里草堆积到 1000+，少了一块预期收入）；改回 `material:herb` 后模拟真正执行卖草。数值体检 3 种子最深赤字由 -346 回到 +198 / +747 / +27（区间），长局两脚本仍全绿。
- 全量回归：125 文件 / 1065 项全过（串行）；tsc 0 错；eslint 0 条；build 通过。

## 阶段 4 · 瘦身（实例不抄配置 / 派生不落盘）

**目标**：调平衡改配置，老档立即生效；派生值不再写进存档。

**动作**
- **4a 读档重刷**（先做便宜版，不删字段）：`mergeSavedGame` 用 `BUILDING_CONFIGS[type]` 重刷 `Building` 的配置副本（`name / maxLevel / baseOutput / upgradeCosts / discipleCapacity / description / category / primaryOutput / buildCost / ...`），实例只信 `type + level`。
- **4b 派生不落盘**：`Disciple.talentDisplay` 改为展示层派生（复用 `generateTalentDisplay` 纯函数），实体与存档不再写；读档时丢弃或忽略旧值。
- **4c 停用字段期限**：`OtherSect` 旧外交字段（`baseFavorability / karmaFavorApplied / diplomaticStatus / tradeActive` 等）标 `@deprecated` 并登记移除期限，下次结构变更时在规整层剥离。
- **4d（可选，移阶段 5）**：`Building` 真正瘦身只留实例状态——等 4a 稳定、组件全走配置读取后再做。

**出口**：回归测试证明「改 `BUILDING_CONFIGS` 任一数值后读旧档立即生效」；存档不再含 `talentDisplay`；全量绿。

**已落地（阶段 4 完成记录）**
- 4a 读档重刷：新建 `src/domain/buildingConfigRefresh.ts`（`refreshBuildingFromConfig` / `getBuildingCapacityAtLevel`），`mergeSavedGame → sanitizeBuildings` 每座建筑都按当前 `BUILDING_CONFIGS[type]` 重刷配置副本（`name / maxLevel / baseOutput / upgradeCosts / discipleCapacity / description / category / primaryOutput / buildCost / minDiscipleStatus / monthlyContributionCost / unlockRequirement / discipleEffect`），配置删掉的 `discipleEffect` 也一并删除。容量按等级口径重算：居所/洞府 `getResidenceCapacityByLevel`、演武场 `getTrainingGroundCapacityByLevel`、其余 `配置容量 + (level-1)×10`（与 `upgradeBuilding` 同源，零容量建筑保持 0）。实例状态（`status / level / assignedDisciples / laborSlots / assignedLabor / managerId / managerLocked / starterBedsGranted / elderBonus / productionTargets / contributionSettings`）原样保留；未知类型原样返回不抛错。
- 4b 派生不落盘：`Disciple` 删除 `talentDisplay` 字段，`calculations.ts` 新增 `deriveTalentDisplay(disciple)`（包装 `generateTalentDisplay(hiddenTalents)`，缺 `hiddenTalents` 时返回空展示兜底）；`gameLogic` 五处创角/背景/子嗣写入全部删除；`DisciplesPanel` 改为 `selectedTalentDisplay` 现算；`sanitizeDisciples` 读档时用 `stripLegacyTalentDisplay` 剥掉旧档落盘的 `talentDisplay`。
- 4c 停用字段期限：`OtherSect` 九个旧外交字段逐个加 `@deprecated` 注释并写明「阶段 5 结构变更时移除」，登记在第三册 §七「停用字段登记」；当前业务代码已零引用（唯一驱动数值是 `favorability`）。
- 4d 留阶段 5：本次只做「读档重刷配置副本」，不物理删除 `Building` 上的配置副本字段（4d 真正瘦身等 4a 稳定、组件全走配置读取后再做）。
- 守卫/回归：`src/domain/buildingConfigRefresh.test.ts`（5 项：配置副本全换/实例状态保留、`discipleEffect` 清理、容量各口径、零容量建筑、未知类型）、`src/store/buildingSaveRefresh.test.ts`（2 项：旧档副本全换新且状态保留、临时改 `BUILDING_CONFIGS` 后读旧档立即生效）、`src/domain/derivedStateGuards.test.ts`（6 项：`Disciple` 无 `talentDisplay` 字段、grep 禁止业务代码读写 `.talentDisplay`/写 `talentDisplay:`（白名单仅 gameStore 剥离函数）、`deriveTalentDisplay` 现算且随天赋变化、旧档落盘值读档丢弃、`OtherSect` 九字段带 `@deprecated` 且业务代码零引用）。
- 全量回归：128 文件 / 1078 项全过（串行）；tsc 0 错；eslint 0 条；build 通过。

## 阶段 5 · 动骨头（立项级，收益最大风险最高）

**目标**：同一批人一账，同一建筑一套产出描述，ID 全仓有章可循。

**动作**
- **5a 双账收敛**：先立「重叠字段权威表」常量 + 守卫（姓名 / 年龄 / 身份 / 境界 / 天赋 / 师承 / 好友逐项标权威方）；再让政务账 `Character` 重叠字段改读时派生、只留政治字段（岗位 / 忠诚 / 威望 / 野心 / 履历）；同步器瘦身为「新弟子建投影 + 离宗留档案」。
- **5b `facilityRule` 统一**：先定设计结论（六字段规则与 `baseOutput` 谁唯一），再让灵石结算走同一口径。
- **5c ID 规范**：运行时 `newId(prefix)` 统一出口，组件层手拼 `Date.now()` ID（`SectMapPanel.tsx:157/252`、`gameStore.ts:5950`）清零；静态配置 ID 风格成文（事件 `D01` / 任务 `M01` 保留编号规则）；存档三版本号（手动档 v2 / gameStore persist 23 / reformStore 1）语义写进 `PROJECT.md §4.3`。

**前置**：阶段 1~4 全部完成 + 1200 月长局三出口 + century 模拟全绿。
**出口**：新增字段按权威表登记再合入；全仓无按名找关系、无 `Date.now()` ID；长局与 fuzz 绿。

### 阶段 5 立项与落地记录（2026-12-31）

按 5a / 5b / 5c / 5d 四段推进，每段一提交、单独过出口，最后统一收口文档；全程**不升 `saveFormatVersion`、不拒档**。

- **5a 双账收敛（`ae68c1d`）**
  - 新建 `src/domain/reform/characterAuthority.ts`：`CHARACTER_FIELD_AUTHORITY` 给 `Character` 除 `attributes` 外 20 个键逐项登记权威方——`id/name/birthYear/age/realm/realmStage/mentorId/friendIds/politicalBias` 归弟子账，`status/identity/roleIds/positionIds/originGroupId/parentCharacterIds/mentorPinned/knownTalents/hiddenPotential/health/attention/history` 归政务账；`CHARACTER_ATTRIBUTE_AUTHORITY` 给 9 个属性分账（天赋四项 `cultivation/physique/comprehension/craft` 归弟子，`management/teaching/loyalty/prestige/ambition` 归政务）。类型级派生 `DISCIPLE_OWNED_CHARACTER_FIELDS` / `POLITICAL_OWNED_CHARACTER_FIELDS` / `DiscipleCharacterProjection`，并提供 `projectDiscipleToCharacterFields`、`mergeCharacterFromDisciple(existing, disciple, currentYear, { syncMentor })`（`mentorId` 归弟子但 `mentorPinned` 时不覆盖）。
  - `src/domain/reform/characters.ts` 改为表驱动同步，`characters.ts` 不再手写逐字段搬运；`talentToAttributes` / `derivePoliticalBias` 等纯函数 re-export 自 `characterAuthority.ts`。
  - 守卫 `characterAuthority.test.ts`（12 项）：全键登记、逐字段漂移自愈、属性重算、政治字段保留、钉住师承不被覆盖、新弟子建档播种、离宗留档、幂等、grep 守卫 `characters.ts` 不得再直接读弟子侧字段（`masterId/friendIds/realmStage/hiddenTalents/politicalBias`）。
- **5b `facilityRule` 统一（`d0fc359`）**
  - 定案：`BUILDING_CONFIGS` 的产出/容量 + `computeMaintenance` 的月维护为唯一数值源；`FacilityRule` 只是派生视图，不跨存档持久化。
  - `src/domain/reform/facilities.ts`：新增 `standardFacilityRule(type, capacity)`；`facilityRule(f)` 缺失规则时现推兜底；`deriveFacilityRuleFromBuilding` 入参改为 `maintenance`（月维护，去掉调用方手传 `baseMaintenance` 再 `/3`），新增可选 `inputRequirements`；`createStandardFacilities` 与 `facilitiesFromBuildings` 的 `rule` 统一由它派生。
  - 守卫 `facilityRuleGuards.test.ts`（5 项）：月维护不再二次 `/3`、非零 `baseOutput` 必须进 `outputProfile`、标准设施与建筑派生设施维护费 === `computeMaintenance`、规则缺失现推兜底、grep 守卫 `facilities.ts` 无 `baseMaintenance` 与二次折算；`secondStepBuildings.test.ts` 用例同步传月维护。
- **5c ID 规范（`4104311`）**
  - `src/utils/random.ts`：`generateId` 改为私有不再导出，新增唯一出口 `newId(prefix)`（形如 `prefix:随机`）。
  - 全仓业务代码 `generateId()` 全部替换为带语义前缀的 `newId('trial' | 'contribution' | 'tournament' | 'history' | 'effect' | 'notification' | 'disciple' | 'milestone' | 'book' | 'wish' | 'sect' | 'road' | 'facility' | 'decor')`；组件层手拼的 `road:${Date.now()}`、`facility:${blueprint.id}:${Date.now()}`、`decor:${type}:${Date.now()}:${Math.random()…}` 清零；`deduced_${generateId()}` / `joined-${generateId()}` 改成 `newId('book')` / `newId('milestone')`。
  - 守卫 `idGuards.test.ts`（5 项）：`newId` 形状与唯一性、业务代码不得调 `generateId(`、`generateId` 不导出、不得用 `Date.now()` 手拼实体 ID（时间戳字段豁免）、`SectMapPanel` 无 `Date.now()`。静态配置 ID 仍保留语义编号（事件 `D01`、任务 `M01`），与运行时 `newId` 分工成文见 `PROJECT.md §4.3 / §5.2`。
- **5d 收尾骨头（`44492c6` + `b496cc6`）**
  - 旧外交字段到期：`OtherSect` 九个停用字段（`baseFavorability/karmaFavorApplied/diplomaticStatus/tradeActive/tradeFavorBonus/tradeInvestment/combatPowerAtTradeStart/truceUntilYear/lastInteractionYear`）与 `DiplomaticStatus/DiplomaticStatusNames` 从 `types/game.ts` 删除；读档 `toWorldSect` 只挑现行字段天然剥离（守卫 `derivedStateGuards.test.ts` 改写为「已移除」+ `legacySectFields.test.ts` 2 项验证顶层与 `worldState.sects` 残余字段读档剥离）。
  - 政务物资口径：`types/politics.ts` 新增 `TributeResourceId = 'herbs' | 'iron' | 'paper' | 'spiritStones' | 'food' | 'materials'`，`PrivateTributeClause.items[].resourceId`、`TemporaryAuthorization.resourceIds` 同步收紧；`tribute.ts` 新增显式材料映射 `TRIBUTE_TO_MATERIAL_ID`（`herbs→herb` 拼写差异显式登记，`spiritStones/food/materials` 不入表）；`legislation.grantAuthorization`、`gameStore.grantEmergencyAuthorization`、`LEVY_RESOURCES` / `LevyItemDraft` 全链收紧。守卫 `politicsResourceGuards.test.ts`（3 项）。
  - 弟子背包收口：`DiscipleBackpackItem` 由宽接口改为五类判别联合——`pill/artifact/talisman/beast` 各自 `itemType` 为对应字面量联合（`PillType` 等），原材料独立 `kind: 'material'` 且 `itemType: ResourceId`；不再把材料伪装成 `kind:'artifact' + 'material:<中文名>'`。
    - 读档：`resourceMigration.normalizeBackpackItems` 统一升级（旧 `artifact + material:` → `kind:'material'` + ResourceId；旧中文名/别名归一；无法识别的旧材料键按灵草兜底与旧离宗口径一致；未知/脏条目丢弃、同类合并、幂等），`gameStore.mergeSavedGame` 接入，替换旧 `normalizeBackpackMaterialItemType`。
    - 业务：`gameStore`（`giveToPrize`/`giveItemToDisciple`/`takeItemFromDisciple`/`exchangeMaterialByDisciple`）、`gameLogic.transferEquipToHeirOrWarehouse`（`backpackItem` 统一处理五类含 material）、`DisciplesPanel` 展示全部改判别联合；业务代码不再出现 `material:` 前缀判断与 `resolveLegacyResourceKey`（白名单仅 `resourceMigration.ts`）；`types/resource.ts` 新增 `isResourceId` 供 `takeItemFromDisciple` 运行时收口。
    - 守卫 `backpackItemGuards.test.ts`（7 项）：类型定义判别联合（含 `@ts-expect-error` 错配反证）、业务代码无 `material:` 前缀/旧键解析、离宗回收按 ResourceId 结算、store 兑换→取回→库存回滚闭环、仓库命中校验、材料不占 `artifact` 库存筒。

**阶段 5 偏差与欠账（留档）**
1. ~~**4d「删除 `Building` 配置副本字段」未落地，留作独立专项「Building 真瘦身」**~~ **✅ 已销账（2026-12-31「Building 真瘦身」专项完成，见下文专项记录）**：原风险记录——阶段 5d 实测一次性删除 14 个配置副本字段（`name/maxLevel/baseOutput/upgradeCosts/discipleCapacity/description/category/primaryOutput/buildCost/minDiscipleStatus/monthlyContributionCost/unlockRequirement/discipleEffect/facilityRule`）会炸出约 200 处 `TS2339/TS2353`（探针实测 237 处），故当时回退。专项采用「先迁消费层、再删字段」两段式拆解后已安全落地，14 字段全部从 `Building` 物理删除，`buildingConfigRefresh.ts` 已移除。
2. **3d 两处偏差已在 5d 收口**：`DiscipleBackpackItem.itemType` 收为判别联合（见上）；`treaty/politics.resourceId` 独立成 `TributeResourceId` + 显式映射，不再与材料 `ResourceId` 混用。
3. **阶段 5 全量回归**：134 文件 / 1113 项全过（串行）；`tsc --noEmit` 0 错；`eslint .` 0 错；`npm run build` 通过。

### 「Building 真瘦身」专项落地记录（2026-12-31，4d 欠账正式关闭）

采用两段式提交，避免一次性硬删字段的 237 处探针报错不可控：

- **6a（`d8e180b`）消费层先走配置读取（字段保留）**：新建 `src/domain/buildingLookup.ts`，统一 `getBuildingConfig` / `buildingConfig` / `buildingName` / `lookupBuildingName`（可选链重载）/ `buildingCapacity` / `getBuildingCapacityAtLevel`（居所 `level×10`、洞府 `1+(min(level,5)-1)×2`、演武场查表封顶 12、其余 `base+(level-1)×10` 且 `base<=0` 为 0）。组件、`gameStore`、`gameLogic`、`discipleAllocation`、`capacity.ts`、`reformStore` 全部改走该层；容量与岗位门槛不再信实例覆盖值（相应修正了耦合硬写容量的旧测试夹具）。守卫确认非测试源码裸读 14 个副本属性清零。
- **6b（`c172a82`）物理删字段 + 双读档剥离 + 守卫**：`Building` 接口删 14 字段；`stripLegacyBuildingCopies` 替换 `refreshBuildingFromConfig`（删除 `buildingConfigRefresh.ts` 及其测试），`sanitizeBuildings` 接入自动档 `mergeSavedGame` **并补齐手动档 `loadFromSlot`**（原槽位读档漏走 `sanitizeBuildings`，会把旧副本带回实例）；开局 `createInitialBuildings`、建造 `placeSectFacility`、升降级 `upgradeBuilding`/`downgradeBuilding` 均只写实例字段（`facilityRule` 实测 0 处业务读写，属纯死字段）。
- **6b 额外揪出的「结构类型后门」（tsc 漏报的真 bug）**：部分函数参数自声明 `discipleCapacity?: number` 可选键，实例删字段后类型仍兼容、编译不报错，运行时却静默退化——
  1. `spacePlanning.ts` `syncSpaceWithBuildings` 原写 `capacity: b.discipleCapacity ?? p.capacity`（补床后 `placement.capacity` 会卡在旧值 10），改为 `getBuildingCapacityAtLevel(b.type, ...)`；`placeFacility` 新建放置容量由 `blueprint.baseCapacity × level` 粗乘改为 `getBuildingCapacityAtLevel`（与洞府/演武场真实容量表对齐）；
  2. `reform/facilities.ts` `facilitiesFromBuildings` 岗位兜底由 `building.discipleCapacity` 改为 `laborCapacityOf(type)`；
  3. `realtimeSimulation.ts` `SimulationStateLike.buildings` 与 `MountainScene.tsx` props 清理多余的 `discipleCapacity`/`name` 可选声明。
- **守卫与验证**：新增 `src/domain/buildingSlimmingGuards.test.ts`（4 项：编译期 `Extract<keyof Building, 14键> = never`、开局/建造/升降级实例纯净断言、`stripLegacyBuildingCopies` 幂等且不改入参保留状态）；重写 `src/store/buildingSaveRefresh.test.ts`（3 项：自动档剥离与状态保留、改 `BUILDING_CONFIGS` 立即生效、`loadFromSlot` 剥离）。`tsc --noEmit` 0 错、`eslint .` 0 问题、`vitest run --no-file-parallelism` **134 文件 / 1113 项**全过（删旧 5 项、新增守卫 4 项、读档测试 +1 项，总数不变）、`npm run build` 通过（1843 模块）。

