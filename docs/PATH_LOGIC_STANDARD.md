# 物品路径与逻辑完整性检查标准（权威）

> 立规原因：前两轮玩家反馈的 bug 与上一轮的订单进度 bug，共同点是"字段/函数单看都对，但**东西没有一条走得通的路**"——订单读了一个恒为 0 的字段、材料被写进没人遍历的键、配置声明 `unlocked:true` 却从未进过开局解锁表。单看某一行代码都对，只有把"物品从哪来、存在哪、在哪个界面出现、被谁消耗、怎么回收"连成一条线，才能看见断点。本文件是寻 Bug 标准的**第二册**（第一册：`docs/BUG_HUNTING_STANDARD.md`），专门管"路径与逻辑"。每轮寻 Bug 必须与第一册一起执行。

## 一、什么算"物品路径"

每一件物品（丹药 / 法器 / 符箓 / 灵兽 / 特殊材料 / 基础材料 / 上品 / 灵石 / 食物 / 贡献……）都必须有完整的**五段路**：

| 段 | 名称 | 含义 | 落点 |
|---|---|---|---|
| ① | 来源 | 从哪来：商店 / 生产 / 任务奖励 / 随机事件 / 探索 / 拍卖 / 灵兽栖息地 / 开局赠送 | `src/data/*`、`gameStore` 授予动作 |
| ② | 地址 | 存在哪个 state 字段、出现在哪个面板：字段名、仓库面板的哪一个 Tab、`quantity` 如何读取 | `GameState`、`WarehousePanel` 等 |
| ③ | 去向 | 被什么消耗：服用 / 装备 / 赠予 / 贡献兑换 / 探索战术 / 开光 / 炼制材料 / 出售 / 任务提交 | `gameStore` 消费动作、`SHOP_ITEMS` |
| ④ | 回流 | 换装归还、离宗/死亡遗产、读档迁移时怎么回来 | `equipFromWarehouse`、`processDiscipleDepartures`、`mergeSavedGame` |
| ⑤ | 终局 | 数量归零、不出现负库存、不留 `quantity:0` 的幽灵行 | 扣减逻辑 |

**缺任何一段 = 至少有 C 类（玩家可见错误）或 D 类（死路径）缺陷。**

## 二、物品路径判定表（每项都必须成立）

| # | 必须成立 | 违反后果 | 典型实例（本轮已修） |
|---|---|---|---|
| 1 | 任何写入 `specialMaterials` 的键名都必须 ∈ `SPECIAL_RESOURCE_IDS`（`types/resource.ts` 注册表，即 `SPECIAL_MATERIALS` 的键集）；基础材料只住 `herbInventory/ironInventory/paperInventory` 标量，不进 `specialMaterials` | 仓库面板按 `MATERIAL_NAMES` / `SPECIAL_MATERIALS` 遍历，查不到 → 仓库看不见、无价格、赠不了、卖不出，却计入材料总数 | 事件给的「玄铁精 / 秘境灵晶 / 商队奇珍 / 古修遗宝 / 灵羽」（已映射为已定义 `ResourceId`） |
| 2 | 每个 `ResourceId` 在 `SHOP_ITEMS` 中有恰好一件 `materialId` 条目（基础 + 特殊共 23 件，可买可卖），且至少被一个配方引用；只做事件奖励的材料也必须能在仓库出售 | 不能卖、卖价为 0 | 同上（已映射为已定义材料） |
| 3 | 每个 `PILL` / `ARTIFACT` / `TALISMAN` 都有 `x:<type>` 成品条目与 `x_recipe:<type>` 配方条目；每个 `BEAST` 有 `beast:<type>` 条目（运行时实体 ID 一律 `newId(prefix)`） | 买不到 / 解锁不了 | —（全绿） |
| 4 | 配方 `materials[].resourceId` 必须 ∈ `RESOURCE_IDS`（`BASIC_RESOURCE_IDS ∪ SPECIAL_RESOURCE_IDS`）且在商店有售；库存读写统一走 `domain/resources.ts`（`getMaterialCount` / `withMaterial`），业务代码不得再用中文材料名当键 | 幽灵配方无法开工；中文名写错静默失败 | —（全绿） |
| 5 | 配置声明字段（`unlocked`、`sellPrice`、`contributionCost`、`materials`）必须与运行时一致；`unlocked:true` ⇔ 开局即在解锁表中 | 玩家按配置认知操作，实际不可用 | `foundation_pill / detox_pill / qi_gathering_pill / ice_talisman / ward_talisman` 写着 `unlocked:true` 却不在开局解锁表 |
| 6 | 上品（`refinedItems`）键的前缀必须等于持有物的种类（`pill:<type>` / `talisman:<type>`）；按 kind 查键时不得硬编码成另一种 kind | 永远命中不到、上品被判定为不存在 | 赠予/兑换里对符箓也查 `pill:${itemType}` |
| 7 | 界面给出的每个可选项，提交给 store 时必须完整传入（选项不能丢）；store 侧也必须能被该选项触发 | 玩家选了没反应（静默失败） | 上品符箓只列普通库存、仅剩上品时无处可用（已补） |
| 8 | 文案里承诺的去向必须有真实消费方（"前往堂口炼制"就必须有炼制逻辑消费它） | 玩家做了一步永远落空的投入 | 弟子兑换原材料→背包：全文无任何代码消费背包材料（已改为如实描述"暂存可随时取回"） |
| 9 | 一个键被写入后必须至少有一个读它/遍历它的地方；一个被展示的字段必须至少有一个写它的地方 | 死字段 / 恒空字段 | `unlocked` 历史遗留未读数轮 |
| 10 | 每次 `-1` 都有对称的 `+1` 或明确的"消耗掉"语义；装备槽覆盖必须归还旧装备 | 物品凭空增减 | 上一轮已修（`equipFromWarehouse`） |

