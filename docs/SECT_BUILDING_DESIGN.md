# 宗门建筑设计定稿：24 座建筑的定位、节奏、三档立绘与画位规范

> 日期：2027-01-01 · 作者：藤子（游戏设计）· 版本：v2.0（取代 v1 草案）· 状态：**已拍板并全量落地（M0 `0883c38` → M1 `6021da1` → B0 `a8aa442` → B1 `416cd54` → M2 `c03bd9a`，五批 CI 全 success）**
> 前置：`docs/SECT_BUILDING_AUDIT.md`（体检报告）、`docs/SECT_MAP_2D_PLAN.md`（2D 方案）、`docs/SECT_LIVING_MAP_PLAN.md`（阶段 12–13 活宗卷实施记录）、`docs/RUNTIME_INTEGRITY_STANDARD.md`（第四册 10 条契约，含契约 10「画位属美术」）
> 一句话总纲：**每座建筑必须回答三个问题——替玩家做什么决定、什么时候值得建/升、升级之后它自己长什么样。**
> 铁律执行状态：**设定先行**。本文档定稿前，D1–D8 涉及的玩法代码（`gameStore.ts` / `buildings.ts` / `productionOrders.ts` 等）**一行未改**。纯美术与画位校准（M1 批次，不动玩法数值、不动存档）单独列出，与玩法修订严格分批。

---

## 零、v1 → v2.0 勘误与代码实证校订（先把旧文档里的错扫干净）

v1 成稿于「去空间化 / 换画 / 活宗卷」全面实施之前或同期，残留了一批过时空间表述和未核对代码的手抄数字。以下逐条按仓库实测校订，**下文正式条款均已按右列执行，左列旧表述一律作废**：

| 位置 | v1 旧表述（作废） | v2.0 校订后的事实（代码实证） |
|---|---|---|
| 原则 / 边界 | 片区相邻加成、落位、`regions`、道路连通 | 阶段 11 已去空间化；片区只是纯 UI 分组（`src/domain/sectDistricts.ts`），画位只是展示层常量（契约 10）。本卷不涉及任何地块/道路/区域效率机制。 |
| D2 唯一化 | 「建造选址校验自动拦截」 | 已无建造选址。唯一性统一由 `src/domain/buildEligibility.ts` 的 `getBuildEligibility` 拦截：`UNIQUE_FACILITY_TYPES.has(blueprintId) \|\| blueprintId === 'cave_mansion'` 且已有同类时 `ok=false`。store 与地图/面板按钮共用此入口（契约 7）。 |
| D3 委托速度 | 「满员 Lv1 速度 = 1.0/月（道路连通）；断路易 0.5」「原运输口径不变」 | 运输倍率已在阶段 11 移除（`src/domain/integratedModifiers.ts:16` 明示）。当前订单推进处 `src/store/gameStore.ts:2381` 仍有一句旧注释「道路不通时运输效率减半」——注释错误，B0 顺手删改。`productionOrders.ts:56` 玄铁矿契描述「运输链路不通会拖慢交付」同属残留文案，B0 改为正常描述。 |
| D3 公式根因 | 「`demand` 从 `laborSlots` 改 `getBuildingCapacityAtLevel` 即可」 | 若直接改 `getBuildingCapacityAtLevel` 会**误伤升级收益**（容量 Lv1=8 → Lv2=18，同样 8 个工人占比从 1 掉到 0.44）。且 `building.laborSlots` 根本不是具名容量，而是「无名劳力岗位数」（`src/domain/laborPool.ts` `LABOR_SLOTS`：药园/灵材/灵田/灵矿 = 16，其余 0），建造后从不随升级变化。必须按 D3 正解公式改（与 `balance.ts` 同语法）。 |
| D6 开局名单 | 「开局 9 座（……）不动」混淆自带与解锁 | 实测 `createInitialBuildings()` 开局**自带 9 座**：山门、讲经堂、杂役堂、灵田、药园、灵材作坊、后勤署、藏经阁、外门居所。草创期（`founding`）`getBuildEligibility().unlocked` 为真的**可自建共 13 座**：上述 9 座 + **灵矿、内门居所、核心居所、洞府**（这 4 座也无前置 `unlockRequirement`）。 |
| D6 价格账 | 「药园 Lv2（350+450）」「洞府（长老 + 1000 贡献）」 | 药园开局已自带，无需再付 350 建造费，升 Lv2 仅 **450** 灵石。洞府 `unlockRequirement=undefined`、建造 500 灵石即可建；「1000 贡献」是入住后**长老夺府挑战**的花费（`BuildingEconomyCard.tsx` 文案），不是建造/解锁门槛。 |
| D4 落点 | 未指明统一落点，容易在 store 里改散 | 三座机制建筑全部汇聚在 `src/domain/specialBuildings.ts` 的 `mechanismBuildingLevel`（观星台/百草庐/招贤馆所有效果都经它或三个 `*Level()` 包装函数取等级），**改这一处 + 接口加 `assignedDisciples` 字段即可全员同源生效**（详见 D4）。 |
| D7 文案三处 | 「`BuildingEconomyCard` 手抄映射」 | 实测手抄短描述副本有两处：`BuildingEconomyCard.tsx` 的 `PURPOSE_BY_TYPE`（L36–44）与 `BuildingsPanel.tsx` 的 `BUILDING_PURPOSES`（L70–95）。且 `BUILDING_PURPOSES` 里仍写「灵草生产（需灵土地形）」「玄铁生产（需矿脉地形）」、`buildings.ts` 灵田/灵矿 `description` 仍写「需在地图的灵土区/矿脉区选址开垦/开凿」——全部列入 B0 清理。 |
| B0-3 死表 | 「删表（或标废弃）+ 一致性守卫」 | `src/data/sectLevels.ts` 的 `SectLevelUnlockBuildings`（内容还与真实解锁完全矛盾）与 `SectLevelUnlockFeatures` 无任何业务代码引用，**但 `src/domain/contractGuards.test.ts:115–116` 专门断言它们 `toBeDefined()`**。要删就必须同步删掉那两行存在性断言（否则测试必红）。明确直接删除，不搞「标废弃」。 |
| B0/B1 时机 | 「B0 建议 2D 换画前做完」「B1 与 2D P1 换画前后脚」 | 2D 换画与活宗卷阶段 11–13 早已完成并推送（`2439832` 等）。批次重排为 **M0（设定定稿）→ M1（纯美术画位校准）→ 掌门拍板后 B0（修错）→ B1（机制节奏）→ M2（三档立绘批量生产与接线）**。 |
| §四 活气层 | 「停用 → 荒草蛛网」「英灵数光点」「机制降档灯亮级数」 | 现有代码未实现这些逐态贴图叠加，不作为本轮承诺。本轮落地的画面语言 = **三档立绘本体变化 + 五重气象（已上线）+ 停用置灰降饱和（现有 `is-closed`）+ 灯火池/旗幡/飞鸟**。「活气图标」列入 B2 观察项，不空头许诺。 |
| 地图范围 | 只按 `SectMapPanel` 讨论画位 | 严重漏查：手机/紧凑视口首页实际走的是旧组件 `MountainScene`（见新增 **D8 双沙盘归一**），那才是「山门在路边、建筑乱贴、升级不变」的另一半案发现场！ |

---

## 一、四条设计原则

| # | 原则 | 含义 |
|---|---|---|
| 原则 1 | **一建筑一职责** | 同类不抢饭碗。玩家问「这俩有啥区别」时，一句话能答清。 |
| 原则 2 | **解锁有阶梯** | 每个阶段都有新东西想建，但不一窝蜂。同一时间段的新建筑 ≤ 2 座。 |
| 原则 3 | **驻守有代价** | 机制不是白给的。人放哪，是玩家的排班决策，不是「攒钱点满」。 |
| 原则 4 | **修错不伤筋、设定先于代码** | 公式错、唯一性错、文案错先修；会动长局数值的设计改动单列逐批验证。外观、画位与玩法判定各归各位（契约 10）。 |

---

## 二、玩法设计定案（D1–D8，已拍板并全量落地）

### D1 · 灵田：保留开局白送，重新定位为「宗门粮仓」

**结论**：灵田留在初始自带 9 座中，不删、不改成自建。与药园的分工在描述、卡片、地图上写到脸上。

**代码事实**：人口口粮的**农业岗位只由灵田提供**（`farmSlotsForLevel` = 60 + 15/级；每农工产 4 份粮、每人月耗 1 份 → Lv1 满编养活 240 人）。不送灵田 = 开局粮道断绝。灵田与药园表面重叠只是「都产灵草」：一个是**农业养人**，一个是**草业炼丹**。

