import { describe, it, expect } from 'vitest';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { BuildingTypeNames } from '@/types/building';
import type { BuildingType } from '@/types/building';
import { SECT_DISTRICTS, districtOfBuilding } from '@/domain/sectDistricts';
import { SPECIALTY_BUILDINGS, specialtyMatchesBuilding } from '@/domain/specialty';
import { deriveFacilityRuleFromBuilding, mapLegacyBuildingCategory } from '@/domain/reform/facilities';
import { MAINTENANCE_COST_TABLE, getBaseMaintenanceCost } from '@/utils/gameLogic';
import { computeMaintenance } from '@/domain/balance';

const NEW_TYPES: BuildingType[] = ['herb_garden', 'material_workshop', 'logistics_hall'];

describe('第二步：五类职能新建筑底座', () => {
  it('三座新建筑全部注册到配置表与名称表', () => {
    for (const type of NEW_TYPES) {
      expect(BUILDING_CONFIGS[type]).toBeDefined();
      expect(BuildingTypeNames[type]).toBeTruthy();
    }
  });

  it('三座新建筑已登记进五片区之一（地图上点得开、建得了）', () => {
    for (const type of NEW_TYPES) {
      const district = districtOfBuilding(type);
      expect(district).toBeDefined();
      expect(SECT_DISTRICTS.flatMap(d => d.buildings)).toContain(type);
    }
  });

  it('新建筑产出与职能定位一致', () => {
    expect(BUILDING_CONFIGS.herb_garden.baseOutput.herbs).toBeGreaterThan(0);
    expect(BUILDING_CONFIGS.material_workshop.baseOutput.iron).toBeGreaterThan(0);
    expect(BUILDING_CONFIGS.material_workshop.baseOutput.paper).toBeGreaterThan(0);
    expect(BUILDING_CONFIGS.logistics_hall.baseOutput.spiritStones).toBeGreaterThan(0);
  });

  it('新建筑有非零维护费（不全白嫖）', () => {
    for (const type of NEW_TYPES) {
      expect(MAINTENANCE_COST_TABLE[type]).toBeDefined();
      expect(computeMaintenance(type, 1)).toBeGreaterThan(0);
    }
  });

  it('专精映射覆盖新建筑', () => {
    expect(SPECIALTY_BUILDINGS.alchemy).toContain('herb_garden');
    expect(SPECIALTY_BUILDINGS.forging).toContain('material_workshop');
    expect(SPECIALTY_BUILDINGS.stewardship).toContain('logistics_hall');
    expect(specialtyMatchesBuilding('alchemy', 'herb_garden')).toBe(true);
    expect(specialtyMatchesBuilding('stewardship', 'logistics_hall')).toBe(true);
  });

  it('五类职能分类正确', () => {
    expect(mapLegacyBuildingCategory('herb_garden')).toBe('basic_production');
    expect(mapLegacyBuildingCategory('material_workshop')).toBe('specialized_production');
    expect(mapLegacyBuildingCategory('logistics_hall')).toBe('organization_hub');
  });

  it('六字段规则从主线配置派生，输出与 baseOutput 同源、维护费直接用月维护口径（不再 /3）', () => {
    const config = BUILDING_CONFIGS.material_workshop;
    const rule = deriveFacilityRuleFromBuilding({
      discipleCapacity: config.discipleCapacity,
      baseOutput: { ...config.baseOutput },
      maintenance: computeMaintenance('material_workshop', 1),
    });
    expect(rule.capacity).toBe(config.discipleCapacity);
    expect(rule.laborSlots).toBe(config.discipleCapacity);
    expect(rule.outputProfile.iron).toBe(config.baseOutput.iron);
    expect(rule.outputProfile.paper).toBe(config.baseOutput.paper);
    expect(rule.maintenance).toBe(computeMaintenance('material_workshop', 1));
    expect(rule.maintenance).not.toBe(getBaseMaintenanceCost('material_workshop')); // 月维护 ≠ 原始起价（旧 /3 已被公式吸收）
  });

  it('杂役堂只产灵石，不再混产药材、矿石和灵纸', () => {
    expect(BUILDING_CONFIGS.servant_hall.baseOutput).toEqual({ spiritStones: 40 });
  });
});
