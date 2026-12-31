import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS } from '@/data/beasts';
import { SHOP_ITEMS } from '@/data/shop';
import type { PillType } from '@/types/pill';
import type { ArtifactType } from '@/types/artifact';
import type { TalismanType } from '@/types/talisman';
import type { BeastType } from '@/types/beast';
import { isBasicResourceId, isResourceId } from '@/types/resource';
import type { ResourceId } from '@/types/resource';

/**
 * 贡献兑换固定标准单价（契约 5 第 3 条，用户定案：固定标准单价）。
 *
 * store 的扣款与 UI 的只读展示共同调用本模块，玩家不再能自由填写总价。
 */

export type ExchangeItemKind = 'pill' | 'artifact' | 'talisman' | 'beast';

/** 成品贡献单价：丹/器/符取配置表 contributionCost；灵兽与弟子自动兑换 AI 同口径 */
export function getItemContributionUnitPrice(kind: ExchangeItemKind, itemType: string): number {
  switch (kind) {
    case 'pill':
      return PILL_CONFIGS[itemType as PillType]?.contributionCost ?? 0;
    case 'artifact':
      return ARTIFACT_CONFIGS[itemType as ArtifactType]?.contributionCost ?? 0;
    case 'talisman':
      return TALISMAN_CONFIGS[itemType as TalismanType]?.contributionCost ?? 0;
    case 'beast': {
      const cfg = BEAST_CONFIGS[itemType as BeastType];
      return cfg ? Math.max(50, Math.floor(cfg.spiritStoneCost * 3)) : 0;
    }
    default:
      return 0;
  }
}

/** 原材料贡献单价：由原 WarehousePanel 的 referencePrice 参考价公式收敛而来 */
export function getMaterialContributionUnitPrice(resourceId: ResourceId): number {
  if (!isResourceId(resourceId)) return 0;
  const shop = SHOP_ITEMS.find(i => i.id === `material:${resourceId}`);
  if (isBasicResourceId(resourceId)) {
    return Math.max(5, Math.floor((shop?.price ?? 10) * 0.8));
  }
  return Math.max(10, Math.floor((shop?.price ?? 50) * 0.8));
}

/** 数量必须为 ≥1 的有限整数（拒绝 NaN / 小数 / 负数穿透） */
export function isValidExchangeQuantity(quantity: unknown): quantity is number {
  return typeof quantity === 'number' && Number.isFinite(quantity) && Number.isInteger(quantity) && quantity >= 1;
}

/**
 * 兼容旧调用的第 4 参：绝不参与定价，但显式传入脏参数（NaN/Infinity/负数/非整数）时直接拒付。
 * 返回 null 表示参数形态合法，否则返回拒绝原因。
 */
export function legacyExchangeParamError(legacyCostParam: number | undefined): string | null {
  if (legacyCostParam === undefined) return null;
  if (!Number.isFinite(legacyCostParam) || !Number.isInteger(legacyCostParam) || legacyCostParam < 0) {
    return '兑换贡献参数非法（必须为有限非负整数，实际扣款按固定标准单价计算）';
  }
  return null;
}
