import type { Building, BuildingType } from '@/types/building';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { SectLevelNames, SectLevelOrder } from '@/types/game';
import type { SectLevel } from '@/types/game';

/** 内部 id → 玩家可读的中文名；未知 id 兜底，绝不把英文枚举泄漏到界面。 */
const buildingDisplayName = (type: BuildingType): string =>
  BUILDING_CONFIGS[type]?.name ?? '该建筑';
const levelDisplayName = (level: SectLevel): string =>
  SectLevelNames[level] ?? '更高宗门等级';

/**
 * 建造前置条件（单一实现）。
 *
 * 旧版这套判断只写在「新建建筑」弹窗里，弹窗废弃后条件也跟着失效，
 * 结果地图上可以直接造通天塔。这里抽成纯函数，地图预览与实际建造共用同一份规则。
 */

export interface BuildRequirementInput {
  sectLevel: SectLevel;
  reputation: number;
  buildings: Pick<Building, 'type' | 'level'>[];
}

export interface BuildRequirementConfig {
  sectLevel?: SectLevel;
  reputation?: number;
  buildings?: { type: BuildingType; level: number }[];
}

/** 返回不可建造的原因；可建造时返回 null。 */
export function buildRequirementReason(
  config: BuildRequirementConfig | undefined,
  input: BuildRequirementInput,
): string | null {
  if (!config) return null;
  if (config.sectLevel) {
    const required = SectLevelOrder.indexOf(config.sectLevel);
    const current = SectLevelOrder.indexOf(input.sectLevel);
    if (current < required) return `需宗门等级达到「${levelDisplayName(config.sectLevel)}」`;
  }
  if (config.reputation && input.reputation < config.reputation) {
    return `需声望 ${config.reputation}（当前 ${Math.floor(input.reputation)}）`;
  }
  for (const req of config.buildings ?? []) {
    const existing = input.buildings.find(b => b.type === req.type);
    if (!existing || existing.level < req.level) {
      return `需先将「${buildingDisplayName(req.type)}」升至 ${req.level} 级`;
    }
  }
  return null;
}
