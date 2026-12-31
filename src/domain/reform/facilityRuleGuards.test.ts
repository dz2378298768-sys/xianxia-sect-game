import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { computeMaintenance } from '@/domain/balance';
import {
  createStandardFacilities,
  deriveFacilityRuleFromBuilding,
  facilitiesFromBuildings,
  facilityRule,
  standardFacilityRule,
} from './facilities';

/**
 * 阶段 5b「facilityRule 统一」守卫：
 * 结论：`BUILDING_CONFIGS`（产出/容量）+ `computeMaintenance`（月维护）是唯一数值源；
 * 六字段 `FacilityRule` 只是派生视图——不手写数字、不落盘，维护费口径与主线结算完全一致。
 */
describe('5b 设施规则派生自建筑配置', () => {
  it('deriveFacilityRuleFromBuilding 的 maintenance 直接等于传入的月维护费，不再二次 /3', () => {
    for (const type of ['material_workshop', 'herb_garden', 'logistics_hall', 'pill_hall', 'spirit_farm'] as const) {
      const config = BUILDING_CONFIGS[type];
      const monthly = computeMaintenance(type, 1);
      const rule = deriveFacilityRuleFromBuilding({
        discipleCapacity: config.discipleCapacity,
        baseOutput: { ...config.baseOutput },
        maintenance: monthly,
      });
      expect(rule.maintenance, type).toBe(monthly);
      expect(rule.capacity).toBe(config.discipleCapacity);
      expect(rule.laborSlots).toBe(config.discipleCapacity);
    }
  });

  it('非零 baseOutput 全部进入 outputProfile，零值项不出现', () => {
    const config = BUILDING_CONFIGS.material_workshop;
    const rule = deriveFacilityRuleFromBuilding({
      discipleCapacity: config.discipleCapacity,
      baseOutput: { ...config.baseOutput },
      maintenance: computeMaintenance('material_workshop', 1),
    });
    for (const [key, value] of Object.entries(config.baseOutput)) {
      if ((value ?? 0) > 0) expect(rule.outputProfile[key]).toBe(value);
      else expect(rule.outputProfile[key]).toBeUndefined();
    }
  });

  it('标准设施与建筑派生设施的维护费都等于 computeMaintenance（同一口径）', () => {
    const fromBuildings = facilitiesFromBuildings([
      { id: 'b1', type: 'spirit_farm', level: 3, status: 'active' },
      { id: 'b2', type: 'spirit_mine', level: 2, status: 'active' },
      { id: 'b3', type: 'material_workshop', level: 2, status: 'active' },
      { id: 'b4', type: 'herb_garden', level: 1, status: 'active' },
    ]);
    const farm = fromBuildings.find(f => f.id === 'b1');
    const mine = fromBuildings.find(f => f.id === 'b2');
    const workshop = fromBuildings.find(f => f.id === 'b3');
    const garden = fromBuildings.find(f => f.id === 'b4');
    expect(farm?.rule?.maintenance).toBe(computeMaintenance('spirit_farm', 3));
    expect(mine?.rule?.maintenance).toBe(computeMaintenance('spirit_mine', 2));
    expect(workshop?.rule?.maintenance).toBe(computeMaintenance('material_workshop', 2));
    expect(garden?.rule?.maintenance).toBe(computeMaintenance('herb_garden', 1));
    // 规则语言：laborSlots 与容量一致；工坊输入保留
    expect(workshop?.rule?.laborSlots).toBe(workshop?.capacity);
    expect(workshop?.rule?.inputRequirements).toEqual({ iron: 1 });
    // 标准设施规则来自同一构造入口
    for (const facility of createStandardFacilities()) {
      expect(facility.rule).toEqual(standardFacilityRule(facility.type, facility.capacity));
      expect(facilityRule(facility)).toEqual(facility.rule);
    }
  });

  it('规则缺失时 facilityRule 现推兜底，容量取实例容量', () => {
    const bare = { id: 'x', locationId: 'l', type: 'farm' as const, level: 2, capacity: 45, jobSlots: [], resourceLinks: [], efficiency: 1 };
    const rule = facilityRule(bare);
    expect(rule.capacity).toBe(45);
    expect(rule.laborSlots).toBe(standardFacilityRule('farm', 45).laborSlots);
    expect(rule.maintenance).toBe(standardFacilityRule('farm', 45).maintenance);
  });

  it('grep 守卫：facilities.ts 不再出现旧 baseMaintenance 口径与手写 /3 折算', () => {
    const source = readFileSync(join(process.cwd(), 'src/domain/reform/facilities.ts'), 'utf8');
    expect(source.includes('baseMaintenance')).toBe(false);
    expect(/\/\s*3\b/.test(source)).toBe(false);
  });
});
