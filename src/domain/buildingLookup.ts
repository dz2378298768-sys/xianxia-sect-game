import { BUILDING_CONFIGS } from '@/data/buildings';
import { isResidenceType, BuildingTypeNames } from '@/types/building';
import type { Building, BuildingConfig, BuildingType } from '@/types/building';

/**
 * 建筑配置与派生容量的唯一读取口（「Building 真瘦身」6a 建立）。
 *
 * 原则：建筑实例只存 type + level 与状态字段；名称/产出/费用/容量等一律按 type（+ level）现取现算，
 * 不在 Building 实例上留配置副本。函数不依赖 gameLogic，零循环依赖。
 */

// 居所容量公式：
//  - 普通居所：每级10人（Lv1=10, Lv2=20, Lv3=30...）无上限
//  - 洞府（cave_mansion）：Lv1=1 人，每级+2 人（Lv2=3, Lv3=5, Lv4=7, Lv5=9），最高 5 级
export function getResidenceCapacityByLevel(type: string, level: number): number {
  if (type === 'cave_mansion') {
    if (level <= 0) return 0;
    const cappedLevel = Math.min(level, 5);
    return 1 + (cappedLevel - 1) * 2;
  }
  return level * 10;
}

// 演武场容量：Lv1=5, Lv2=8, Lv3=12（3 级后封顶于 12，与原 gameLogic 口径一致）
export function getTrainingGroundCapacityByLevel(level: number): number {
  if (level <= 0) return 0;
  const TABLE = [5, 8, 12];
  const idx = Math.min(level - 1, TABLE.length - 1);
  return TABLE[idx];
}

/** 建筑在指定等级的容量口径（与 upgradeBuilding 的升级口径同源）。 */
export function getBuildingCapacityAtLevel(
  type: BuildingType | string,
  level: number,
  config: BuildingConfig | undefined = BUILDING_CONFIGS[type as BuildingType],
): number {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  if (isResidenceType(type)) return getResidenceCapacityByLevel(type, safeLevel);
  if (type === 'training_ground') return getTrainingGroundCapacityByLevel(safeLevel);
  const base = config?.discipleCapacity ?? 0;
  if (base <= 0) return 0;
  return base + (safeLevel - 1) * 10;
}

/** 建筑当前配置对象（仅用于读取展示字段；实例本身不存配置副本）。 */
export function buildingConfig(b: { type: string }): BuildingConfig {
  return BUILDING_CONFIGS[b.type as BuildingType];
}

/** 按类型取当前建筑配置（未知类型返回 undefined，不抛异常）。 */
export function getBuildingConfig(type: string): BuildingConfig | undefined {
  return BUILDING_CONFIGS[type as BuildingType];
}

/** 建筑展示名：只信 type → 当前配置 name（静态 BuildingTypeNames 兜底）。 */
export function buildingName(b: { type: string }): string {
  return getBuildingConfig(b.type)?.name ?? BuildingTypeNames[b.type as BuildingType] ?? b.type;
}

/** 可选链场景的建筑名查询：type 为空或未收录时回落到 fallback。 */
export function lookupBuildingName(type: string | undefined, fallback: string): string;
export function lookupBuildingName(type: string | undefined, fallback?: undefined): string | undefined;
export function lookupBuildingName(type: string | undefined, fallback?: string): string | undefined {
  if (!type) return fallback;
  return getBuildingConfig(type)?.name ?? BuildingTypeNames[type as BuildingType] ?? fallback;
}

/** 建筑当前等级岗位/床位容量：按 type + level 现算。 */
export function buildingCapacity(b: { type: string; level?: number }): number {
  return getBuildingCapacityAtLevel(b.type, b.level ?? 1);
}

/** 已从 Building 移除、不再允许出现在实例上的配置副本键（用于旧档读档剥离）。 */
export const LEGACY_BUILDING_COPY_KEYS = [
  'name', 'maxLevel', 'baseOutput', 'upgradeCosts', 'discipleCapacity', 'description',
  'category', 'primaryOutput', 'buildCost', 'minDiscipleStatus', 'monthlyContributionCost',
  'unlockRequirement', 'discipleEffect', 'facilityRule',
] as const;

/** 读档规整：剥掉旧档 Building 上残留的配置副本字段，实例状态字段原样保留（不修改入参）。 */
export function stripLegacyBuildingCopies(b: Building): Building {
  const copy: Record<string, unknown> = { ...(b as unknown as Record<string, unknown>) };
  for (const k of LEGACY_BUILDING_COPY_KEYS) delete copy[k];
  return copy as unknown as Building;
}
