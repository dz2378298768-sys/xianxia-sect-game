import { BUILDING_CONFIGS } from '@/data/buildings';
import type { Building, BuildingConfig, BuildingType } from '@/types/building';
import { isResidenceType } from '@/types/building';
import { getResidenceCapacityByLevel, getTrainingGroundCapacityByLevel } from '@/utils/gameLogic';

/**
 * 阶段 4 · 实例不抄配置：建筑实例只信 `type + level`，
 * 读档时用当前 BUILDING_CONFIGS 重刷全部配置副本字段，调平衡改表后旧档立即生效。
 *
 * 只重刷「配置副本」：name / maxLevel / baseOutput / upgradeCosts / discipleCapacity /
 * description / category / primaryOutput / buildCost / minDiscipleStatus /
 * monthlyContributionCost / unlockRequirement / discipleEffect。
 * 实例状态一律保留：status / assignedDisciples / laborSlots / assignedLabor / managerId /
 * managerLocked / starterBedsGranted / elderBonus / productionTargets / contributionSettings / level。
 */

/** 建筑在指定等级的容量口径（与 upgradeBuilding 的升级口径同源）。 */
export function getBuildingCapacityAtLevel(
  type: BuildingType,
  level: number,
  config: BuildingConfig | undefined = BUILDING_CONFIGS[type],
): number {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  if (isResidenceType(type)) return getResidenceCapacityByLevel(type, safeLevel);
  if (type === 'training_ground') return getTrainingGroundCapacityByLevel(safeLevel);
  const base = config?.discipleCapacity ?? 0;
  if (base <= 0) return 0;
  return base + (safeLevel - 1) * 10;
}

export function refreshBuildingFromConfig(
  building: Building,
  configs: Partial<Record<BuildingType, BuildingConfig>> = BUILDING_CONFIGS,
): Building {
  const config = configs[building.type];
  if (!config) return building;
  const next: Building = {
    ...building,
    name: config.name,
    maxLevel: config.maxLevel,
    baseOutput: { ...config.baseOutput },
    upgradeCosts: config.upgradeCosts,
    discipleCapacity: getBuildingCapacityAtLevel(building.type, building.level, config),
    description: config.description,
    category: config.category,
    primaryOutput: config.primaryOutput,
    buildCost: config.buildCost,
    minDiscipleStatus: config.minDiscipleStatus,
    monthlyContributionCost: config.monthlyContributionCost,
    unlockRequirement: config.unlockRequirement,
  };
  // 配置删掉的字段，实例上也不能留旧副本
  if (config.discipleEffect) next.discipleEffect = config.discipleEffect;
  else delete next.discipleEffect;
  return next;
}
