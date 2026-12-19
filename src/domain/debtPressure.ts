/**
 * 负债的真实代价 —— 宗门灵石为负时，弟子会感到"宗门揭不开锅"：
 * 满意度下降、修炼效率打折。负数越深、赤字越久，代价越大，但都设了硬上限，
 * 避免开局阵痛（首月小额赤字）就击穿满意度、触发批量离宗。
 *
 * 口径：以「月初灵石余额」为准，月结偿还后余额转正即自动归零，代价天然可恢复。
 * 纯函数，无副作用，便于在月结满意度与修炼速度两处共用同一套参数。
 */

/** 负债压力等级：供 UI 与月报显示，也便于玩家理解代价来源。 */
export type DebtPressureLevel = 'none' | 'mild' | 'heavy' | 'critical';

export interface DebtPressure {
  level: DebtPressureLevel;
  /** 本月满意度额外损失（百分点），叠加到原有满意度公式。 */
  satisfactionLoss: number;
  /** 修炼效率乘数（0.90~1），直接乘在满意度惩罚之后的修炼速度上。 */
  cultivationMultiplier: number;
  /** 玩家可读说明，用于月报与通知。 */
  label: string;
}

const NO_PRESSURE: DebtPressure = {
  level: 'none',
  satisfactionLoss: 0,
  cultivationMultiplier: 1,
  label: '',
};

/**
 * 计算负债压力。
 * - spiritStones：月初灵石余额（负数为负债）
 * - monthsNegative：截至上月的连续赤字月数
 */
export function computeDebtPressure(spiritStones: number, monthsNegative: number): DebtPressure {
  if (!Number.isFinite(spiritStones) || spiritStones >= 0) return NO_PRESSURE;
  const debt = Math.abs(spiritStones);
  const months = Math.max(0, Math.floor(monthsNegative || 0));

  // 满意度损失：负债每 100 灵石 +2 点，连续赤字每月 +1 点，上限 18 点。
  // 开局阵痛通常 -40~60 灵石、1 个月 → 仅 2~3 点，不会把满满意度弟子打到离宗线。
  const satisfactionLoss = Math.min(18, Math.floor(debt / 100) * 2 + Math.min(6, months));

  // 修炼效率：负债越深折扣越大，最低 90%，避免长期赤字把成长完全冻结。
  const cultivationMultiplier = Math.max(0.9, 1 - Math.min(0.1, debt / 5000));

  let level: DebtPressureLevel = 'mild';
  if (debt >= 1000 || months >= 4) level = 'critical';
  else if (debt >= 300 || months >= 2) level = 'heavy';

  const label = level === 'critical'
    ? '宗门债台高筑，弟子无心修行'
    : level === 'heavy'
      ? '宗门持续亏空，人心浮动'
      : '宗门银根吃紧，弟子略有怨言';

  return { level, satisfactionLoss, cultivationMultiplier, label };
}
