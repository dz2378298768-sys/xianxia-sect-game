import { describe, expect, it } from 'vitest';
import {
  addMonths, consumeMaterials, createOrderOffers, materialsAvailable, orderProgressPerMonth,
  orderTemplateCount, ORDER_TEMPLATE_KEYS,
} from './productionOrders';
import type { Building } from '@/types/building';

const building = (overrides: Partial<Building> = {}): Building => ({
  id: 'herb:1', type: 'herb_garden', level: 1,
  status: 'active', elderBonus: 0,
  assignedDisciples: [], laborSlots: 10, assignedLabor: 5, managerId: null,
  ...overrides,
});

describe('第二阶段：生产订单', () => {
  it('正确计算跨年截止月份', () => expect(addMonths({ year: 1, month: 11 }, 3)).toEqual({ year: 2, month: 2 }));
  it('接单时材料必须足够且只扣除订单所需', () => {
    const need = { herbs: 6, iron: 2 };
    expect(materialsAvailable({ herbs: 6, iron: 3 }, need)).toBe(true);
    expect(materialsAvailable({ herbs: 5, iron: 3 }, need)).toBe(false);
    expect(consumeMaterials({ herbs: 8, iron: 3, paper: 1 }, need)).toEqual({ herbs: 2, iron: 1, paper: 1 });
  });
  it('D3 定案：Lv1 设计容量满员 = 1.0/月，升级不加人只增不减（去空间化后无运输倍率）', () => {
    // 药园 Lv1 设计容量 8：5 名在岗 = 0.625/月；升级 Lv2 后等级加成 ×1.25，容量扩张不惩罚现有人手
    expect(orderProgressPerMonth(building())).toBeCloseTo(0.625);
    expect(orderProgressPerMonth(building({ level: 2 }))).toBeCloseTo(0.78125);
    const full = building({ assignedLabor: 0, assignedDisciples: Array.from({ length: 8 }, (_, i) => `d${i}`) });
    expect(orderProgressPerMonth(full)).toBeCloseTo(1);
    expect(orderProgressPerMonth({ ...full, level: 3 })).toBeCloseTo(1.5);
    expect(orderProgressPerMonth(building({ type: 'pill_hall', assignedLabor: 0, assignedDisciples: ['d1'] }))).toBeCloseTo(0.1);
    expect(orderProgressPerMonth(building({ assignedLabor: 0, assignedDisciples: [] }))).toBe(0);
    expect(orderProgressPerMonth(building({ level: 5, assignedDisciples: Array.from({ length: 40 }, (_, i) => `d${i}`) }))).toBeLessThanOrEqual(2);
  });
  it('D3 期限：10 张模板满员 Lv1 均满足 requiredUnits + 1 ≤ durationMonths', () => {
    const deadlines: Record<string, number> = {
      青木堂急单: 4, 玄铁矿契: 3, 百草堂药散: 5, 云纹纸契: 4, 山麓粮行: 4,
      百炼钢盟: 4, 云溪丹阁: 4, 铸剑山庄: 4, 护山符约: 4, 灵兽铃契: 4,
    };
    const seen = new Set<string>();
    for (let m = 0; m < 10; m++) {
      const offers = createOrderOffers(addMonths({ year: 1, month: 1 }, m));
      for (const offer of offers) {
        expect(offer.requiredUnits + 1, `${offer.title} 期限过紧`).toBeLessThanOrEqual(deadlines[offer.title]);
        seen.add(offer.title);
      }
    }
    expect(seen.size).toBe(10);
  });
  it('新月委托至少覆盖药园和灵材作坊', () => {
    const offers = createOrderOffers({ year: 1, month: 1 });
    expect(offers.map(o => o.buildingType)).toEqual(expect.arrayContaining(['herb_garden', 'material_workshop']));
    expect(offers.every(o => o.status === 'offered' && o.progress === 0)).toBe(true);
  });
  it('委托模板共 10 张：每期 5 单（2 常驻 + 3 轮换），按月轮转覆盖全部模板', () => {
    expect(orderTemplateCount()).toBe(10);
    expect(new Set(ORDER_TEMPLATE_KEYS).size).toBe(10);
    const seen = new Set<string>();
    for (let month = 0; month < 10; month++) {
      const date = addMonths({ year: 1, month: 1 }, month);
      const offers = createOrderOffers(date);
      expect(offers).toHaveLength(5);
      // id 按月唯一，默认选项合法
      expect(new Set(offers.map(o => o.id)).size).toBe(5);
      for (const offer of offers) {
        expect(offer.requiredUnits).toBeGreaterThan(0);
        expect(offer.rewardSpiritStones).toBeGreaterThan(0);
        expect(offer.rewardReputation).toBeGreaterThan(0);
        expect(Object.values(offer.materials).every(n => (n ?? 0) > 0)).toBe(true);
        expect(offer.deadline.year * 12 + offer.deadline.month).toBeGreaterThan(date.year * 12 + date.month);
        seen.add(offer.title);
      }
    }
    // 10 个月轮转后，10 张模板的标题都出现过
    expect(seen.size).toBe(10);
  });
});