**改法（B0-4）**：
1. `buildings.ts` 灵田注释与描述清理：去掉「需在地图的灵土区选址开垦」，改为「宗门粮仓。提供农业岗位 60（每级 +15），满编可养活 240 人（每级 +60），每月另产灵草 15。升级灵田 = 扩口粮承载，是人口增长的前提。」同步修正 `buildings.ts` 顶部 F4 注释为「灵田开局白送（口粮命脉）；灵矿属开局可自建（500 灵石），并非初始自带」。
2. 药园描述补锚点并去选址残留：「灵草专精（基础 12/月）。青木堂急单、百草堂药散委托的指定承接地；百草庐的前置。」（去掉灵土/药园选址类字眼）
3. 灵矿描述去选址残留并补对比：「玄铁专精（基础 12/月），比灵材作坊更专精；但灵纸只有灵材作坊能产——符堂的纸靠作坊。」（去掉「需在地图的矿脉区选址开凿」）
4. `BuildingsPanel.tsx` 的 `BUILDING_PURPOSES` 同步删掉「（需灵土地形）」「（需矿脉地形）」。

**不动数值**：灵田 15 灵草、药园 12 灵草、岗位 60+15/级全部保持。

---

### D2 · 多座与唯一性：演武场多座聚合；阵堂、英灵祠、灵兽原唯一化

**演武场 → 多座聚合（B0-2）**
- 理由：容量只有 5/8/12 人（`buildingLookup.ts` `getTrainingGroundCapacityByLevel`），是「战力训练席位」。中后期弟子数十人，单座永远排不上号。
- 落点：`src/store/gameStore.ts:3025` 目前 `currentBuildings.find(b => b.type === 'training_ground' && b.status === 'active')` 只取首座 → 改为**遍历所有 `active` 演武场**，每座按自己的等级表（`TRAINING_GROUND_LEVEL_TABLE`：Lv1 20 贡/5 经验、Lv2 18/7、Lv3 15/10）训练自己的驻守弟子。
- 边界约束：若同一弟子 id 出现在多座演武场的 `assignedDisciples` 中（旧档或异常数据），**只在第一座（按 id 稳定排序）参与训练并扣一次贡献**，不重复扣费不重复涨经验。
- 地图表现：多座演武场在地图上只画首座立绘（画位表按 `BuildingType` 寻址）；地图上标签在 `buildings.filter(b => b.type === type).length > 1` 时显示 `×N` 角标，点击后该片区的 `DistrictDetail` 列表仍可逐座管理（聚焦卡多座切换列为 B2 打磨项，不在 B0 夹带）。

**阵堂 / 英灵祠 / 灵兽原 → 加入 `UNIQUE_FACILITY_TYPES`（B0-2）**
- 落点 1：`src/types/building.ts:44` `UNIQUE_FACILITY_TYPES` 加入 `'array_hall'`、`'enshrinement_hall'`、`'spirit_beast_garden'`（现有：山门、藏经阁、通天塔、观星台、百草庐、招贤馆）。`getBuildEligibility`（`buildEligibility.ts:46`）会自动拦截新建，面板按钮与地图建造同源。
- 顺手收编一致性：`cave_mansion` 目前在 `buildEligibility.ts:46` 用 `|| blueprintId === 'cave_mansion'` 特判唯一——把它也收进 `UNIQUE_FACILITY_TYPES` 并删掉特判，行为完全等价、少一处特例。
- 落点 2（旧档多座只认首座 active）：`gameStore.ts:2466` 与 `gameStore.ts:6835` 两处 `buildings.find(b => b.type === 'enshrinement_hall')` 改为 `buildings.find(b => b.type === 'enshrinement_hall' && b.status === 'active')`（避免「第一座停用、第二座运转中却因 find 取到第一座而全祠失效」）。阵堂与灵兽原读取处同样排查 `find` 确保优先取 `active`。旧档已有第二座不拆不删，但新档无法再造，相关卡片提示「同类设施全宗仅生效一座」。

---

### D3 · F1 委托进度公式：对齐「L1 设计容量归一」语法，重校 4 张期限单

**代码实证根因（为什么旧单不是太难就是白送）**：
- 现行 `src/domain/productionOrders.ts:26–33`：
  `demand = Math.max(1, Math.ceil(building.laborSlots ?? 1))`，再 `Math.min(1, workers / demand) * levelBonus`。
- `building.laborSlots` 是**无名劳力岗位数**（`laborPool.ts`：药园/灵材/灵田/灵矿 = 16，丹堂/炼器/符堂/灵兽原 = 0），而现阶段 `assignedLabor` 恒为 0，干活的全是 `assignedDisciples`（具名弟子，容量看 `getBuildingCapacityAtLevel`）：
  - 丹堂/炼器/符堂/灵兽原 `laborSlots = 0` → `demand = 1` → **1 个弟子驻守就满速**；
  - 药园/灵材作坊 `laborSlots = 16` 而 Lv1 具名容量只有 **8**（`discipleCapacity=8`）→ 满编 8 人也只有 `8/16 = 0.5` 进度 → 青木堂急单 3 单位理论要 6 个月，期限却只有 3 个月，**必逾期**。
- 为什么不能直接换成 `getBuildingCapacityAtLevel`（v1 原案）：`getBuildingCapacityAtLevel` 对普通建筑是 `base + (level-1)*10`（药园 Lv1=8 → Lv2=18 → Lv3=28）。若用它当分母，建筑升到 Lv2 而不加人，进度比反而从 100% 掉到 44%，违背「升级不该惩罚现有工人」的全局不变量（`balance.ts` 注释原则 1）。

**定案公式（与 `src/domain/balance.ts` `computeBuildingOutput` 的 `staffFactor` 完全同一语法）**：
`orderProgressPerMonth(building)` 改为：
1. `workers = max(0, (building.assignedLabor ?? 0) + (building.assignedDisciples?.length ?? 0))`（保持现行在岗人数口径）；
2. `designCapacity = max(1, BUILDING_CONFIGS[building.type]?.discipleCapacity ?? 1)`（L1 设计容量：药园/灵材作坊 = 8，灵田/灵矿/丹堂/炼器/符堂/灵兽原 = 10）；
3. `capacity = max(designCapacity, getBuildingCapacityAtLevel(building.type, building.level))`（当前座位上限兜底不低于设计容量）；
4. `staffFactor = Math.min(workers, capacity) / designCapacity`（与 `balance.ts:166` 的 `effectiveWorkers / designCapacity` 同义）；
5. `levelBonus = 1 + max(0, building.level - 1) * 0.25`（保留现行等级加速语法）；
6. **返回 `Math.min(2, staffFactor * levelBonus)`**（月进度上限 2 单位/月，防止极端满塞高等级人力后一单秒交；0 人 = 0）。

**直觉口径**：「满编 Lv1 设计容量的人 = 每月 1 单位；升级后同样这些人只会更快（×1.25 / ×1.5），不会更慢」。玩家一眼能算。

**按规则 `requiredUnits + 1 ≤ durationMonths` 重校 10 张单（满员 Lv1 1.0/月，留 1 个月容错）**：

| 委托 | 类型 | 承接建筑 | 原（单位/月） | 新（单位/月） | 说明 |
|---|---|---|---|---|---|
| 青木堂急单（基础） | `herb-basic` | 药园 | 3 / 3 | **3 / 4** | 修必逾期单，留 1 月容错 |
| 玄铁矿契（基础） | `material-basic` | 灵材作坊 | 2 / 3 | 2 / 3（不变） | 已满足；描述删「运输链路不通会拖慢交付」，改「为行商冶炼基础玄铁，药坊铁料兼营」→ 简洁版：「为行商冶炼基础玄铁，灵材作坊即可承接。」 |
| 百草堂药散 | `herb-decoction` | 药园 | 4 / 3 | **4 / 5** | 修原公式必逾期单 |
| 云纹纸契 | `material-paper` | 灵材作坊 | 3 / 3 | **3 / 4** | 补 1 月容错 |
| 山麓粮行 | `farm-grain` | 灵田 | 3 / 3 | **3 / 4** | 补 1 月容错 |
| 百炼钢盟 | `mine-ore` | 灵矿 | 3 / 4 | 3 / 4（不变） | 已满足（注意 id 是 `mine-ore`、名称「百炼钢盟」，v1 把名称与 key 对错了行，实施按 `key` 匹配！） |
| 云溪丹阁 | `pill-order` | 丹堂 | 2 / 4 | 2 / 4（不变） | 已满足 |
| 铸剑山庄 | `forge-order` | 炼器堂 | 2 / 4 | 2 / 4（不变） | 已满足 |
| 护山符约 | `talisman-order` | 符堂 | 2 / 4 | 2 / 4（不变） | 已满足 |
| 灵兽铃契 | `beast-order` | 灵兽原 | 2 / 4 | 2 / 4（不变） | 已满足 |

- 奖励灵石/声望、材料消耗全部不变，只动期限与速度公式。
- 清理 `gameStore.ts:2381` 错误注释「道路不通时运输效率减半」，改为「订单绑定具体建筑，按在岗具名弟子与设计容量比推进；停用或逾期则失败」。
- **接单 UI 同源**：委托卡显示「预计进度 X/月 · 约 N 月交付（限 M 月）」，预计所需月数 `Math.ceil(requiredUnits / max(0.01, orderProgressPerMonth(targetBuilding)))` > `durationMonths` 时标红提示。预计函数与结算共用 `orderProgressPerMonth`，不写第二份公式（契约 7）。

