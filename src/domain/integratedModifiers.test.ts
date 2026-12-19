import { describe, expect, it } from 'vitest';
import type { Building } from '@/types/building';
import { calculateIntegratedModifiers, buildingIntegratedOutputMultiplier, logisticsMaintenanceDiscount } from './integratedModifiers';
import { createEmptySectSpace, tryPlaceFacility } from '@/store/spaceBridge';
import type { SectSpaceState } from '@/types/space';
import type { FactionState } from '@/types/faction';

const emptyFactions: FactionState = { factions: [], incidents: [], appointmentLog: [] };

function spaceWith(blueprintId: string, plots: string[], level = 1): SectSpaceState {
  const placed = tryPlaceFacility(createEmptySectSpace(), {
    facilityId: `test:${blueprintId}`, blueprintId, plotIds: plots, date: { year: 1, month: 1 }, level,
  });
  if (!placed.ok) throw new Error(placed.reason);
  return placed.space;
}

describe('后勤署维护折扣', () => {
  it('没有后勤署时折扣恒为 1，开局基线不漂移', () => {
    expect(logisticsMaintenanceDiscount({})).toBe(1);
    expect(logisticsMaintenanceDiscount({ servant_hall: 3 })).toBe(1);
  });

  it('有后勤署时按等级递减维护', () => {
    expect(logisticsMaintenanceDiscount({ logistics_hall: 1 })).toBeCloseTo(0.96);
    expect(logisticsMaintenanceDiscount({ logistics_hall: 2 })).toBeCloseTo(0.93);
    expect(logisticsMaintenanceDiscount({ logistics_hall: 3 })).toBeCloseTo(0.90);
  });

  it('折扣有 15% 上限，不会把维护打到负数', () => {
    expect(logisticsMaintenanceDiscount({ logistics_hall: 9 })).toBeGreaterThanOrEqual(0.85);
    expect(logisticsMaintenanceDiscount({ logistics_hall: 9 })).toBeCloseTo(0.85);
  });

  it('后勤署通过建筑事实进入维护乘数，无后勤署建筑时乘数不变', () => {
    const base = calculateIntegratedModifiers({
      space: createEmptySectSpace(), factionState: emptyFactions, population: 12,
      buildings: [{ id: 'b1', type: 'servant_hall', level: 1, status: 'active' } as unknown as Building],
    });
    expect(base.maintenanceMultiplier).toBe(1);
    const withHall = calculateIntegratedModifiers({
      space: createEmptySectSpace(), factionState: emptyFactions, population: 12,
      buildings: [
        { id: 'b1', type: 'servant_hall', level: 1, status: 'active' } as unknown as Building,
        { id: 'b2', type: 'logistics_hall', level: 1, status: 'active' } as unknown as Building,
      ],
    });
    expect(withHall.maintenanceMultiplier).toBeCloseTo(0.96);
  });
});

describe('统一经营修正层', () => {
  it('没有空间或派系数据时维持旧经营基线', () => {
    const result = calculateIntegratedModifiers({ space: createEmptySectSpace(), factionState: emptyFactions, population: 12 });
    expect(result.outputMultiplier).toBe(1);
    expect(result.maintenanceMultiplier).toBe(1);
  });

  it('空间岗位不足只写提示，不降低既有产出基线（避免设施一多全宗变慢）', () => {
    const result = calculateIntegratedModifiers({
      space: spaceWith('spirit_farm', ['valley:0,0', 'valley:1,0']),
      factionState: emptyFactions,
      population: 10,
      availableLabor: 5,
    });
    expect(result.laborRatio).toBeLessThan(1);
    // 产出基线保持 1：产出由建筑在岗弟子决定，不由全宗劳力缺口打折。
    expect(result.outputMultiplier).toBe(1);
    expect(buildingIntegratedOutputMultiplier(result, 'servant_hall')).toBe(1);
    expect(result.warnings.some(w => w.includes('空间岗位缺口'))).toBe(true);
  });

  it('升级过的同类设施给对应建筑小幅加成，且有上限；1 级设施不改变基线', () => {
    const level1 = calculateIntegratedModifiers({
      space: spaceWith('pill_hall', ['valley:0,0', 'valley:1,0'], 1),
      factionState: emptyFactions,
      population: 10,
      availableLabor: 10,
    });
    expect(buildingIntegratedOutputMultiplier(level1, 'pill_hall')).toBe(1);

    const level2 = calculateIntegratedModifiers({
      space: spaceWith('pill_hall', ['valley:0,0', 'valley:1,0'], 2),
      factionState: emptyFactions,
      population: 10,
      availableLabor: 10,
    });
    expect(buildingIntegratedOutputMultiplier(level2, 'pill_hall')).toBe(1.05);
    expect(buildingIntegratedOutputMultiplier(level2, 'forge_hall')).toBe(1);
  });

  it('五领域政策倍率落到对应月结修正且防务不伪装成建筑产出', () => {
    const base = { space: createEmptySectSpace(), factionState: emptyFactions, population: 12 };
    const growth = calculateIntegratedModifiers({ ...base, policies: { production: 'production_growth', cultivation: 'cultivation_talent', construction: 'construction_expansion', defense: 'defense_readiness', welfare: 'welfare_protection' } });
    expect(growth.outputMultiplier).toBeCloseTo(1.12);
    expect(growth.cultivationMultiplier).toBeCloseTo(1.12);
    expect(growth.constructionMaintenanceMultiplier).toBeCloseTo(1.1);
    expect(growth.defenseMultiplier).toBe(1);
    expect(growth.welfareMultiplier).toBeCloseTo(1.04);
    expect(growth.welfareSatisfactionDelta).toBe(3);
    expect(growth.maintenanceMultiplier).toBeCloseTo(1.08 * 1.1 * 1.04);
  });

  it('低满意派系抬高维护成本并留下治理提示', () => {
    const factions: FactionState = {
      factions: [{ id: 'faction:test', name: '测试派', doctrineTags: [], memberIds: ['a', 'b'], influence: 10, satisfaction: 20, demands: [], stance: 'traditional' }],
      incidents: [], appointmentLog: [],
    };
    const result = calculateIntegratedModifiers({ space: createEmptySectSpace(), factionState: factions, population: 2 });
    expect(result.maintenanceMultiplier).toBeGreaterThan(1);
    expect(result.warnings.some(w => w.includes('派系平均满意度'))).toBe(true);
  });
});
