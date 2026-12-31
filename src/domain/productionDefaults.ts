import type { BuildingType, ProductionTarget } from '@/types/building';
import { getAvailableSlots } from '@/types/building';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import type { PillType } from '@/types/pill';
import type { ArtifactType } from '@/types/artifact';
import type { TalismanType } from '@/types/talisman';

export interface UnlockedRecipes {
  pills: readonly PillType[];
  artifacts: readonly ArtifactType[];
  talismans: readonly TalismanType[];
}

/**
 * 为新建的加工堂口挑选默认生产目标：只从「当前已解锁」的配方里取第一个可用的，
 * 不再写死筑基丹/飞剑这类可能需要主线或坊市才解锁的配方。
 * 没有可用配方时返回 null —— 由 UI 提示「尚未解锁任何配方」，而不是塞一个永远产不出的目标。
 */
export function pickDefaultProductionTarget(type: BuildingType, unlocked: UnlockedRecipes): ProductionTarget | null {
  switch (type) {
    case 'pill_hall': {
      const first = (Object.keys(PILL_CONFIGS) as PillType[]).find(t => unlocked.pills.includes(t));
      return first ? { pillType: first } : null;
    }
    case 'forge_hall': {
      const first = (Object.keys(ARTIFACT_CONFIGS) as ArtifactType[]).find(t => unlocked.artifacts.includes(t));
      return first ? { artifactType: first } : null;
    }
    case 'talisman_hall': {
      const first = (Object.keys(TALISMAN_CONFIGS) as TalismanType[]).find(t => unlocked.talismans.includes(t));
      return first ? { talismanType: first } : null;
    }
    default:
      return null;
  }
}

/** 生产建筑初始解锁时自动设置默认生产目标（槽位 0 填默认目标，其余留空） */
export function getDefaultProductionTargets(type: BuildingType, unlocked: UnlockedRecipes): ProductionTarget[] {
  const config = BUILDING_CONFIGS[type];
  if (!config || config.category !== 'production') return [];
  const baseItem = pickDefaultProductionTarget(type, unlocked);
  if (!baseItem) return [];
  const slots: ProductionTarget[] = [baseItem];
  const maxSlots = getAvailableSlots(1);
  while (slots.length < maxSlots) slots.push({});
  return slots;
}