---

### D4 · 三座机制建筑：驻守 1/2/3 名弟子 = 生效 1/2/3 级（单点同源改法）

**规则一句话**：`有效等级 = min(建筑等级, 在岗具名弟子数)`；0 人驻守 = 机制完全不生效（含不耗草、不推演情报）。

**定案落点（只改核心一处，下游全部自动对齐）**：
1. `src/domain/specialBuildings.ts`：
   - `MechanismBuildingLike` 接口增加可选字段 `assignedDisciples?: readonly string[]`；
   - `mechanismBuildingLevel(buildings, type)`（L23–32）内部改为：对 `status === 'active'` 的匹配建筑，取 `eff = min(floor(level), floor((building.assignedDisciples ?? []).length), 3)` 的最大值（`max` 逻辑保留以兼容旧档理论上多座机制建筑的情况；三座机制建筑本身已在 `UNIQUE_FACILITY_TYPES` 中）。
2. 自动覆盖的下游（无需逐个改逻辑，跑回归验证即可）：
   - 观星台：`observatoryRiskMultiplier`（L53）、`observatoryWarningMonths`（L60）、以及 `gameStore.ts:3406` `if (observatoryLevel(currentBuildings) > 0)` 的月度情报升档——**0 人时等级为 0，情报升档与预警一并自动关闭**。
   - 百草庐：`herbCottageMonthlyHerbs`（`HERB_COTTAGE_HERBS_PER_LEVEL = [0, 2, 4, 6]`，索引 0 已是 0 ✓）、`herbCottageBreakthroughReduction`（L113 `level <= 0` 直接返回 0 ✓）、`consumeHerbCottageHerbs`（0 级不扣草）。
   - 招贤馆：`recruitHallCandidateBonus`（L177）、悬赏费用（L181）与冲突减免（L186/215）自动按有效等级取值（核对 0 级时候选加成与减免均为 0，悬赏按钮对 0 级提示「需至少 1 名弟子驻守」）。
3. 若个别调用方传入的 `buildings` 类型被 TS 收窄为缺 `assignedDisciples` 的局部类型，扩展其元素类型为 `MechanismBuildingLike` 即可（所有 `Building` 实例自带 `assignedDisciples: string[]`）。
4. 三座配置描述（`buildings.ts` `description` 与 `discipleEffect.description`）统一补：「需弟子驻守方生效：驻守 1/2/3 名弟子，对应生效 1/2/3 级；无人驻守则不生效。」

| 驻守弟子 | 建筑 Lv3 时生效 | 观星台 | 百草庐（供草足额） | 招贤馆 |
|---|---|---|---|---|
| 0 人 | 0 级（停用效果） | 无风险减免、无预警、无情报升档 | 不耗草、减免 0% | 无候选加成/减免，不可悬赏 |
| 1 人 | 1 级 | 风险 -10% | 月耗草 2，突破失败代价 -10% | 候选 +1 |
| 2 人 | 2 级 | 风险 -20% | 月耗草 4，突破失败代价 -20% | 候选 +2 |
| 3 人 | 3 级 | 风险 -30% | 月耗草 6，突破失败代价 -30% | 候选 +3 |

三座 `discipleCapacity` 实测均为 **6**（`buildings.ts` dump 核对：观星台 6、百草庐 6、招贤馆 6），驻 1~3 人后仍有余位做常规产出，不堵死座位。

---

### D5 · 灵兽原：等级决定「灵兽经营」产出系数（每级 +25%）

- 现状：升级只加座位数（10→20→30），经营产出与等级无关。
- 代码落点：
  - `src/domain/beastEconomy.ts:27` `computeBeastGardenYield(disciples: Disciple[])` 增加可选第二参 `levelMultiplier: number = 1`（默认 1 保持现有单测签名兼容）；最终汇总 `herb` 与 `spiritStones` 乘 `levelMultiplier` 后用 `Math.round` 取整，`byType` 份数统计不变。
  - 调用处 `src/store/gameStore.ts:2443`：从 `currentBuildings` 找第一座 `type === 'spirit_beast_garden' && status === 'active'` 的建筑，取 `mul = garden ? 1 + (garden.level - 1) * 0.25 : 0`（无运转中的灵兽原则这段经营本就不应白跑；核对当前外层 `if` 包裹条件是否已判断灵兽原存在，保持原有触发条件，只把系数传入）。
- 数值：Lv1 ×1.0、Lv2 ×1.25、Lv3 ×1.5。描述补「每升 1 级，灵兽经营产出 +25%」。
- **本轮不做**：灵兽数量上限（观察项）。

---

### D6 · 节奏错峰：观星台推后一档，按真实自带/解锁名单重述节奏

| 时机 | 建筑与门槛（以 `buildings.ts` `unlockRequirement` + `getBuildEligibility` 为准） | 说明 |
|---|---|---|
| 开局自带（9 座） | 山门、讲经堂、杂役堂、灵田、药园、灵材作坊、后勤署、藏经阁、外门居所 | 不动 |
| 草创期已可自建（另 4 座） | 灵矿 500、内门居所 300、核心居所 500、洞府 500 | 实测 `founding` 解锁；内门/核心居所受弟子身份与床位约束，洞府受长老入住约束，不会开局乱建 |
| 早（第 1~2 年） | 药园 Lv2（**450** 升级费）→ 百草庐 1200；杂役堂 Lv2（400）→ 丹堂 500 → 炼器堂 800 → 符堂 600；山门 Lv2（300）→ 演武场 300 / 阵堂 800 / 灵兽原 1000 / 英灵祠 1500（另需声望 200） | 修正 v1 把药园建造费 350 重复计入、把演武场 300 写成升级费等小错；价格自带阶梯 |
| 中前 | 招贤馆 1500（`known` + 讲经堂 Lv2） | 不动 |
| **中（推后）** | **观星台 1500：`unlockRequirement.buildings` 由「藏经阁 Lv1」改为「藏经阁 Lv2」**（即 `{ sectLevel: 'known', buildings: [{ type: 'secret_library', level: 2 }] }`） | 三座机制建筑不再同期挤兑；观星台情报/预警等典籍体系成形再开 |
| 终局 | 通天塔（`sectLevel: 'eternal'`） | 不动 |

- B1-2 落点：`src/data/buildings.ts` 观星台 `unlockRequirement`（约 L505 处，`observatory` 配置块内）改 `level: 2`，并同步核对 `buildRequirements` 与 `getBuildEligibility` 测试夹具。

---

### D7 · 顺手收编的两笔小账（洞府升级费、三处文案同源）

1. **洞府升级费双写**：`src/utils/gameLogic.ts:641` `getCaveMansionUpgradeCost` 自带 `COSTS = {1:800, 2:1800, 3:3600, 4:6400}` 字典，与 `buildings.ts` `cave_mansion.upgradeCosts`（`[{spiritStones:800},{1800},{3600},{6400}]`）数值相同两处维护 → `getCaveMansionUpgradeCost` 改为读取 `BUILDING_CONFIGS.cave_mansion.upgradeCosts[currentLevel - 1]`，命中返回 `{ spiritStones: cost.spiritStones }`，无则 `null`（签名与返回结构不变）。**B0-5 落点核对**：升级主流程（`gameStore.ts:5903` 附近）已经在读 `buildingConfig(building).upgradeCosts`（普通升级），确认洞府是否也走这条主路、`getCaveMansionUpgradeCost` 还有哪些 UI 调用方，全部统一读配置后删除硬编码表。
2. **机制/职责文案三处同源（契约 9）**：
   - 配置真相源：`src/data/buildings.ts` 的 `description` 与 `discipleEffect`；
   - 手抄副本 1：`src/components/BuildingEconomyCard.tsx` `PURPOSE_BY_TYPE`（24 条一句话职责）；
   - 手抄副本 2：`src/components/BuildingsPanel.tsx` `BUILDING_PURPOSES`（24 条短描述，含「需灵土/矿脉地形」错话）。
   - **收编方案（零存档风险）**：在 `BuildingConfig` 类型（`src/types/building.ts`）新增可选短职责字段 `tagline?: string`，在 `buildings.ts` 为 24 座各写一句精炼 `tagline`（本文 §三 表的「一句话职责」直接作为 `tagline` 文案）；`BuildingEconomyCard` 与 `BuildingsPanel` 的列表/卡头短描述统一改读 `config.tagline ?? config.description`，删除两个手抄映射表。`BuildingEconomyCard` 中按等级算数值的明细行（如 `training.gain`、`lectureBonus`、`getResidenceCultivationBonus`）保留动态计算（它们本就是实时代码不是死文案），只把重复的静态说明收敛到 `discipleEffect.description`。
   - 加源码守卫：禁止 `BuildingEconomyCard.tsx` 与 `BuildingsPanel.tsx` 再出现 24 键全齐的 `Record<string, string>` 文案副本表。

