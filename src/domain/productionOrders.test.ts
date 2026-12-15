import { describe, expect, it } from 'vitest';
import { addMonths, consumeMaterials, createOrderOffers, materialsAvailable, orderProgressPerMonth } from './productionOrders';
import type { Building } from '@/types/building';

const building = (overrides: Partial<Building> = {}): Building => ({
  id: 'herb:1', type: 'herb_garden', name: '药园', level: 1, maxLevel: 3,
  status: 'active', baseOutput: {}, baseMaintenanceCost: 1, upgradeCosts: [], elderBonus: 0,
  discipleCapacity: 10, assignedDisciples: [], laborSlots: 10, assignedLabor: 5, managerId: null,
  description: '', category: 'production', primaryOutput: 'herbs', ...overrides,
});

describe('第二阶段：生产订单', () => {
  it('正确计算跨年截止月份', () => expect(addMonths({ year: 1, month: 11 }, 3)).toEqual({ year: 2, month: 2 }));
  it('接单时材料必须足够且只扣除订单所需', () => {
    const need = { herbs: 6, iron: 2 };
    expect(materialsAvailable({ herbs: 6, iron: 3 }, need)).toBe(true);
    expect(materialsAvailable({ herbs: 5, iron: 3 }, need)).toBe(false);
    expect(consumeMaterials({ herbs: 8, iron: 3, paper: 1 }, need)).toEqual({ herbs: 2, iron: 1, paper: 1 });
  });
  it('劳力、等级和道路共同决定月进度', () => {
    expect(orderProgressPerMonth(building(), 1)).toBe(0.5);
    expect(orderProgressPerMonth(building({ level: 2 }), 0.5)).toBe(0.3125);
  });
  it('新月委托至少覆盖药园和灵材作坊', () => {
    const offers = createOrderOffers({ year: 1, month: 1 });
    expect(offers.map(o => o.buildingType)).toEqual(expect.arrayContaining(['herb_garden', 'material_workshop']));
    expect(offers.every(o => o.status === 'offered' && o.progress === 0)).toBe(true);
  });
});
