import type { Building, BuildingType } from '@/types/building';
import { SectLevelOrder } from '@/types/game';

/**
 * 建造前置条件（单一实现）。
 *
 * 旧版这套判断只写在「新建建筑」弹窗里，弹窗废弃后条件也跟着失效，
 * 结果地图上可以直接造通天塔。这里抽成纯函数，地图预览与实际建造共用同一份规则。
 */

export interface BuildRequirementInput {
  sectLevel: string;
  reputation: number;
  buildings: Pick<Building, 'type' | 'level'>[];
}

export interface BuildRequirementConfig {
  sectLevel?: string;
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
    const required = SectLevelOrder.indexOf(config.sectLevel as never);
    const current = SectLevelOrder.indexOf(input.sectLevel as never);
    if (current < required) return `需宗门等级达到「${config.sectLevel}」`;
  }
  if (config.reputation && input.reputation < config.reputation) {
    return `需声望 ${config.reputation}（当前 ${Math.floor(input.reputation)}）`;
  }
  for (const req of config.buildings ?? []) {
    const existing = input.buildings.find(b => b.type === req.type);
    if (!existing || existing.level < req.level) {
      return `需先将「${req.type}」升至 ${req.level} 级`;
    }
  }
  return null;
}