**本轮不做（观察项，记录但不施工）**：施工工期（需新增存档字段）、片区相邻加成（动数值模型，且画位属美术不可反哺玩法——若未来做片区加成只能按片区归属 group 判定，与屏幕坐标无关）、灵兽数量上限、仓储硬约束、第 25 座建筑。

---

### D8 · 新增定案：双沙盘归一（根除手机端「旧图 + 9 座叠中心 + 插画错配」）

**这是本次玩家反馈「山门贴偏在路边、建筑不稳、升级只调光/没变化」的最大暗雷，实测证据如下**：
1. `src/pages/Game.tsx:509–516`：只有桌面且面板关闭时才渲染 `<SectHomeMap />`（活宗卷）；**其余所有分支**——紧凑横屏首页、手机竖屏首页、以及**任何视口只要打开面板时背景里的沙盘**——渲染的都是旧组件 `<MountainScene>`。
2. `src/components/MountainScene.tsx` 的三宗罪：
   - **底图不同**：用的是旧全景图 `/scenes/sect-panorama.jpg`，不是新空镜底图 `sect-base.webp`；旧图本身山路布局与 `sect-base.webp` 完全不同，自然「贴哪都不稳」。
   - **坐标表残缺**：`BUILDING_POSITIONS` 只写了 **15 座**（注释自称 17 座也是错的）。未写进表的 **9 座**（观星台、演武场、灵田、灵矿、药园、灵材作坊、后勤署、百草庐、招贤馆——只要建了其中任何一座）全部走回退 `{ x: 50, y: 50, scale: 1, layer: 2 }`（`MountainScene.tsx:207`），**在屏幕正中央 (50%, 50%) 叠罗汉**！
   - **插画张冠李戴且无升级形态**：用的是 `BUILDING_IMAGE_MAP`（`src/data/buildingImages.ts`）里的旧 JPG 卡面图——其中 `forge_hall`（炼器堂）配的是 `/buildings/sutra-hall.jpg`（藏经阁图）、`talisman_hall`（符堂）配的是 `/buildings/artifact-hall.jpg`（法器/炼器殿图）；没有透明立绘、没有气象层、没有三档升级。

**定案改法（纯展示层，零玩法/存档改动，随 M1 批次落地）**：
1. 在 `src/components/SectMapPanel.tsx` 新增导出组件 **`SectHomeStage({ portrait?: boolean })`**：内部直接复用 `<SectHearthCanvas interactive={false} selected={null} picked={null} onSelect={jump} onPick={jump} />`（点击任意建筑或片区印跳转「领地 → 宗门地图」），外层套居中的 **16:9 不变形 cover 容器**（用 CSS 容器查询单位 `width: max(100cqw, calc(100cqh * 16 / 9))` + `aspect-ratio: 16 / 9`，保证底图与立绘百分比对齐、不拉伸不留黑边、不拆组件内部类名）。
2. `Game.tsx`：删除 `MountainScene` 的 import 与分支，非桌面首页/抽屉背景位置统一渲染 `<SectHomeStage portrait={isPortrait} />`：
   - 紧凑横屏：`.sect-home-stage` 铺满 `inset: 0`，`HomeHud` / `QuickRail` 浮层 DOM 在其后（同级靠后绘制且自带定位）继续盖在上方，布局不动；
   - 竖屏：`.sect-home-stage.is-portrait` 精确占据旧 `.mountain-viewport-portrait` 的同一位置（`top: var(--hud-h, 84px); height: calc(38% - var(--hud-h, 84px)); min-height: 200px;`），下边界正好接 `.portrait-home`（`top: 38%`），下方要务卡片零改动；
   - 面板打开时：背景依然展示同一张活宗卷（与桌面体验一致），不再切回旧全景图。
3. **退役删除 `src/components/MountainScene.tsx`**，并在 `sectLivingMap.test.ts` 加源码守卫：`src/pages/Game.tsx` 与 `src/` 任何文件不得再 import `MountainScene`，`MountainScene.tsx` 文件不存在。
4. **保留不动的部分**：`src/data/buildingImages.ts` 的 `getBuildingImage` / `BUILDING_IMAGE_MAP` 仍被 `BuildingsPanel.tsx` 的建筑卡片缩略图使用（L52/147/737），**本轮保留不删**；`public/buildings/*.jpg`（18MB）也保留，避免误伤卡片头像。`src/index.css` 里仅供旧组件使用的 `.mountain-viewport` 样式段成为无引用死样式，暂留不删（零风险），记入后续清理观察项。
5. 清理 `Game.tsx` 中因移除 `MountainScene` 而不再使用的局部变量（如 `buildings` 若不再被该文件其它位置使用——先 grep `Game.tsx` 内 `buildings` 的其它用途，仍被别处使用则保留，只清未用解构）。`eslint` 零告警作为验收硬门槛。

---

## 三、24 座建筑定位总表（一句话职责 = 拟写入 `tagline` 的统一文案）

### 山门迎客（4）· 片区印「门」

| 建筑 | `tagline`（一句话职责） | 玩家决策点 | 本轮处置 |
|---|---|---|---|
| 山门 | 宗门门面与防御中枢：月产声望 +2，满员每级 +5% 防御 | 派多少弟子守门、何时升门面 | 不动数值；画位移入广场主位 + 三档首批样板 |
| 招贤馆 | 张榜纳贤：驻守弟子激活访才加成与冲突减免，可年悬赏 | 为「人」花大钱还是扩产线 | D4 驻守门槛（B1） |
| 英灵祠 | 供奉英灵：每位英灵月产声望与全宗修炼庇佑，位次随等级扩 | 谁配入祠、何时扩位次 | 唯一化（B0）+ 两处 `find` 筛 active |
| 阵堂 | 护山大阵：全宗防御加成与每月声望 | 防御短板时补阵法 | 唯一化（B0） |

### 文教问道（5）· 片区印「文」

| 建筑 | `tagline`（一句话职责） | 玩家决策点 | 本轮处置 |
|---|---|---|---|
| 讲经堂 | 讲经授业：驻守弟子修炼加速（需耗贡献维持） | 哪批弟子脱产听课 | 不动 |
| 藏经阁 | 功法战技书库：学书修艺、金丹推演反哺贡献 | 学什么、给谁学 | 不动 |
| 观星台 | 观星测运：驻守弟子换取风险减免、天灾预警与每月情报推演 | 派人守台换「预知」 | D4 驻守 + D6 解锁推后（藏经阁 Lv2） |
| 演武场 | 演武强体：驻守弟子耗贡献换战力经验（可建多座扩席） | 谁脱产练武、建几座扩席 | 多座聚合（D2） |
| 通天塔 | 飞升试炼：巅峰战力弟子叩问仙途的终局试炼之地 | 终局目标冲刺 | 不动（maxLevel=1，立绘恒定 1 档） |

### 丹器工坊（5）· 片区印「器」

| 建筑 | `tagline`（一句话职责） | 玩家决策点 | 本轮处置 |
|---|---|---|---|
| 丹堂 | 开炉炼丹：耗灵草与贡献炼制丹药，承接炼丹委托 | 丹药分配与灵草预算 | F1 委托公式（B0） |
| 炼器堂 | 锻造法器：耗玄铁与贡献炼器，承接炼器委托 | 法器给谁穿 | F1 委托公式（B0） |
| 符堂 | 绘制符箓：耗灵纸与贡献制符，承接符箓委托 | 符纸库存与出售 | F1 委托公式（B0） |
| 灵材作坊 | 铁纸双产：月产玄铁与灵纸，符堂纸料唯一来源 | 前期材料基石配比 | F1 委托公式（B0） |
| 灵矿 | 专采玄铁：月产玄铁，炼器线扩产的原料后盾 | 何时扩采铁矿 | 描述去选址（B0-4） |

### 灵植牧养（4）· 片区印「灵」

| 建筑 | `tagline`（一句话职责） | 玩家决策点 | 本轮处置 |
|---|---|---|---|
| 灵田 | 宗门粮仓：提供农业岗位养全宗口粮，兼产灵草 | 人口增长时同步升田 | D1 文案（B0）+ 田畔小景立绘与三档样板 |
| 药园 | 灵草专精：月产灵草，炼丹急单指定承接与百草庐前置 | 灵草缺口第一扩产位 | 描述去选址 + F1 委托（B0） |
| 灵兽原 | 灵兽栖养：养育灵兽、灵契相伴，等级提升灵兽经营产出 | 养几头兽、投多少草 | 唯一化（B0）+ D5 系数（B1） |
| 百草庐 | 熬药护脉：驻守耗草炼护脉汤，降低突破失败代价 | 突破季前囤草派人 | D4 驻守门槛（B1） |

### 居所生活（6）· 片区印「居」

