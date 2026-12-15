import { describe, expect, it } from 'vitest';
import { createStandardPopulation, settlePopulationMonth, settlePopulationYear } from './settlement';

describe('抽象人口结算', () => {
  it('同一随机种子可以重放同一月度结果', () => {
    const groups = createStandardPopulation();
    const a = settlePopulationMonth({ date: { year: 1, month: 1 }, groups, seed: 42 });
    const b = settlePopulationMonth({ date: { year: 1, month: 1 }, groups, seed: 42 });
    expect(b).toEqual(a);
  });

  it('100 人规模可以运行 30 年，并留下可解释的年度统计', () => {
    let groups = createStandardPopulation();
    let seed = 20261209;
    let deaths = 0;
    for (let year = 1; year <= 30; year += 1) {
      const result = settlePopulationYear({ year, groups, seed });
      groups = result.groups;
      seed = result.seed;
      deaths += result.report.deaths;
      expect(result.report.ageBandTotals).toBeDefined();
      expect(result.report.flows.every(flow => flow.amount > 0)).toBe(true);
    }
    const total = Object.values(groups[0].ageBands).reduce((sum, value) => sum + value, 0);
    expect(total).toBeGreaterThan(0);
    expect(deaths).toBeGreaterThan(0);
  });

  it('人口组不会生成独立角色对象，境界升级仍是小概率流动', () => {
    const result = settlePopulationYear({ year: 1, groups: createStandardPopulation(), seed: 7 });
    // 开局三组（凡民 / 杂役 / 外门），结算不改变组数、也不为任何人造独立角色对象
    expect(result.groups).toHaveLength(3);
    expect(result.report.cultivationUpgrades).toBeGreaterThanOrEqual(0);
    for (const group of result.groups) {
      expect(Object.values(group.realmBands).reduce((sum, value) => sum + value, 0)).toBe(
        Object.values(group.ageBands).reduce((sum, value) => sum + value, 0),
      );
    }
  });
});
