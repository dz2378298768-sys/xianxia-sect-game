import type { BeastType } from '@/types/beast';
import type { Disciple } from '@/types/disciple';

/**
 * 灵兽经营产出。
 * 只有已装备给弟子的灵兽才工作；灵契每阶让产出翻一档（1 + 阶数）。
 * 玉兔与玄龟偏灵草，可与灵兽原每月的灵草消耗形成对冲；
 * 其余灵兽偏灵石，让高价灵兽有持续回报。
 */
const BEAST_YIELDS: Record<BeastType, { herb: number; spiritStones: number }> = {
  spirit_fox: { herb: 0, spiritStones: 8 },
  mystic_turtle: { herb: 2, spiritStones: 0 },
  fire_crow: { herb: 0, spiritStones: 12 },
  jade_rabbit: { herb: 4, spiritStones: 0 },
  ice_serpent: { herb: 1, spiritStones: 0 },
  earth_bear: { herb: 0, spiritStones: 15 },
  golden_roc: { herb: 0, spiritStones: 25 },
};

export interface BeastGardenYield {
  herb: number;
  spiritStones: number;
  /** 按品种统计参与经营的份数，用于月报说明 */
  byType: Partial<Record<BeastType, number>>;
}

export function computeBeastGardenYield(disciples: Disciple[], levelMultiplier = 1): BeastGardenYield {
  const mul = Math.max(0, Number.isFinite(levelMultiplier) ? levelMultiplier : 1);
  const result: BeastGardenYield = { herb: 0, spiritStones: 0, byType: {} };
  for (const disciple of disciples) {
    const type = disciple.equippedBeast;
    if (!type) continue;
    const base = BEAST_YIELDS[type];
    if (!base) continue;
    const bond = Math.min(5, Math.max(0, Math.floor(disciple.beastBonds?.[type] ?? 0)));
    const share = 1 + bond;
    result.herb += base.herb * share;
    result.spiritStones += base.spiritStones * share;
    result.byType[type] = (result.byType[type] ?? 0) + share;
  }
  // 等级倍率只放大汇总产出，byType 份数统计保持原样（D5：Lv1 ×1、Lv2 ×1.25、Lv3 ×1.5）
  return {
    herb: Math.round(result.herb * mul),
    spiritStones: Math.round(result.spiritStones * mul),
    byType: result.byType,
  };
}

export function describeBeastGardenYield(yieldResult: BeastGardenYield): string {
  const parts: string[] = [];
  if (yieldResult.herb > 0) parts.push(`灵草+${yieldResult.herb}`);
  if (yieldResult.spiritStones > 0) parts.push(`灵石+${yieldResult.spiritStones}`);
  return parts.length ? parts.join('，') : '无产出';
}