| 建筑 | `tagline`（一句话职责） | 玩家决策点 | 本轮处置 |
|---|---|---|---|
| 外门居所 | 外门弟子住处：扩床位、提供基础修炼加成 | 何时扩床 | 不动数值 |
| 内门居所 | 内门弟子住处：扩床位、较高修炼加成 | 内门人口承载 | 不动数值 |
| 核心居所 | 核心弟子住处：扩床位、高修炼加成 | 核心班底待遇 | 不动数值 |
| 洞府 | 长老专属仙窟：高修炼加成、可挑战夺府 | 哪位长老配住 | 升级费收编（D7） |
| 杂役堂 | 灵石基本盘：大量凡俗杂役岗位与稳定月钱，丹堂前置 | 人海与精工转型 | 不动数值 |
| 后勤署 | 后勤中枢：杂役岗位与灵石补贴，调度余料 | 前期余料变现 | 不动数值 |

> 数量核对：4 + 5 + 5 + 4 + 6 = 24 ✓，片区归属与 `src/domain/sectDistricts.ts` 完全一致（灵矿入丹器工坊、阵堂/英灵祠入山门迎客、演武场入文教问道）。

---

## 四、外观三档立绘设定（升级变房子本体，不只调光）

### 4.1 分档规则（24 座精确区间表）

设 `maxLevel = BUILDING_CONFIGS[type].maxLevel`，`level = building.level`（≥1 整数）。纯函数 `buildingSpriteTier(maxLevel, level)` 返回 `1 | 2 | 3`：

- `maxLevel === 1`：恒返回 `1`（仅通天塔，无升级）；
- `maxLevel > 10`（居所无硬顶，当前 `maxLevel=999`，`upgradeCosts` 只预置前 2 档、其后按公式递增）：按固定门槛 **Lv1–3 → 1，Lv4–7 → 2，Lv8 及以上 → 3**；
- 其余（`3 ≤ maxLevel ≤ 10`）：`tier = min(3, max(1, ceil(level / maxLevel * 3)))`。

按此规则逐座展开（写测试时直接断言这张表）：

| 档位区间类型 | 适用建筑（括号内 `maxLevel`） | T1 等级 | T2 等级 | T3 等级 |
|---|---|---|---|---|
| 3 级建筑（每升一级换一相） | 讲经堂(3)、丹堂(3)、炼器堂(3)、符堂(3)、阵堂(3)、灵兽原(3)、演武场(3)、英灵祠(3)、观星台(3)、百草庐(3)、招贤馆(3) —— **11 座** | Lv1 | Lv2 | Lv3 |
| 4 级建筑 | 藏经阁(4) —— **1 座** | Lv1 | Lv2 | Lv3–4（`ceil(3/4×3)=3`，第 3 级进 T3） |
| 5 级建筑 | 灵田(5)、灵矿(5)、洞府(5)、药园(5)、灵材作坊(5)、后勤署(5) —— **6 座** | Lv1 | Lv2–3 | Lv4–5 |
| 10 级建筑 | 山门(10)、杂役堂(10) —— **2 座** | Lv1–3 | Lv4–6 | Lv7–10 |
| 999 级建筑（无硬顶居所） | 外门居所(999)、内门居所(999)、核心居所(999) —— **3 座** | Lv1–3 | Lv4–7 | Lv8+ |
| 1 级建筑（不分档） | 通天塔(1) —— **1 座** | 恒 Lv1 | — | — |

合计：11 + 1 + 6 + 2 + 3 + 1 = **24 座** ✓。

### 4.2 T1 / T2 / T3 视觉规范（同一座房子长大，而不是换一座陌生房子）

**不变量（图生图提示词必须强约束）**：与 T1 保持**相同微俯 3/4 视角（约 30° 俯视）、相同主轴朝向、相同主梁架/牌楼/台基身份特征、相同接地中心**。T2/T3 的外接框高度与 T1 偏差控制在 ±8% 以内（防止升级后突然窜高挡住后邻建筑），横向允许因配殿/副炉外扩增加约 5%~18%，但画布锚点重算后脚底位置一丝不动。

| 档位 | 定位 | 建筑本体变化 | 光色与陈设 |
|---|---|---|---|
| **T1 · 初筑** | 立足粗成 | 素面灰瓦 / 原木梁柱 / 夯土或粗石台基；主体单间/单殿/单座牌坊，结构完整但简朴 | 1~2 盏小灯或不点灯，无多余幡旗 |
| **T2 · 扩建** | 自成院落 | 主体屋顶制式不变，加**副檐、左右配房/副殿、连廊**（工坊加副炉/副烟囱，仓署加副仓，居所加耳房）；石阶与台基包边规整，增加华表/石狮/木栏等配角 | 灯笼成对增至 4~6 盏（暖黄），门柱加红绸或彩绘梁枋 |
| **T3 · 鼎盛** | 仙家气象 | 台基升级**汉白玉栏杆 / 雕花丹陛**，屋脊加鸱吻金饰，彩绘铺陈饱满；按下方「三系色彩路线」升级屋顶与专属陈设 | 灯笼成排、绣金幡旗、铜铃；灵气类点缀克制（一泓灵泉、一缕丹烟），**严禁大面积发光地皮** |

**T3 三系色彩路线（拒绝全宗一片土豪金）**：
1. **皇家金琉璃系（极少而尊贵）**：仅**山门 `mountain_gate`** 一座用「金琉璃瓦 + 青绿剪边 + 朱红金柱 + 白玉丹陛」（打样已验证，效果极佳）。通天塔本身已是高层琉璃塔且只 1 档，不参与。
2. **青绿琉璃系（文教与工坊主流）**：讲经堂、藏经阁、丹堂、炼器堂、符堂、阵堂、招贤馆、英灵祠、内门居所、核心居所等殿堂楼阁，T3 用**青绿琉璃瓦 + 鎏金勾檐 + 白玉栏杆 + 暖红灯笼**（与灵田 T3 打样的青绿琉璃同款色系，清贵不俗）。
3. **竹木灵栖系（田园、小景与山居）**：灵田、药园、灵兽原、灵矿、百草庐、洞府、外门居所、杂役堂、后勤署、材料作坊等，T3 不强换金顶，走**灵木仙藤绕梁、白玉栏石基、成串暖灯、器物丰盈**（灵田多一座白玉灵泉亭、灵兽原仙鹿灵鹤成群、药园玉架灵草繁茂、洞府灵玉嵌壁）的自然华贵路线。灵田打样已证明这条路线同样「一眼大升级」。

### 4.3 小景类与灵田的三档形态（不铺假草地、不盖假稻田）

底图 `sect-base.webp` 本身画有非常精致的空台基、夯土院坝、石栏、篱笆稻田、溪流石桥与草地。**美术总哲学：地皮归底图，立绘只放构筑物与活物。**
- 整片草地/稻田贴图叠上去会像荧光绿毯或水渍，一律禁止。
- 药园 `herb_garden`：不画地面圆盘，立绘只画**竹木药架 + 竹伞药篓 + 仙草花丛**组合小景，直接站在底图草地上。三档：T1 一组小药架+药篓；T2 两组药架加竹棚与更多灵草盆；T3 白玉药架 + 三层小药亭 + 灵草花簇繁茂（同锚点标准化，允许无底盘）。
- 灵兽原 `spirit_beast_garden`：不画牧场底盘，立绘只画**仙鹤、灵鹿、灵狐等灵兽 + 一小段转角木栅栏/饲草槽**小景。三档按数量与精兽品种递进：T1 一鹿一鹤小群 + 短栅栏；T2 三只灵兽 + 带顶棚饲草槽；T3 灵鹿群 + 双鹤 + 白玉石饲灵台（同样小体量，不圈地皮）。
- 灵田 `spirit_farm`：**认领底图右下原生篱笆稻田**作为田地本体（田垄纹理、透视、土色 100% 原生），灵田自己的立绘是「**田畔农事小景**」，立在桥头与田块交汇的田头土坪上（打样落位 `(76.11, 84.89)`，三面环田、面朝木拱桥，不压田垄内场）：
  - T1（Lv1）：水车茅屋小景（打样已完成）；
  - T2（Lv2–3）：青瓦农舍 + 储粮谷仓 + 木水车（打样已完成）；
  - T3（Lv4–5）：青绿琉璃飞檐小楼 + 精铜水车 + 白玉灵泉方亭（打样已完成）。
  - 额外表现：灵田稻田上方的「稻浪灵光」用 CSS 半透明暖金径向渐变层叠在田块区域（透明度随档位 0.05 / 0.10 / 0.16），**只加淡光不换假田**。因灵田已产出完整三档田畔小景，它走通用立绘组件，**不需要 `nativeFarm` 特殊渲染分支、不破坏 24 张立绘资产完整性测试**。

### 4.4 图生图生产与标准化工艺规范（防跑偏、防悬浮、防重心歪）

