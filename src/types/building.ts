export type BuildingType =
  | 'mountain_gate'
  | 'lecture_hall'
  | 'servant_hall'
  | 'spirit_farm'
  | 'spirit_mine'
  | 'pill_hall'
  | 'forge_hall'
  | 'talisman_hall'
  | 'secret_library'
  | 'array_hall'
  | 'spirit_beast_garden'
  | 'skyscraper_tower'
  | 'training_ground'
  | 'outer_residence'
  | 'inner_residence'
  | 'core_residence'
  | 'cave_mansion'
  | 'enshrinement_hall'
  // 第二步：五类职能新建筑，承接杂役堂拆分出的专业职能
  | 'herb_garden'        // 药园：基础生产，灵草专产
  | 'material_workshop'  // 灵材作坊：专业生产，玄铁+灵纸
  | 'logistics_hall'     // 后勤署：组织中枢，公共后勤/维护折扣
  // 第三阶段：三座机制型建筑，各改写一条既有规则
  | 'observatory'        // 观星台：探索风险递减 / 天灾预警提前 / 月度推演情报
  | 'herb_cottage'       // 百草庐：月耗灵草，突破失败代价递减
  | 'recruit_hall';      // 招贤馆：访才上限 / 悬赏招贤 / 派系冲突递减

// 居所类建筑判定集合（单一来源，消除散落字面量）
// 不含 cave_mansion：用于"按居所升级公式计算"的场景（洞府 maxLevel=1，不走该分支）
export const RESIDENCE_TYPES: readonly BuildingType[] = ['outer_residence', 'inner_residence', 'core_residence'] as const;

// 含 cave_mansion：用于"是否为居所（不任命堂主/不分配工作）"的场景
export const RESIDENCE_TYPES_WITH_CAVE: readonly BuildingType[] = ['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion'] as const;

export function isResidenceType(type: string): boolean {
  return (RESIDENCE_TYPES_WITH_CAVE as readonly string[]).includes(type);
}

export const BuildingTypeNames: Record<BuildingType, string> = {
  mountain_gate: '山门',
  lecture_hall: '讲经堂',
  servant_hall: '杂役堂',
  spirit_farm: '灵田',
  spirit_mine: '灵矿',
  pill_hall: '丹堂',
  forge_hall: '炼器堂',
  talisman_hall: '符堂',
  secret_library: '藏经阁',
  array_hall: '阵堂',
  spirit_beast_garden: '灵兽原',
  skyscraper_tower: '通天塔',
  training_ground: '演武场',
  outer_residence: '外门居所',
  inner_residence: '内门居所',
  core_residence: '核心居所',
  cave_mansion: '洞府',
  enshrinement_hall: '英灵祠',
  herb_garden: '药园',
  material_workshop: '灵材作坊',
  logistics_hall: '后勤署',
  observatory: '观星台',
  herb_cottage: '百草庐',
  recruit_hall: '招贤馆',
};

export type BuildingStatus = 'locked' | 'active' | 'closed';

// 建筑类型分类
export type BuildingCategory = 'service' | 'production' | 'special';

export interface BuildingOutput {
  spiritStones?: number;
  contribution?: number;
  herbs?: number;       // 灵草（丹堂原料）
  iron?: number;        // 玄铁（炼器堂原料；含旧别名灵铁/矿石）
  paper?: number;       // 灵纸（符堂原料；含旧别名符纸）
  reputation?: number;
  pills?: number;       // 丹药产出
  artifacts?: number;   // 法器产出
  talismans?: number;   // 符箓产出
  beasts?: number;      // 灵兽产出（灵兽原专属）
}

export interface BuildingUpgradeCost {
  spiritStones: number;
  contribution?: number;
  reputation?: number;
}

export interface BuildingDiscipleEffect {
  type: 'contribution' | 'cultivation' | 'defense' | 'morale' | 'none';
  description: string;
  value?: string;
}

