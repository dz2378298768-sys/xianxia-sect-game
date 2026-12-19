import type { BuildingType } from '@/types/building';
import type { SectSpaceState } from '@/types/space';
import type { FactionState } from '@/types/faction';
import type { GovernancePolicies } from '@/types/politics';
import type { SectActiveEffect } from '@/types/game';
import { getBuildingEffectMultiplier } from '@/utils/gameLogic';
import { blueprintById, createInitialSpace, facilityRegionEfficiencyMultiplier, facilityTransportMultiplier } from './spacePlanning';
import { sectHousingCapacity, sectJobSlots, type SectBuildingLike } from './capacity';

/**
 * 统一经营修正层：新系统只提供修正，不直接写资源。
 * 建筑是唯一真实生产源；空间设施与建筑一一对应，只提供等级加成与容量解释。
 *
 * 职责边界（重要）：
 * - 产出高低由建筑自身的在岗弟子数决定（calculateBuildingOutput），这里不再按“全宗劳力缺口”打折，
 *   否则地图上设施一多就会全宗产出下降，把游戏变难。
 * - 劳力/居住缺口只作为提示写入账本，不改变产出与维护的真实数值。
 */

export interface IntegratedModifierInput {
  /** 空间状态。缺字段的旧档 / 异常状态下允许为空，内部按空宗门空间兜底，避免渲染期抛错导致整页黑屏。 */
  space?: SectSpaceState;
  /** 建筑事实。传入时容量/等级一律以建筑为准，空间设施只作占位解释。 */
  buildings?: SectBuildingLike[];
  factionState?: FactionState;
  policies?: GovernancePolicies;
  population: number;
  availableLabor?: number;
}

export interface IntegratedModifiers {
  laborRatio: number;
  housingRatio: number;
  governanceMultiplier: number;
  outputMultiplier: number;
  cultivationMultiplier: number;
  constructionMaintenanceMultiplier: number;
  welfareMultiplier: number;
  defenseMultiplier: number;
  welfareSatisfactionDelta: number;
  maintenanceMultiplier: number;
  matchedFacilityLevels: Partial<Record<BuildingType, number>>;
  warnings: string[];
}

export function calculateIntegratedModifiers(input: IntegratedModifierInput): IntegratedModifiers {
  const space = input.space ?? createInitialSpace();
  const placements = space.placements.filter(p => p.operational);
  const laborDemand = input.buildings
    ? sectJobSlots(input.buildings)
    : placements.reduce((sum, placement) => {
        const blueprint = blueprintById(placement.blueprintId);
        return sum + (blueprint?.laborSlots ?? 0);
      }, 0);
  const availableLabor = Math.max(0, input.availableLabor ?? input.population);
  const laborRatio = placements.length === 0 || laborDemand === 0
    ? 1
    : Math.max(0.35, Math.min(1, availableLabor / laborDemand));

  const housingCapacity = input.buildings
    ? sectHousingCapacity(input.buildings)
    : placements.reduce((sum, placement) => {
        const blueprint = blueprintById(placement.blueprintId);
        return sum + (blueprint?.housing ?? 0) * Math.max(1, placement.level);
      }, 0);
  const housingRatio = housingCapacity === 0 || input.population <= 0
    ? 1
    : Math.min(1, housingCapacity / input.population);

  const factions = input.factionState?.factions ?? [];
  const averageSatisfaction = factions.length
    ? factions.reduce((sum, faction) => sum + faction.satisfaction, 0) / factions.length
    : 100;
  const governanceMultiplier = factions.length
    ? Math.max(0.85, Math.min(1.1, 0.9 + averageSatisfaction / 500))
    : 1;

  const matchedFacilityLevels: Partial<Record<BuildingType, number>> = {};
  if (input.buildings) {
    // 等级加成以建筑为准：设施只是镜像，避免地图等级与建筑等级各算一套。
    for (const building of input.buildings) {
      if ((building.status ?? 'active') !== 'active') continue;
      const type = (building.type ?? '') as BuildingType;
      const level = building.level ?? 1;
      matchedFacilityLevels[type] = Math.max(matchedFacilityLevels[type] ?? 0, level);
    }
  } else {
    for (const placement of placements) {
      // 蓝图 id 与建筑类型一一对应，直接采用；未知蓝图忽略。
      if (!blueprintById(placement.blueprintId)) continue;
      const buildingType = placement.blueprintId as BuildingType;
      matchedFacilityLevels[buildingType] = Math.max(matchedFacilityLevels[buildingType] ?? 0, placement.level);
    }
  }

  const policy = input.policies;
  const productionMultiplier = policy?.production === 'production_growth' ? 1.12 : 1;
  const maintenancePolicyMultiplier = policy?.production === 'production_growth' ? 1.08 : policy?.production === 'production_efficiency' ? 0.94 : 1;
  const cultivationPolicyMultiplier = policy?.cultivation === 'cultivation_reserve' ? 1.06 : policy?.cultivation === 'cultivation_talent' ? 1.12 : 1;
  const constructionMaintenanceMultiplier = policy?.construction === 'construction_expansion' ? 1.1 : policy?.construction === 'construction_conservation' ? 0.95 : 1;
  // 防务与外交态势应影响世界冲突，不把防务名义伪装成全宗生产加成。
  const defensePolicyMultiplier = 1; // 防务效果改由 worldBridge 唯一权威月结处理，避免本地建筑假加成。
  const welfarePolicyMultiplier = policy?.welfare === 'welfare_austerity' ? 0.98 : policy?.welfare === 'welfare_protection' ? 1.04 : 1;
  const warnings: string[] = [];
  if (laborDemand > availableLabor) warnings.push(`空间岗位缺口 ${laborDemand - availableLabor}，可考虑扩建居所或增派弟子`);
  if (housingCapacity > 0 && input.population > housingCapacity) warnings.push(`居住超载 ${input.population - housingCapacity} 人，可考虑扩建居所`);
  if (factions.length && averageSatisfaction < 45) warnings.push(`派系平均满意度仅 ${Math.floor(averageSatisfaction)}，治理成本上升`);

  return {
    laborRatio,
    housingRatio,
    governanceMultiplier,
    // 持续法案只在权威建筑结算路径兑现；增长以维护费为代价。
    outputMultiplier: productionMultiplier,
    cultivationMultiplier: cultivationPolicyMultiplier,
    constructionMaintenanceMultiplier,
    welfareMultiplier: welfarePolicyMultiplier,
    welfareSatisfactionDelta: policy?.welfare === 'welfare_protection' ? 3 : policy?.welfare === 'welfare_austerity' ? -2 : 0,
    defenseMultiplier: defensePolicyMultiplier,
    // 派系治理成本 × 后勤署折扣。无后勤署时折扣为 1，开局基线不变。
    maintenanceMultiplier: (factions.length
      ? Math.max(0.9, Math.min(1.2, 1 + (70 - averageSatisfaction) / 500))
      : 1) * logisticsMaintenanceDiscount(matchedFacilityLevels) * maintenancePolicyMultiplier * constructionMaintenanceMultiplier * welfarePolicyMultiplier,
    matchedFacilityLevels,
    warnings,
  };
}

