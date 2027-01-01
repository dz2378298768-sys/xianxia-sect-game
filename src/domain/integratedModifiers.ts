import type { BuildingType } from '@/types/building';
import type { FactionState } from '@/types/faction';
import type { GovernancePolicies } from '@/types/politics';
import type { SectActiveEffect } from '@/types/game';
import { getBuildingEffectMultiplier } from '@/utils/gameLogic';
import { sectHousingCapacity, sectJobSlots, type SectBuildingLike } from './capacity';

/**
 * 统一经营修正层：新系统只提供修正，不直接写资源。
 * 建筑是唯一真实生产源。
 *
 * 职责边界（重要）：
 * - 产出高低由建筑自身的在岗弟子数决定（calculateBuildingOutput），这里不再按“全宗劳力缺口”打折，
 *   否则建筑一多就会全宗产出下降，把游戏变难。
 * - 劳力/居住缺口只作为提示写入账本，不改变产出与维护的真实数值。
 * - 阶段 11 去空间化：运输倍率（未通路 ×0.5）与区域效率加成随地块/道路/区域一并移除，
 *   建筑产出修正链只剩「变故/天灾 × 治理法案 × 设施等级」。
 */

export interface IntegratedModifierInput {
  /** 建筑事实：容量/等级一律以建筑为准。缺省视为空宗门（开局前调用）。 */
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
  const buildings = input.buildings ?? [];
  const laborDemand = sectJobSlots(buildings);
  const availableLabor = Math.max(0, input.availableLabor ?? input.population);
  const laborRatio = buildings.length === 0 || laborDemand === 0
    ? 1
    : Math.max(0.35, Math.min(1, availableLabor / laborDemand));

  const housingCapacity = sectHousingCapacity(buildings);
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
  // 等级加成以建筑为准：只取在用建筑的最高等级。
  for (const building of buildings) {
    if ((building.status ?? 'active') !== 'active') continue;
    const type = (building.type ?? '') as BuildingType;
    const level = building.level ?? 1;
    matchedFacilityLevels[type] = Math.max(matchedFacilityLevels[type] ?? 0, level);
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
 * 建筑产出的统一修正链：变故/天灾 × 治理法案 × 设施等级。
 * 月结与各面板（概览/经济/建筑详情/宗门总览/领地总览）共用这一个入口，
 * 避免再出现"界面写着 +8%、结算却不认"的两套口径。
 *
 * 放在 integratedModifiers 而非 gameLogic：gameLogic 与 balance 已互相引用。
 */
export function buildingOutputMultiplier(
  building: Pick<{ id: string; type: BuildingType }, 'id' | 'type'>,
  options: {
    activeEffects?: SectActiveEffect[];
    integratedModifiers?: IntegratedModifiers;
  } = {},
): number {
  const { activeEffects, integratedModifiers } = options;
  return getBuildingEffectMultiplier(activeEffects, building.type)
    * (integratedModifiers?.outputMultiplier ?? 1)
    * (integratedModifiers?.defenseMultiplier ?? 1)
    * (integratedModifiers ? buildingIntegratedOutputMultiplier(integratedModifiers, building.type) : 1);
}
