import { BUILDING_CONFIGS } from '@/data/buildings';
import { buildRequirementReason } from '@/domain/buildRequirements';
import { UNIQUE_FACILITY_TYPES, type Building, type BuildingConfig, type BuildingType } from '@/types/building';
import type { SectLevel } from '@/types/game';

/**
 * 建造资格（阶段 11 抽出的唯一实现）：唯一性 → 解锁条件 → 灵石。
 *
 * store 的 `constructBuilding` 与地图/建筑面板的按钮禁用、原因提示共用这一份判断，
 * 不再各抄一套（契约 7 判定同源）。`cave_mansion` 与唯一设施同口径：全宗仅可一座。
 */
export interface BuildEligibilityContext {
  sectLevel: SectLevel;
  reputation: number;
  buildings: Pick<Building, 'type' | 'level'>[];
  spiritStones: number;
}

export interface BuildEligibility {
  ok: boolean;
  /** 可建造时为「可建造」，不可建造时为玩家可读的中文原因 */
  reason: string;
  config?: BuildingConfig;
  /** 建造所需灵石（未知建筑为 0） */
  cost: number;
}

export function getBuildEligibility(
  blueprintId: BuildingType,
  ctx: BuildEligibilityContext,
): BuildEligibility {
  const config = BUILDING_CONFIGS[blueprintId];
  if (!config) return { ok: false, reason: '未知建筑类型', cost: 0 };
  const cost = config.buildCost?.spiritStones ?? 0;
  if ((UNIQUE_FACILITY_TYPES.has(blueprintId) || blueprintId === 'cave_mansion')
    && ctx.buildings.some(b => b.type === blueprintId)) {
    return { ok: false, reason: `宗门已建有${config.name}，此建筑全宗仅可建造一座`, config, cost };
  }
  const requirement = buildRequirementReason(config.unlockRequirement, {
    sectLevel: ctx.sectLevel,
    reputation: ctx.reputation,
    buildings: ctx.buildings,
  });
  if (requirement) return { ok: false, reason: `${config.name}尚未解锁：${requirement}`, config, cost };
  if (ctx.spiritStones < cost) {
    return { ok: false, reason: `灵石不足：建造${config.name}需要 ${cost} 灵石`, config, cost };
  }
  return { ok: true, reason: `${config.name}可建造`, config, cost };
}
