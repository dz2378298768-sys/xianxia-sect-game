import { describe, expect, it } from 'vitest';
import { createStandardPopulation, settlePopulationMonth } from './settlement';
import { createStandardFacilities } from './facilities';
import { settleEconomyMonth } from './economy';
import { populationTotal } from './population';

/**
 * 第三步：百年人口经济模拟验收。
 * 每月推进人口生死 + 口粮结算，验证 5/30/100 年节点人口稳定、无 NaN、粮仓不断供。
 * 对应规划第三步验收标准与 specs/11 百年模拟。
 */
function runCentury(seed: number) {
  let groups = createStandardPopulation();
  let stock = { food: 600, materials: 80, spiritStones: 0 };
  let currentSeed = seed;
  const facilities = createStandardFacilities();
  const checkpoints: Record<number, { year: number; population: number; food: number }> = {};
  let anyNaN = false;
  let totalFoodShortage = 0;
  let lastYearShortage = 0;

  for (let month = 1; month <= 1200; month++) {
    const year = Math.ceil(month / 12);
    const popResult = settlePopulationMonth({ date: { year, month: ((month - 1) % 12) + 1 }, groups, seed: currentSeed });
    groups = popResult.groups;
    currentSeed = popResult.seed;
    const economy = settleEconomyMonth({ groups, facilities, stock });
    groups = economy.groups;
    stock = economy.stock;
    totalFoodShortage += economy.report.foodShortage;
    if (month > 1188) lastYearShortage += economy.report.foodShortage;

    const population = groups.reduce((sum, g) => sum + populationTotal(g), 0);
    if (!Number.isFinite(population) || !Number.isFinite(stock.food)) anyNaN = true;

    if (month === 60 || month === 360 || month === 1200) {
      checkpoints[month] = { year, population, food: stock.food };
    }
  }
  return { checkpoints, anyNaN, totalFoodShortage, lastYearShortage, finalPopulation: groups.reduce((s, g) => s + populationTotal(g), 0), finalFood: stock.food };
}

describe('第三步：百年人口经济模拟', () => {
  it.each([1, 42, 2026])('种子 %i 跑满 100 年人口不枯竭、不爆炸、无 NaN', seed => {
    const result = runCentury(seed);
    expect(result.anyNaN).toBe(false);
    // 5 年 / 30 年 / 100 年人口均需为正且在上限内（不枯竭、不爆炸）
    for (const cp of Object.values(result.checkpoints)) {
      expect(cp.population).toBeGreaterThan(0);
      expect(cp.population).toBeLessThan(5000);
    }
    expect(result.finalPopulation).toBeGreaterThan(0);
  });

  it('固定农田容量下人口会收敛，不会一直涨到把粮仓吃穿', () => {
    const result = runCentury(1);
    // 人口会先增长，超出 80 个农业岗位的承载力后靠"供养压力→流失"回落，
    // 因此百年末应稳定在承载力附近，而不是无限增长或归零。
    expect(result.finalPopulation).toBeGreaterThan(60);
    expect(result.finalPopulation).toBeLessThan(160);
    // 收敛完成后（最后一年）不再断粮
    expect(result.lastYearShortage).toBe(0);
    expect(result.finalFood).toBeGreaterThan(0);
  });
});
