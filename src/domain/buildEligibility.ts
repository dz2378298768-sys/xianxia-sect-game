import { BUILDING_CONFIGS } from '@/data/buildings';
import { buildRequirementReason } from '@/domain/buildRequirements';
import { UNIQUE_FACILITY_TYPES, type Building, type BuildingConfig, type BuildingType } from '@/types/building';
import type { SectLevel } from '@/types/game';

/**
 * 建造资格（阶段 11 抽出的唯一实现）：唯一性 → 解锁条件 → 灵石。
 *
 * store 的 `constructBuilding` 与地图/建筑面板的按钮禁用、原因提示共用这一份判断，
 * 不再各抄一套（契约 7 判定同源）。`cave_mansion` 与唯一设施同口径：全宗仅可一座。
 *
 * `unlocked`（阶段 12）：只判「解锁条件是否已满足」，不看灵石与唯一性重复——
 * 地图虚位层用它决定「画不画一块待建台基」（已解锁未建才画，避免满屏工地）。
 */
export interface BuildEligibilityContext {
  sectLevel: SectLevel;
  reputation: number;
  buildings: Pick<Building, 'type' | 'level'>[];
  spiritStones: number;
}

export interface BuildEligibility {
  ok: boolean;
  /** 解锁条件是否已满足（不含灵石/唯一性判定） */
  unlocked: boolean;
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
  if (!config) return { ok: false, unlocked: false, reason: '未知建筑类型', cost: 0 };
  const cost = config.buildCost?.spiritStones ?? 0;
  const requirement = buildRequirementReason(config.unlockRequirement, {
    sectLevel: ctx.sectLevel,
    reputation: ctx.reputation,
    buildings: ctx.buildings,
  });
  const unlocked = requirement === null;
  if ((UNIQUE_FACILITY_TYPES.has(blueprintId) || blueprintId === 'cave_mansion')
    && ctx.buildings.some(b => b.type === blueprintId)) {
    return { ok: false, unlocked, reason: `宗门已建有${config.name}，此建筑全宗仅可建造一座`, config, cost };
  }
  if (!unlocked) return { ok: false, unlocked, reason: `${config.name}尚未解锁：${requirement}`, config, cost };
  if (ctx.spiritStones < cost) {
    return { ok: false, unlocked, reason: `灵石不足：建造${config.name}需要 ${cost} 灵石`, config, cost };
  }
  return { ok: true, unlocked, reason: `${config.name}可建造`, config, cost };
}