export interface BuildingConfig {
  type: BuildingType;
  name: string;
  maxLevel: number;
  baseOutput: BuildingOutput;
  baseMaintenanceCost: number;
  upgradeCosts: BuildingUpgradeCost[];
  discipleCapacity: number;
  description: string;
  category: BuildingCategory;
  primaryOutput: keyof BuildingOutput;
  buildCost?: BuildingUpgradeCost;
  minDiscipleStatus?: 'servant' | 'outer' | 'inner' | 'core' | 'elder';
  monthlyContributionCost?: number;
  unlockRequirement?: {
    sectLevel?: string;
    reputation?: number;
    buildings?: { type: BuildingType; level: number }[];
  };
  discipleEffect?: BuildingDiscipleEffect;
}

export interface Building {
  id: string;
  type: BuildingType;
  name: string;
  level: number;
  maxLevel: number;
  status: BuildingStatus;
  baseOutput: BuildingOutput;
  baseMaintenanceCost: number;
  upgradeCosts: BuildingUpgradeCost[];
  elderBonus: number;
  discipleCapacity: number;
  assignedDisciples: string[];
  /** 无名劳力岗位数（凡俗人口上工位，与具名弟子容量分离）。旧档缺失时按 laborCapacityOf(type) 派生。 */
  laborSlots?: number;
  /** 当前在岗的无名劳力人数。旧档缺失时按 0 处理。 */
  assignedLabor?: number;
  managerId: string | null;
  managerLocked?: boolean;  // 玩家手动指派的堂主：每月自动分配不再替换/移动，也不移出 assignedDisciples
  /** 开局起始外门居所已按百人新局口径补足床位（旧档一次性迁移标记，防止玩家降级后读档重复补床）。 */
  starterBedsGranted?: boolean;
  description: string;
  category: BuildingCategory;
  primaryOutput: keyof BuildingOutput;
  buildCost?: BuildingUpgradeCost;
  minDiscipleStatus?: 'servant' | 'outer' | 'inner' | 'core' | 'elder';
  monthlyContributionCost?: number;
  unlockRequirement?: {
    sectLevel?: string;
    reputation?: number;
    buildings?: { type: BuildingType; level: number }[];
  };
  discipleEffect?: BuildingDiscipleEffect;
  // 生产目标：玩家可调整工作建筑生产哪种成品
  // 丹堂→PillType，炼器堂→ArtifactType，符堂→TalismanType
  // 多槽位：1级1槽、2级2槽、3级3槽（最多3槽，建筑等级决定可同时生产的种类数）
  productionTargets?: ProductionTarget[];
  // 贡献度配置（玩家手动可调，undefined 时使用默认值计算）
  contributionSettings?: {
    // 每月每名弟子通过工作获得的贡献（正值，默认按建筑配置）
    monthlyGainPerDisciple?: number;
    // 每月每名弟子在该建筑消耗/扣除的贡献（如居所占用费、讲经堂听课费等）
    monthlyCostPerDisciple?: number;
  };
  /**
   * 六字段统一运行规则（容量/岗位/输入/输出/影响范围/维护）。
   * 第二步：供人口层读取，主线 money 仍走 baseOutput，两规则同源不同用途。
   * 此处用结构类型内联，避免 types → domain 的反向依赖。
   */
  facilityRule?: {
    capacity: number;
    laborSlots: number;
    inputRequirements: Record<string, number>;
    outputProfile: Record<string, number>;
    maintenance: number;
    influenceRadius: number;
  };
}

export interface ProductionTarget {
  pillType?: import('@/types/pill').PillType;
  artifactType?: import('@/types/artifact').ArtifactType;
  talismanType?: import('@/types/talisman').TalismanType;
}

// 建筑等级 → 可用生产槽数量（最多3）
export const MAX_PRODUCTION_SLOTS = 3;
export function getAvailableSlots(level: number): number {
  return Math.min(MAX_PRODUCTION_SLOTS, Math.max(0, level));
}