## 三、地址（引用）路径判定表

"地址"指实体之间用 id 互相指认的地方，所有外键都必须可解析：

| 引用方 | 被引用方 | 必须成立 |
|---|---|---|
| `building.managerId` | `disciples[].id` | 若指向不存在的弟子，必须同时满足：`managerLocked === false`（否则该堂口永久锁死），且界面不得展示幽灵堂主 |
| `disciple.assignedBuilding` | `buildings[].id` | 为 null 或指向存在的建筑；不得指向居所 id（居所只走 `assignedDisciples`） |
| `disciple.managingBuilding` | `buildings[].id` | 为 null 或指向其实际担任堂主的建筑 |
| `disciple.onTrialId` | `trials[].id` | 为 null 或指向 in_progress 的试炼 |
| `disciple.assignedBuilding` ⇄ `building.assignedDisciples` | 同一事实两字段 | 任一删除实体时必须两字段一起清（且 `managerId ↔ managerLocked` 成对清） |
| `trial.assignedDiscipleId` | `disciples[].id` | 弟子离开时该试炼必须回到 `available`（普通）或移除/复位并释放探索区域锁（探索），不得留下无人在途却 `in_progress` 的试炼 |
| `disciple.masterId` | `disciples[].id` | 师父离场时徒弟的 `masterId` 必须清空（或同次月结无条件清洗；注意 `autoAssignMasters` 在无核心/长老时不得提前 return 跳过清洗） |
| `disciple.daoPartnerId` | `disciples[].id` | 配偶离场时另一方 `daoPartnerId` 必须解除，不得永久悬挂影响再婚/道侣配对 |
| `disciple.friendIds` | `disciples[].id` | 好友离场时必须从所有幸存者的 `friendIds` 数组中移除该 ID |
| `pendingEncounters[].trialId` | `trials[].id` 且在途 | 取消/结束/领队离场导致试炼失效时，关联的未处理遭遇必须同步清除，不得留下能白拿奖励、零受伤的「幽灵遭遇」 |
| `reformStore.organization.positions[].characterId` | `organization.characters` 且未离场 | 角色降层（`retired`）或逐出时，其未结束职位（`!endedAt`）必须写入 `endedAt` 结束任期 |
| `reformStore.organization.leadership.currentMasterCharacterId` | 在册未离场掌门 | 掌门不可被直接逐出（须先禅让/另立）；掌门交接时此指针与主线 `identity:'master'` 同步更新 |
| `wish.discipleId` / `order.buildingId` / `pendingEvent.targetDiscipleId` | 对应实体 | 实体消失时读取方必须有"已不在/已失效"的安全分支 |
| `space.placements[].facilityId` ⇄ `buildings[].id` | 一一对应 | 建筑与放置必须一一对应，不得有悬空放置 |

**删除实体的铁律**（2026-12-31 第四册升级）：`removeDisciple` 类动作（手动逐出 `kickDisciple` / 降层 `demoteReformCharacter` / 事件放行 / 死亡 / 叛逃 / 飞升 / 流亡重建筛选）**必须统一走唯一离场管线**（`src/domain/departure.ts`，阶段 3 落地），一次性清理：`assignedDisciples`、`managerId + managerLocked`（走 `clearManager`）、`managingBuilding`、`masterId`、`daoPartnerId`、`friendIds`、进行中试炼与区域占用、`pendingEncounters`、被关注列表、`followedDiscipleIds`，以及 `reformStore` 的在任职位任期（结束任期）与掌门指针。**只清一半就是 B 类不变式破坏**——过去只抽查「事件 D06 放行」单一路径，导致 `kickDisciple` / `demoteReformCharacter` 漏清关系与任期，必须用「全离场动作 × 全引用字段」笛卡尔积测试钉死（见第四册契约 1 与 `src/store/runtimeIntegrityGuards.test.ts`）。**掌门不可被直接逐出**（2026-12-31 定案：返回明确原因，UI 禁用并提示先禅让）。

## 四、逻辑闭环判定

