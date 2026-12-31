/**
 * 资源增减统一闸门（契约 7.2 / 成因 R2 快路径特权 + R5 乐观假设未设闸）。
 *
 * 月中建筑变故、分支抉择、任务奖励等一切灵石/声望增减都必须经此模块：
 * - store 侧用 boundedResourceChange 钳制非负，绝不允许宗门资源变成负数；
 * - UI 侧用 getResourceAffordability 展示禁用与原因，与 store 同一套口径。
 */

export function clampNonNegative(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

/** 当前值 + 变动量，结果下限为 0（非有限变动按 0 处理，杜绝 NaN 穿透） */
export function boundedResourceChange(current: number, delta: number): number {
  const safeCurrent = clampNonNegative(current);
  const safeDelta = Number.isFinite(delta) ? delta : 0;
  return clampNonNegative(safeCurrent + safeDelta);
}

export interface ResourceCostEffects {
  spiritStoneChange?: number;
  reputationChange?: number;
}

export interface ResourceAffordability {
  ok: boolean;
  reason?: string;
  spiritStonesAfter: number;
  reputationAfter: number;
}

/** 判定一项资源变动是否可负担，并给出钳制后的预期余额（UI 禁用与提示的唯一真相源） */
export function getResourceAffordability(
  spiritStones: number,
  reputation: number,
  effects: ResourceCostEffects,
): ResourceAffordability {
  const stoneDelta = Number.isFinite(effects.spiritStoneChange) ? (effects.spiritStoneChange ?? 0) : 0;
  const repDelta = Number.isFinite(effects.reputationChange) ? (effects.reputationChange ?? 0) : 0;
  const currentStones = clampNonNegative(spiritStones);
  const currentRep = clampNonNegative(reputation);

  if (stoneDelta < 0 && currentStones + stoneDelta < 0) {
    return {
      ok: false,
      reason: `灵石不足（需 ${-stoneDelta}，现有 ${Math.floor(currentStones)}）`,
      spiritStonesAfter: currentStones,
      reputationAfter: boundedResourceChange(currentRep, repDelta),
    };
  }
  if (repDelta < 0 && currentRep + repDelta < 0) {
    return {
      ok: false,
      reason: `声望不足（需 ${-repDelta}，现有 ${Math.floor(currentRep)}）`,
      spiritStonesAfter: boundedResourceChange(currentStones, stoneDelta),
      reputationAfter: currentRep,
    };
  }
  return {
    ok: true,
    spiritStonesAfter: boundedResourceChange(currentStones, stoneDelta),
    reputationAfter: boundedResourceChange(currentRep, repDelta),
  };
}