/**
 * 后勤署维护折扣系数（第二步玩法入口）。
 *
 * 规则：存在一座运转中的后勤署即按等级减免全宗建筑维护，Lv1 减 4%，每升一级再多减 3%，
 * 上限 15%。没有后勤署时恒为 1——开局零影响，数值基线不漂移。
 * 只影响维护乘数，不碰收入，因此不会造成灵石双重计算。
 */
export function logisticsMaintenanceDiscount(
  matchedFacilityLevels: Partial<Record<BuildingType, number>>,
): number {
  const level = matchedFacilityLevels.logistics_hall;
  if (!level || level < 1) return 1;
  const reduction = Math.min(0.15, 0.04 + (level - 1) * 0.03);
  return Math.max(0.85, 1 - reduction);
}

export function buildingIntegratedOutputMultiplier(
  modifiers: IntegratedModifiers,
  buildingType: BuildingType,
): number {
  const matchedLevel = modifiers.matchedFacilityLevels[buildingType];
  // 只有升级过的设施才提供加成：初始 1 级不改变既有经济基线。
  const facilityBonus = matchedLevel && matchedLevel > 1
    ? 1 + Math.min(0.2, (matchedLevel - 1) * 0.05)
    : 1;
  return Math.max(1, Math.min(1.25, facilityBonus));
}

/**
 * 建筑产出的统一修正链：变故/天灾 × 治理法案 × 设施等级 × 运输 × 区域效率。
 * 月结与各面板（概览/经济/建筑详情/宗门总览/领地总览）共用这一个入口，
 * 避免再出现"界面写着 +8%、结算却不认"的两套口径。
 *
 * 放在 integratedModifiers 而非 gameLogic：gameLogic 与 balance 已互相引用，
 * 若让 gameLogic 反向引用 spacePlanning，会在模块初始化阶段打断 MAINTENANCE_COST_TABLE 的就绪顺序。
 */
export function buildingOutputMultiplier(
  building: Pick<{ id: string; type: BuildingType }, 'id' | 'type'>,
  options: {
    activeEffects?: SectActiveEffect[];
    space?: SectSpaceState;
    integratedModifiers?: IntegratedModifiers;
    /** 是否计入区域效率加成（默认计入） */
    includeRegionBonus?: boolean;
  } = {},
): number {
  const { activeEffects, space, integratedModifiers, includeRegionBonus = true } = options;
  return getBuildingEffectMultiplier(activeEffects, building.type)
    * (integratedModifiers?.outputMultiplier ?? 1)
    * (integratedModifiers?.defenseMultiplier ?? 1)
    * (integratedModifiers ? buildingIntegratedOutputMultiplier(integratedModifiers, building.type) : 1)
    * (space ? facilityTransportMultiplier(space, building.id) : 1)
    * (space && includeRegionBonus ? facilityRegionEfficiencyMultiplier(space, building.id) : 1);
}