1. **闭环读写**：写一个字段就必须有人读（死字段）；读一个字段就必须有人写（恒空字段）。用 grep 分别统计写入点与读取点。
2. **单一权威**：同一事实不得有两份会分叉的声明。配置 `unlocked` 与开局解锁列表是两份声明，必须由同一条测试钉死（`pathIntegrityFixes.test.ts`）。
3. **对称性**：加/减、装/卸、锁/解、进入/离开、开光/消耗——每一对都必须在同一函数族里成对出现。
4. **承诺兑现**：玩家可见文案中出现的每个动词（"前往…"、"可…"、"消耗 1 张…"）都必须找到执行它的代码。

## 五、执行手段（每轮按顺序）

1. **程序化路径探针**（首选）：写一个 vitest 遍历全部配置并把 §二 §三 判定表全部断言掉——即 `src/store/pathIntegrityFixes.test.ts` 的 7 条骨架（幽灵材料 / 商店买卖往返 / 物品五段路径 / unlocked 配置一致 / 事件删除堂主 / 上品符箓可用与不可误扣 / 事件替换不回归）。新配置、新物品、新事件一进来必须先过这套探针。
2. **对局模拟**：推进 ≥ 24 个月，每月断言：`specialMaterials` 的所有键 ∈ `SPECIAL_RESOURCE_IDS`（= `SPECIAL_MATERIALS` 键集）；弟子背包 `kind:'material'` 的 `itemType` ∈ `RESOURCE_IDS`；`refinedItems` 所有键匹配 `^(pill|talisman):` 且类型存在；所有 `building.managerId` ∈ `disciples`；`disciple.assignedBuilding` ∈ `buildings` 或 null。
3. **grep 扫描**（模板见 §六）：找 `specialMaterials` / `refinedItems` 的每一处写入、每一个硬编码前缀、每一处删弟子入口（须统一走 `domain/departure.ts`）。
4. **实机走查**：买入 → 仓库看到 → 赠送/兑换 → 使用/卖出 → 数量归零。至少抽查一条完整闭环。

## 六、grep 模板

```bash
# 1. 所有授予特殊材料的地方（resourceId 必须 ∈ SPECIAL_RESOURCE_IDS；中文名只允许在 resourceMigration.ts）
grep -rn "specialMaterial\|resourceId:" src --include=*.ts --include=*.tsx | grep -v test
grep -rn "specialMaterials\[" src/store/gameStore.ts | grep -v test

# 2. 上品/背包旧前缀硬编码（业务代码不得再出现 material: 前缀，只认 kind:'material' + ResourceId）
grep -rn '"pill:\|`pill:\|talisman:\|`talisman:\|material:' src --include=*.ts --include=*.tsx | grep -v test

# 3. 事件/任务/探索里的物品 id 与配方解锁
grep -rn "addPill\|addArtifact\|addTalisman\|addBeast\|unlockRecipe\|unlockPillRecipes\|unlockArtifactRecipes\|unlockTalismanRecipes" src/data src/store src/domain | grep -v test

# 4. 删除实体的动作是否漏清 manager/铺位引用
grep -rn "removeDisciple\|kickDisciple\|disciples.filter(" src/store/gameStore.ts | head -30

# 5. 配置声明是否被读（unlocked / sellPrice / contributionCost）
grep -rn "\.unlocked\b" src --include=*.ts --include=*.tsx | grep -v test

# 6. 背包 / 上品 / 特殊材料是否有人消费
grep -rn "backpack\|refinedItems" src --include=*.ts --include=*.tsx | grep -v test | grep -v "DisciplesPanel\|DisciplesPanel.tsx"

# 7. 文案承诺动词是否有人兑现
grep -rn "前往\|可随时\|自动\|将自动" src/components --include=*.tsx | head -40
```

## 七、分级

- **P0**：物品彻底变死物（花了资源得到完全不可用/不可卖/不可见的东西，且无任何回收路径）；幽灵引用导致堂口/试炼永久锁死。
- **P1**：幽灵材料（未定义键）、前缀错键导致查不到、配置声明与运行时不一致（`unlocked` 类）、界面可选项被丢弃（选而无感）。
- **P2**：文案承诺了不存在的去向、读档/离宗时的短暂悬空引用。

## 八、防复发

1. 每个路径类修复都必须在 `src/store/pathIntegrityFixes.test.ts` 留一条**永久断言**（不是临时探针脚本，探针写完即删）。
2. 用 §六 grep 全仓扫同模式；新增的数据表/物品/事件必须先过 §五.1 探针。
3. `PROJECT.md` §5.1 质量基线追加对应防线行。
4. 当日项目日志记录：断了哪段路、根因、修复点、回归用例名。
5. 涉及「删除/离场实体断引用链」与「在途单据/遭遇外键悬挂」的，按第四册 `docs/RUNTIME_INTEGRITY_STANDARD.md` 契约 1 补齐笛卡尔积离场矩阵测试（现行一律写永久正向 `it` 回归；`it.fails` 台账已于阶段 5 清零退役）。
