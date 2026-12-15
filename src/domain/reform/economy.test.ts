import { describe, expect, it } from 'vitest';
import { settleEconomyMonth, normalizeEconomySettlement } from './economy';
import { createStandardFacilities } from './facilities';
import { createStandardPopulation } from './settlement';
import { populationTotal } from './population';
import { movePopulationJob, prioritizeFoodLabor } from './laborRules';

describe('设施与经济月结算', () => {
  it('百人开局粮食需求全员计入，农田产出只按实际务农班次', () => {
    const result = settleEconomyMonth({
      groups: createStandardPopulation(10),
      facilities: createStandardFacilities(),
      stock: { food: 150, materials: 10, spiritStones: 20 },
      namedPopulation: 10,
    });
    expect(result.report.population).toBe(100);
    expect(result.report.housingShortage).toBe(0);
    expect(result.report.workerCount).toBe(44);
    expect(result.report.foodConsumed).toBe(100);
    expect(result.report.farmWorkers).toBe(32);
    expect(result.report.foodProduced).toBe(128);
    expect(result.stock.food).toBe(178);
    expect(result.report.servantWorkers).toBe(12);
    expect(result.report.spiritStoneIncome).toBe(36);
    expect(result.report.servantWages).toBe(4.8);
    expect(result.stock.spiritStones).toBeCloseTo(51.2);
  });

  it('五名成年农工调去接工：粮食少20、劳务收入多15、工钱多2', () => {
    const groups = createStandardPopulation(10);
    const mortal = groups.find(group => group.identity === 'mortal')!;
    const shifted = movePopulationJob(groups, mortal.id, 'servant_work', 5);
    expect(shifted.moved).toBe(5);
    expect(shifted.groups.reduce((sum, group) => sum + populationTotal(group), 0)).toBe(groups.reduce((sum, group) => sum + populationTotal(group), 0));
    const before = settleEconomyMonth({ groups, facilities: createStandardFacilities(), stock: { food: 600, materials: 80, spiritStones: 0 }, namedPopulation: 10 });
    const after = settleEconomyMonth({ groups: shifted.groups, facilities: createStandardFacilities(), stock: { food: 600, materials: 80, spiritStones: 0 }, namedPopulation: 10 });
    expect(before.report.foodProduced - after.report.foodProduced).toBe(20);
    expect(after.report.spiritStoneIncome - before.report.spiritStoneIncome).toBe(15);
    expect(after.report.servantWages - before.report.servantWages).toBe(2);
  });

  it('设施和粮食不足会先降低效率、健康与士气，并留下解释', () => {
    const groups = createStandardPopulation(10);
    groups[0].assignedFacilityId = 'workshop:main';
    groups[0].assignedJobType = 'crafting';
    const result = settleEconomyMonth({
      groups,
      facilities: [{ id: 'residence:small', locationId: 'sect:valley', type: 'residence', level: 1, capacity: 60, jobSlots: [], resourceLinks: ['housing'], efficiency: 1 }],
      stock: { food: 20, materials: 0, spiritStones: 0 },
    });
    // 夹具里只有一间 60 容量居所、没有农田：90名普通成员 → 缺30床；加10名苗子后总需粮100。
    expect(result.report.housingShortage).toBe(30);
    expect(result.report.foodProduced).toBe(0);
    expect(result.report.foodShortage).toBe(70);
    expect(result.report.efficiency).toBeLessThan(1);
    expect(result.report.healthAfter).toBeLessThan(result.report.healthBefore);
    expect(result.report.moraleAfter).toBeLessThan(result.report.moraleBefore);
    expect(result.report.explanations.length).toBeGreaterThanOrEqual(3);
  });

  it('岗位容量不足时只计算可工作的劳动力，不假装满员产出', () => {
    const groups = createStandardPopulation();
    const facilities = createStandardFacilities().map(facility => facility.id === 'farm:main'
      ? { ...facility, jobSlots: [{ ...facility.jobSlots[0], capacity: 10 }] }
      : facility);
    const result = settleEconomyMonth({ groups, facilities, stock: { food: 100, materials: 10, spiritStones: 0 } });
    expect(result.report.workerCount).toBe(22); // 农田10、杂役12，不重叠计数
    expect(result.report.farmWorkers).toBe(10);
    expect(result.report.foodProduced).toBe(40);
  });

  it('粮仓低位时只把闲置劳力补入农务，并保留已有杂役安排', () => {
    const groups = createStandardPopulation();
    const mortal = groups.find(group => group.identity === 'mortal')!;
    const shifted = movePopulationJob(groups, mortal.id, 'servant_work', 8);
    const result = prioritizeFoodLabor(shifted.groups, createStandardFacilities(), 0, 0);
    expect(result.moved).toBeGreaterThan(0);
    expect(result.groups.filter(group => group.assignedJobType === 'servant_work').reduce((sum, group) => sum + populationTotal(group), 0)).toBeGreaterThanOrEqual(8);
    expect(result.targetFarmers).toBeGreaterThan(0);
  });

  it('第三步：标准设施连跑 120 月，粮仓不枯竭（农业岗位自我供养）', () => {
    let stock = { food: 600, materials: 80, spiritStones: 0 };
    const facilities = createStandardFacilities();
    const groups = createStandardPopulation();
    let everShorted = false;
    for (let i = 0; i < 120; i++) {
      const result = settleEconomyMonth({ groups, facilities, stock });
      stock = result.stock;
      if (result.report.foodShortage > 0) everShorted = true;
    }
    expect(everShorted).toBe(false); // 全程无断粮
    expect(stock.food).toBeGreaterThan(0);
  });
});

describe('旧档经济规整（白屏回归）', () => {
  it('缺 foodProduced 等新字段的旧档被补齐为安全数值，不再 undefined', () => {
    const legacy = {
      stock: { food: 500, materials: 79, spiritStones: 980 },
      report: { population: 100, foodConsumed: 100, foodShortage: 0 }, // 无 foodProduced / health 等
    } as never;
    const fixed = normalizeEconomySettlement(legacy);
    expect(fixed).not.toBeNull();
    expect(fixed!.report.foodProduced).toBe(0);
    expect(fixed!.report.foodConsumed).toBe(100);
    expect(typeof fixed!.report.foodProduced.toFixed(0)).toBe('string'); // 可安全 .toFixed
    expect(fixed!.report.moraleAfter).toBe(100);
    expect(fixed!.report.explanations).toEqual([]);
    expect(fixed!.report.warningMonthsOfFood).toBeNull();
  });

  it('空值与无效输入安全降级', () => {
    expect(normalizeEconomySettlement(null)).toBeNull();
    expect(normalizeEconomySettlement(undefined)).toBeNull();
    const fixed = normalizeEconomySettlement({ report: { foodProduced: Number.NaN } } as never);
    expect(fixed!.report.foodProduced).toBe(0);
  });
});