1. **生产工具与方式**：使用内置 `ImageGen` 的图生图（`images` 参考 + `background: "transparent"`）。T2 以该建筑 `sprites-raw/{type}.png`（或已清洗的 T1 原图）为图 1；T3 以 **T2 成品原图**为图 1（链式参考，保证「同一座房子」连续性优于直接跨两档跳变——山门打样中 T3 也以同一主参考可成，批量时统一链式 T1→T2→T3 或 T1 双参考取稳定者，批量前先小样 3 座验证一致性再全跑）。
2. **统一 Prompt 骨架（T2/T3 模板）**：
   > 以图 1 为基准做「同一座{建筑名}的{扩建 / 鼎盛}升级版」，严格保持相同的微俯 3/4 视角（约 30° 俯视）、水墨青绿淡彩画风、主建筑屋顶制式与主轴朝向不变。变化：{按 4.2 该档视觉规范与本系色彩路线填入具体加建内容}。严格要求：建筑本身升级，不要换一座不同造型的房子；外接高度与图 1 相近（不超过 1.1 倍），底座重心居中；除建筑自带台基/极小接地薄影外，绝对不要地面圆盘、不要大片草地广场、不要大片背景；纯透明背景（alpha 通道），无文字、无水印。
3. **透明图虚惊与清洗铁律**（已实测踩坑）：
   - `ImageGen` 返回的透明 PNG 实际是 **1920×1920**（或 **2048×2048**）RGBA，透明像素里常残留未乘 alpha 的青色 RGB（如 `(0,255,255, alpha≈3)`）。直接看图工具会把透明像素 RGB 显示成亮青色，**判断透明度必须查 alpha 通道并 alpha_composite 到实色底上看**，切勿误判重画。
   - 清洗流程（`sprite_tiers.py` 已固化为标准实现）：
     ① 外框清零（殿宇类 2.5%，场院小景类 6%）去贴边噪点；
     ② alpha 曲线 `<90` 归零、`>212` 全实、中间线性拉伸（专治半透明青雾残边）；
     ③ 4x 降采样掩膜 BFS 连通块过滤：清掉面积不足主连通块 2% 的孤立墨点/飘带；
     ④ 高斯 0.7px 柔化 alpha 硬锯齿；
     ⑤ 校色统一配方（与 T1 `build_sprites.py` 完全一致）：`sat=0.80, bright=1.06, contrast=0.94`，叠加暖青 `(214, 220, 206)` 8% 调和，B 通道微调 `×0.93` 去冷青边。
4. **同族同尺标准化（关键，防「升级乱跳」与「立绘压扁」）**：
   - **顶边与底边双裁**：不能只裁底边透明区！必须分别找「实心像素达标的首行 `top_y` 与末行 `bottom_y`」裁切（底行阈值：抽样宽 ≥1.2% 的像素 `alpha > 140`），否则透明顶边留白会把矮房子拉高、高房子压扁。
   - 真接地线 = `bottom_y + 5px`，水平锚 `groundCenter` = 底部 20% 基座带（`alpha > 150`）的加权重心。
   - **同族共用 T1 比例尺**：`scale = 1100 / T1_crop_h`，同族三档都乘同一个 `scale`（T2/T3 真实高度差自然体现为 nh 的 ±几个百分点），再各自按 `cx_ground` 对齐到共同画布横向 50%、接地线放在共同画布 `canvas_h - 5` 高度处（`groundBottomRatio ≈ 0.996`）。共同画布宽取三档所需最大宽度。
   - **浏览器叠放口径**：标准化后立绘 `left/top` 就是接地中心/接地线，`CSS transform: translate(-50%, -100%)` 把画布底边贴在 `top` 上（0.4% 内微小差可忽略）。
   - **废除 `--grow` 微调缩放**：现有 `SectMapPanel.tsx:179` 按等级乘 `0.9~1.08` 缩放贴图会导致 T1 先缩小 10%、换档又放大跳变。改用三档立绘后 **`--grow` 恒为 1**，大小变化完全交给立绘本体，锚点零漂移。
5. **资产命名、体积预算与防裂图回退**：
   - T1 沿用现有路径 `/maps/buildings/${type}.webp`（零迁移成本，虚位/测试兼容）；T2/T3 命名 `/maps/buildings/${type}_t2.webp` 与 `${type}_t3.webp`。
   - 导出规格：画布宽统一缩至 **420px**（高按比例，最大 774px），WebP `quality=82, method=6`（若单张超 115KB 自动降 quality 重导）。M2 全量量产后实测 24 张 T1 + 46 张 T2/T3 共 **1.99MB**（含 `plot-empty.webp` 合计约 2.05MB），单张 19–68KB，全部低于测试红线（单张 `<120KB`、合计 `<2.4MB`）。
   - 同族三档文件像素宽高必须**逐字节一致**（测试用 WebP VP8X 头解析宽高断言相等，机器保证对齐）。
   - 组件选图函数 `resolveBuildingSpriteSrc(type, level, maxLevel)`：
     - `tier = buildingSpriteTier(maxLevel, level)`；
     - 若 `type ∈ BUILDING_TIER_READY`（已备齐 T1/T2/T3 资产的建筑集合），返回对应档 URL；
     - 否则统一回退 T1 URL（`BUILDING_SPRITE_SRC(type, 1)`），保护未备齐资产或 maxLevel=1 的建筑**绝不裂图**。
     - M2 完成后 `BUILDING_TIER_READY` 含除通天塔外的 **23 座**可升级建筑；通天塔 `maxLevel=1` 恒走 T1。

### 4.5 升级换档的动效反馈（「脱胎换骨」而非只变光）

- 当某建筑 `tier` 发生跨档变化（如 Lv3→Lv4 山门 T1→T2、药园 Lv2 升 Lv3 不跨档则仍播等级微光）时，前端除了现有的新建「落地生根」动效外，给立绘按钮加一个一次性的「**焕然一新**」类名（如 `is-tier-up`，播 0.9s 暖金一闪 + 轻微回弹缩放 `1 → 1.06 → 1`，以底边中点为 `transform-origin` 保证接地不动）。
- 实现方式（纯展示层）：`SectMapPanel.tsx` 用 `useRef` 记录各建筑类型上一帧的 `tier`，本次渲染检测到某 `type` 的 `tier` 变大时，将其 `type` 加入本地 state 集合 `tierUpTypes`，`setTimeout` 900ms 后移除（与现有 `newTypes` 的写法完全同构，不落库、不进 store）。这条可与 M2 或 B1 一并做（M1 先把 `grow=1` 与两族三档跑通，换档动效顺手加在 M1 成本极低，列入 M1 交付项）。

---

## 五、画位与地表表现终稿设定（治「贴不稳、压路、悬空」）

### 5.1 画位三铁律（以后每次调位置或换底图都必须照此校验）

1. **底座椭圆必须落在原生台坪内场，且 16 个周界点不踩任何路/阶/栏杆地脚/河道/田垄禁区**。
   - 底座椭圆定义：横向半宽 `ew = width × baseRatio / 2`（殿宇默认 `baseRatio=0.62`，通天塔 0.44，观星台 0.55，小景类 0.68~0.72，演武场 0.80），纵向半径 `eh = ew × 0.28`（**按底座宽度算透视深度，严禁按立绘总高度算**——通天塔就是靠这条从「越界」变稳的）。
2. **高建筑往后放（小 `top`），矮场院往前放（大 `top`）**。遮挡按立绘真实 alpha 栅格（40×40 采样，`alpha>95`）计算：后方建筑被前方建筑遮挡的面积占自身比例**不得超过 22%**（目标压到 15% 以内；山门牌楼高大，绝不许放在低矮场院正前方）。
3. **水平居中必须对齐「地基重心」，不能对齐外接框几何中心**（立绘若左右配房不对称，外接框居中会让主殿歪到一边；统一按底部 20% 基座带加权重心对齐 `left`）。

### 5.2 本次「贴不稳」的另一组根因复盘（已写进契约第四册反例库）

- 旧画位手排靠目测（旧山门 `(32.5, 95.5)` 踩在左下神道与石板广场交界），且**辅助校验脚本里的禁区多边形整体偏移了 2%~4%**（把广场前右栏杆的柱帽顶当成了地脚线，整体北移 2.5 格，把真实内场前沿错划成禁区，逼得优化器把建筑往广场后缘挤）。
- 解法：本次改为**先出「禁区红框叠底图」肉眼核对每一条多边形确实压在路/阶/栏杆地脚上，再跑求解**，并在 2% / 1% 细网格实测图上读数（不再沿用旧偏移坐标）。禁区与画位校验统一用**同一份唯一禁区表**（修复此前 `norm_check.py` 与 `layout_lib.py` 各持一份列表副本、子模块引用不同步导致校验口径混杂的问题）。

### 5.3 终版 24 座画位表（`src/components/sectBuildingSlots.ts` 唯一事实源）

坐标口径：`left` = 接地中心横坐标百分比（0~100），`top` = 接地线纵坐标百分比（0~100），`width` = 立绘宽占底图宽百分比。已通过统一禁区 16 点零命中、安全区内零越界、两两 alpha 遮挡 <22% 的机器校验与全彩叠图目检。

