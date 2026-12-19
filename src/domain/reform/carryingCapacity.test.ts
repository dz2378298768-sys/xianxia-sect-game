import { describe, expect, it } from 'vitest';
import { farmSlotsForLevel, farmCarryingCapacity, STARTING_FARM_LABOR_SLOTS } from './laborRules';
import { facilitiesFromBuildings, createStandardFacilities } from './facilities';
import { settleEconomyMonth } from './economy';
import { createStandardPopulation } from './settlement';

describe('农业承载力随灵田等级/数量扩张', () => {
  it('Lv1 灵田保持基线 60 岗，升级逐级提升', () => {
    expect(farmSlotsForLevel(1)).toBe(STARTING_FARM_LABOR_SLOTS);
    expect(farmSlotsForLevel(2)).toBe(75);
    expect(farmSlotsForLevel(3)).toBe(90);
    expect(farmSlotsForLevel(5)).toBe(120);
  });

  it('缺等级字段的旧建筑按 Lv1 处理，不白屏', () => {
    expect(farmSlotsForLevel(undefined)).toBe(STARTING_FARM_LABOR_SLOTS);
    expect(farmSlotsForLevel(0)).toBe(STARTING_FARM_LABOR_SLOTS);
  });

  it('承载力 = 岗位 × 每岗产粮，随灵田升级线性上升', () => {
    expect(farmCarryingCapacity(farmSlotsForLevel(1))).toBe(240);
    expect(farmCarryingCapacity(farmSlotsForLevel(3))).toBe(360);
    expect(farmCarryingCapacity(farmSlotsForLevel(5))).toBe(480);
  });

  it('设施生成：Lv3 灵田的岗位高于 Lv1，月结产粮随之提升', () => {
    const lv1 = facilitiesFromBuildings([{ id: 'f1', type: 'spirit_farm', level: 1, status: 'active' }]);
    const lv3 = facilitiesFromBuildings([{ id: 'f1', type: 'spirit_farm', level: 3, status: 'active' }]);
    const slots = (fs: typeof lv1) => fs.find(f => f.id === 'farm:main')?.jobSlots?.[0]?.capacity ?? 0;
    expect(slots(lv3)).toBeGreaterThan(slots(lv1));

    const groups = createStandardPopulation();
    const stock = { food: 600, materials: 80, spiritStones: 0 };
    const r1 = settleEconomyMonth({ groups, facilities: lv1, stock });
    const r3 = settleEconomyMonth({ groups, facilities: lv3, stock });
    expect(r3.report.farmWorkers).toBeGreaterThanOrEqual(r1.report.farmWorkers);
  });

  it('多座灵田叠加岗位，承载力随扩建上升', () => {
    const one = facilitiesFromBuildings([{ id: 'f1', type: 'spirit_farm', level: 1, status: 'active' }]);
    const two = facilitiesFromBuildings([
      { id: 'f1', type: 'spirit_farm', level: 1, status: 'active' },
      { id: 'f2', type: 'spirit_farm', level: 1, status: 'active' },
    ]);
    const slots = (fs: typeof one) => fs.find(f => f.id === 'farm:main')?.jobSlots?.[0]?.capacity ?? 0;
    expect(slots(two)).toBe(slots(one) * 2);
  });

  it('标准开局基线不受影响（Lv1 仍是 60 岗 / 240 承载）', () => {
    const standard = createStandardFacilities();
    const farm = standard.find(f => f.id === 'farm:main');
    expect(farm?.jobSlots?.[0]?.capacity).toBe(STARTING_FARM_LABOR_SLOTS);
    expect(farmCarryingCapacity(STARTING_FARM_LABOR_SLOTS)).toBe(240);
  });
});
