import { describe, expect, it } from 'vitest';
import { computeDebtPressure } from './debtPressure';

describe('负债的真实代价', () => {
  it('余额非负：无任何代价', () => {
    for (const stones of [0, 1, 500, 100000, Number.NaN]) {
      const p = computeDebtPressure(stones, 5);
      expect(p.level).toBe('none');
      expect(p.satisfactionLoss).toBe(0);
      expect(p.cultivationMultiplier).toBe(1);
    }
  });

  it('小额短期赤字代价温和，不会单独击穿离宗线', () => {
    const p = computeDebtPressure(-50, 1);
    expect(p.level).toBe('mild');
    expect(p.satisfactionLoss).toBeGreaterThan(0);
    expect(p.satisfactionLoss).toBeLessThanOrEqual(6); // 满满意度弟子 100-6=94，远高于 60 离宗线
    expect(p.cultivationMultiplier).toBeGreaterThan(0.98);
  });

  it('负债越深、赤字越久，满意度损失越大', () => {
    const shallow = computeDebtPressure(-100, 0);
    const deep = computeDebtPressure(-800, 0);
    const long = computeDebtPressure(-100, 5);
    expect(deep.satisfactionLoss).toBeGreaterThan(shallow.satisfactionLoss);
    expect(long.satisfactionLoss).toBeGreaterThan(shallow.satisfactionLoss);
  });

  it('满意度损失有硬上限 18，修炼效率折扣下限 90%', () => {
    const extreme = computeDebtPressure(-999999, 99);
    expect(extreme.satisfactionLoss).toBe(18);
    expect(extreme.cultivationMultiplier).toBe(0.9);
    expect(extreme.level).toBe('critical');
  });

  it('等级随负债深度与时长递进，且给出玩家可读说明', () => {
    expect(computeDebtPressure(-50, 0).level).toBe('mild');
    expect(computeDebtPressure(-400, 0).level).toBe('heavy');
    expect(computeDebtPressure(-50, 2).level).toBe('heavy');
    expect(computeDebtPressure(-1000, 0).level).toBe('critical');
    expect(computeDebtPressure(-50, 4).level).toBe('critical');
    expect(computeDebtPressure(-400, 0).label.length).toBeGreaterThan(0);
  });

  it('偿还后（余额转正）代价归零，机制可恢复', () => {
    expect(computeDebtPressure(-500, 3).satisfactionLoss).toBeGreaterThan(0);
    expect(computeDebtPressure(10, 3).satisfactionLoss).toBe(0);
  });
});