| 建筑（type） | 片区 `district` | `left` | `top` | `width` | 落位说明 |
|---|---|---|---|---|---|
| `skyscraper_tower` | scholar | 52.49 | 22.30 | 8.7 | 峰顶原生圆台正中（塔身向上升腾） |
| `observatory` | scholar | 37.83 | 40.21 | 4.4 | 登山主石道 1% 实测的转角石台正中，避两侧望柱与梯面 |
| `secret_library` | scholar | 31.21 | 49.26 | 5.7 | 左大台坪右后内场（高处藏经阁） |
| `lecture_hall` | scholar | 26.07 | 50.57 | 7.6 | 左大台坪左前内场（讲经堂，远离旧台坪外石壁位置） |
| `core_residence` | living | 69.14 | 53.11 | 5.4 | 右后小院台 R2 内场 |
| `inner_residence` | living | 66.34 | 59.26 | 5.8 | 右大院台 R1 右后内场 |
| `outer_residence` | living | 62.57 | 60.71 | 6.0 | 右大院台 R1 左前内场（与内门居所前后错列） |
| `training_ground` | scholar | 32.8 | 61.26 | 6.5 | 左台坪悬崖下方自带的原生小圆草石台 |
| `cave_mansion` | living | 88.4 | 61.66 | 5.7 | 右侧古松主干右侧山崖石根下（背靠岩壁如石窟，不占院坪） |
| `logistics_hall` | living | 66.77 | 67.34 | 5.3 | R1 前下方外院杂务坡地右侧（后勤仓） |
| `servant_hall` | living | 60.93 | 67.5 | 5.3 | R1 前下方外院杂务坡地左侧（与后勤署拉开 5.8% 横距） |
| `array_hall` | gate | 44.0 | 71.8 | 4.8 | 中央广场左后内场（护山阵坛，与山门错开 5.8% 横距） |
| `spirit_beast_garden` | nature | 70 | 72.4 | 4.6 | 溪左岸药园东侧草窝（灵兽小景，不圈地盘；w 4.6 对邻舍遮挡 <0.5%） |
| `herb_cottage` | nature | 91.17 | 72.17 | 5.9 | 右下竹林空地（百草庐） |
| **`mountain_gate`** | **gate** | **49.8** | **72.4** | **8.4** | **中央大广场内场中轴偏后：背靠北栏、面朝主神道大院（彻底告别路边旧位）** |
| `recruit_hall` | gate | 53.8 | 74.2 | 6.0 | 中央广场右前内场（山门右前配馆） |
| `talisman_hall` | craft | 14.07 | 75.8 | 5.6 | 左下炉台区左后夯土坪（符堂） |
| `pill_hall` | craft | 22.21 | 75.83 | 7.0 | 左下炉台区北缘内场（丹堂，借烟炉火气而不压大鼎） |
| `herb_garden` | nature | 65.49 | 76.37 | 5.4 | 溪左岸草坡下段药圃小景（与白鹤灵鹿群成组不挤） |
| `spirit_mine` | craft | 9.21 | 77.21 | 6.8 | 左侧山岩壁根（灵矿洞口依山脚） |
| `enshrinement_hall` | gate | 45.2 | 78.4 | 6.0 | 中央广场左前内场（英灵祠，山门左前配祠，避开主石阶口） |
| `material_workshop` | craft | 29.04 | 81.91 | 6.1 | 炉台区东侧夯土坪（灵材作坊，避开石堰水渠与神道） |
| `forge_hall` | craft | 20.69 | 82.83 | 5.7 | 炉台区两烟炉间偏下平地（炼器堂，避开石堰） |
| `spirit_farm` | nature | 76.11 | 84.89 | 7.0 | 原生稻田西北田头土坪：田畔水车小景，左朝木拱桥、三面环原生田垄 |

**广场格局总览（治「山门在路边」）**：中央大黄土广场形成「山门居中靠后（`49.8, 72.4`），左后阵坛（`44.0, 71.8`）、左前英灵祠（`45.2, 78.4`）、右前招贤馆（`53.8, 74.2`）拱卫」的殿庭格局，山门前方 `y≈75~79` 留出完整迎宾广场空地，左前宽石阶入口畅通无阻。

### 5.4 片区印锚点与旗幡（`src/components/sectBaseMapLayout.ts`）

5 枚片区印已自动避让所有立绘 alpha 栅格与其上方旗幡点（旗幡在 `anchor.top - 5.4%` 处，同步校验无碰撞）：

| 片区 `district` | 印章字 | `left` | `top` | 位置说明 |
|---|---|---|---|---|
| `gate` | 门 | 42.7 | 86.0 | 主神道大石阶左侧石板广场空地（不压建筑） |
| `scholar` | 文 | 21.9 | 40.3 | 左台坪左上方松云空域（避开讲经堂屋顶与树冠） |
| `craft` | 器 | 16.9 | 66.5 | 炉台区上方松林坡空地 |
| `nature` | 灵 | 85.0 | 92.5 | 稻田东侧竹林外空地 |
| `living` | 居 | 63.5 | 49.5 | R2 左上方竹林坡空地 |

### 5.5 层叠与虚位的小修正（随 M1 纯展示层一并落地）

- `src/index.css` 当前 `.sect-slot-layer.is-ghost { z-index: 1 }` 与 `.is-built { z-index: 2 }` 各自创建了独立层叠上下文，导致**所有已建建筑无条件盖住所有虚位台基**（哪怕虚位在前景、已建在远景）。改为让两层 `z-index: auto`（不形成独立层叠上下文），各按钮自身的 `zIndex: Math.round(slot.top)` 直接跨层比大小，实现「近处压远处」的真实透视。按钮 `slotBox` 已设置 `zIndex`（`SectMapPanel.tsx:63`），只改 CSS 两行即可生效。
- 虚位台基 `plot-empty.webp` 维持阶段 12 现样与 `<img width: 62%>` 样式不动；已建立绘 `width` 采用新表 `width`（`observatory` 为 `4.4%`，满足测试 `width >= 4 && width <= 24` 的现有守卫）。

---

## 六、实施路线、改动边界与验收（逐批独立验证 + 独立提交推送 + CI）

### M0 · 设定定稿（本批次，纯文档）
- 文件：仅 `docs/SECT_BUILDING_DESIGN.md`（本文件 v2.0）。
- 验证：无需跑代码构建（纯 md），精确 `git add docs/SECT_BUILDING_DESIGN.md` 提交推送，确认 CI 绿。**玩法代码零改动。**

### M1 · 纯展示层美术与画位校准（不改任何玩法数值/存档/配置门槛；与玩法 B0/B1 解耦）
- 美术资产：`public/maps/buildings/` 替换为标准化 T1 立绘（其中灵田为田畔水车小景、药园与灵兽原为无底盘小景），新增 `mountain_gate_t2/t3.webp` 与 `spirit_farm_t2/t3.webp` 4 张三档立绘（`plot-empty.webp` 不动）。
- 展示层代码与样式（仅限以下文件）：
  - `src/components/sectBuildingSlots.ts`：终版 24 画位、`BUILDING_SPRITE_SRC(type, tier=1)`、`buildingSpriteTier`、`BUILDING_TIER_READY`、`resolveBuildingSpriteSrc`；
  - `src/components/sectBaseMapLayout.ts`：5 枚 `DISTRICT_ANCHORS`；
  - `src/components/SectMapPanel.tsx`：已建立绘改走 `resolveBuildingSpriteSrc`、`--grow` 恒 1、三档跨档「焕然一新」轻动效、新增导出 `SectHomeStage`；
  - `src/pages/Game.tsx`：移除 `MountainScene`，统一渲染 `SectHomeStage`（D8 双沙盘归一）；
  - 退役删除 `src/components/MountainScene.tsx`；
  - `src/index.css`：两层 slot-layer 改 `z-index: auto` + 新增 `.sect-home-stage` 样式块（不改其他规则）；
  - `src/domain/sectLivingMap.test.ts`：同步更新资产守卫（T1 24 张 + `BUILDING_TIER_READY` 的 T2/T3 存在、单张 `<120KB`、总和 `<2.4MB`、同族三档 WebP 宽高相等）并新增三档分档函数/回退函数测试、D8 双沙盘归一源码守卫；
  - `docs/RUNTIME_INTEGRITY_STANDARD.md`（§5.7 补双沙盘并存与禁区偏移反例实录）与 `PROJECT.md`（地图口径同步）、`README.md`（测试数注释同步）。
- **明确禁区（本批绝不碰）**：`src/store/**`、`src/data/buildings.ts`、`src/domain/productionOrders.ts`、`src/domain/specialBuildings.ts` 等非展示逻辑一律不改（契约 10 测试守卫兜底）。
- 验收：仓库标准四件套 `npx tsc --noEmit` / `npx eslint .` / `npx vitest run --no-file-parallelism` / `npm run build`（构建前先 `mv dist` 挪走旧目录）+ **1200 月基线六数字逐位复现**（纯展示层改动必须 `180685 / 180839 / 180787` 与 `2440 / 2310 / 2370` 分毫不动）+ Android CI 绿。独立提交推送。

### B0 · 只修错（已完成 · 提交 `a8aa442`，CI `53114583578` success）

| 项 | 精确内容（对应上文落点） | 验收要点 |
|---|---|---|
| B0-1 | F1 委托：`productionOrders.ts` `orderProgressPerMonth` 改 §D3 定案公式；`BASE_ORDERS` 与 `ROTATING_ORDERS` 按 key 改 4 张期限（`herb-basic` 3/4、`herb-decoction` 4/5、`material-paper` 3/4、`farm-grain` 3/4）；`material-basic` 描述去运输字样；接单 UI 显示预计月进度与逾期预警（与公式同源） | 药园 Lv1 8 人在岗 4 月内交青木堂；丹堂 1 人不再满速（进度 0.1/月）；升级不加人时月进度只增不减；无「必逾期」单 |
| B0-2 | F2 唯一与聚合：`types/building.ts` `UNIQUE_FACILITY_TYPES` 加阵堂/英灵祠/灵兽原/洞府；`buildEligibility.ts` 删洞府特判；`gameStore.ts` 演武场遍历 active 聚合训练（同弟子跨座去重）；英灵祠两处 `find` 补 `active` 筛选；多座同类提示 | 两座演武场各训各的（且不重复训同一弟子）；第二座阵堂/英灵祠/灵兽原 `getBuildEligibility.ok=false` 且提示「仅可建造一座」；首座停用次座 active 时英灵祠正常生效 |
| B0-3 | F3 死表清理：删 `src/data/sectLevels.ts` 的 `SectLevelUnlockBuildings` 与 `SectLevelUnlockFeatures`，并**同步删 `src/domain/contractGuards.test.ts:115–116` 两行存在性断言** | 全局 grep 两符号零残留；`unlockRequirement` 为唯一解锁真相源 |
| B0-4 | F4/F5 文案清理：灵田/药园/灵矿描述去「灵土区/矿脉区选址」，灵田补粮仓口粮说明；`buildings.ts` 注释、`gameStore.ts:2381` 注释去道路残留 | 文案与阶段 11 去空间化机制一致；源码守卫无「选址开垦/道路不通」残留 |
| B0-5 | D7 收编：`gameLogic.ts` `getCaveMansionUpgradeCost` 改读 `upgradeCosts`；`BuildingConfig` 加 `tagline` 并填 24 座；`BuildingEconomyCard` 删 `PURPOSE_BY_TYPE`、`BuildingsPanel` 删 `BUILDING_PURPOSES` 改读配置 | 单测断言升级费与配置逐项一致；源码守卫两手抄表不存在；tsc/eslint 0 |

**B0 验收**：全套标准四件套 + **1200 月基线六数字逐位复现**（上述改动理论上均不碰长局 sim 路径；如实测有变，说明原因并重新评估，绝不硬凑）+ CI 绿。

### B1 · 机制与节奏（已完成 · 提交 `416cd54`，CI `53115269800` success）

| 项 | 精确内容 | 验收要点 |
|---|---|---|
| B1-1 | D4：`specialBuildings.ts` `MechanismBuildingLike` 加 `assignedDisciples?: readonly string[]`，`mechanismBuildingLevel` 乘驻守人数上限；三座 `description`/`discipleEffect` 补驻守说明 | 0 人全效果为 0（含观星台不推演情报、百草庐不耗草）；1/2/3 人分别生效 1/2/3 级；停用建筑仍不生效 |
| B1-2 | D6：观星台 `unlockRequirement` 藏经阁改 `level: 2` | 藏经阁 Lv1 时 `unlocked=false` 且虚位不画；升 Lv2 后 `unlocked=true`（灵石不足时 `ok=false`） |
| B1-3 | D5：`beastEconomy.ts` `computeBeastGardenYield` 加 `levelMultiplier` 参数并 `Math.round` 汇总；`gameStore.ts` 调用处传 `1+(level-1)*0.25`；描述补每级 +25% | 单测：Lv1 ×1、Lv2 ×1.25、Lv3 ×1.5（含四舍五入断言） |
| B1-4 | 描述三处同源收尾核对：`tagline` 在领地建筑卡、地图详情行、经营详情卡显示一致 | 契约 9 守卫 + 全套测试 |

**B1 验收**：标准四件套 + 基线复现（若长局涉机制建筑产生差异，说明根因并重定基线，不硬凑）+ CI 绿。

### M2 · 三档立绘批量生产与全量接线（已完成 · 纯展示层资产扩充）

1. 掌门确认山门与灵田两组三档样板的画风方向后，对剩余 **21 座有升级空间的建筑**（24 减去通天塔、山门、灵田）按 §4.2/§4.4 规范链式图生图产出 T2、T3 共 **42 张**（先做讲经堂/药园/外门居所三座跨系小样确认身份连续，再铺开余下 18 座）。
2. 小景类（药园、灵兽原）T2/T3 沿用「田畔/草坡小景」单独图生图（不铺大片假地皮），统一走同一套清洗 + 同族同尺标准化 + 420px WebP 导出管线；21 座 T1 也一并按同族同尺重导，保证三档严格同画布同接地线。
3. 已完成：23 座（除通天塔外全部）入 `BUILDING_TIER_READY`，`resolveBuildingSpriteSrc` 对全宗 23 座可升级建筑生效；24 张 T1 + 46 张 T2/T3 共 70 张，总 1.99MB，单张最大 68.1KB，同族三档像素画布逐座相等。
4. 已独立跑标准验证出口并提交推送、确认 Android CI 绿。纯美术资产变更，不动任何玩法代码与 1200 月基线。

---

## 七、基线影响与契约对齐汇总

| 批次 | 改动性质 | 预期 1200 月基线 | 契约对齐 |
|---|---|---|---|
| M0 | 纯设计文档 | 零影响 | 设定先行 |
| M1 | 纯展示层（立绘、画位、片区印、三档选择器、首页沙盘归一、CSS 层叠） | **必须逐位复现**（`180685/180839/180787`；`2440/2310/2370`） | 契约 10：坐标只在展示层静态表；store/domain/存档零坐标；新增源码守卫禁 `MountainScene` 复活 |
| B0 | 修公式错、唯一性、死表、文案错 | 预期逐位复现（长局不接单不新建多座） | 契约 7 判定同源、契约 9 文案同源、契约 10 不受影响 |
| B1 | 驻守门槛、观星台门槛、灵兽系数 | 预期逐位复现（长局不建不升机制建筑；实测有差异则如实分析重定） | 描述与结算同源 |
| M2 | 纯三档立绘资产 + 就绪集合扩充 | 零影响 | 资产存在性与画布等大机器守卫 |

---

## 八、请掌门拍板清单（本轮只需要对「设定」点头，代码随后按批执行）

> **落地回执**：掌门已回复「可以直接去做」，下列四项全部照准；M0（设定定稿）→ M1（画位/三档样板/双沙盘归一）→ B0（修错）→ B1（机制节奏）→ M2（42 张三档量产与全量接线）已按推荐顺序依次完成并各自独立推送、CI 全绿。下方保留原始拍板条目备查。

1. **玩法修订 D1–D7 是否照准？**（重点是：D2 演武场可建多座、阵堂/英灵祠/灵兽原唯一；D3 委托按「L1 设计容量归一」提速且改 4 张期限；D4 三座机制建筑「驻 1/2/3 人 = 生效 1/2/3 级」；D5 灵兽原每级经营 +25%；D6 观星台改要藏经阁 Lv2；D7 洞府费用与文案同源收编。）
2. **D8 双沙盘归一是否照准？** 把安卓/手机竖屏顶部山景、横屏首页背景以及打开面板时的背景全部换成新活宗卷（淘汰旧 `MountainScene` 那张旧全景图、修掉 9 座叠正中心的问题），竖屏下方要务卡片布局保持不变。这部分属于纯画面展示，建议批准后与 M1 一起让玩家在手机试玩版直接看到修好的新地图（注：M1 纯展示层先行落地也可单批先走，掌门勾选即可）。
3. **三档立绘风格是否照准样板？** 山门 T1 素瓦牌楼 → T2 副殿华表彩绘 → T3 金琉璃顶 + 白玉丹陛（山门独享金顶，其余殿堂走青绿琉璃、田园山居走灵木白玉路线）；灵田不铺假稻田、用原生稻田 + 田畔水车农舍三档小景。掌门认可这条路线后，M2 再批量生成其余 21 座的 T2/T3（约 42 张图生图，需消耗生图额度，所以先打样两族请掌门过目再量产）。
4. **批次执行顺序建议**：M0（本设定卷）已先行 → **M1（纯美术与画位校准 + 双沙盘归一）立即先做，让地图先变稳变好看** → 掌门批准玩法设定后做 **B0（修错）→ B1（机制节奏）** → **M2（三档立绘全量量产）** 可与 B 批次错开穿插。掌门若无异议，回复「按推荐顺序做，D1–D7 照准」或指定调整项即可。
