import { describe, it, expect } from 'vitest';
import { BUILDING_CONFIGS } from '@/data/buildings';
import type { Building, BuildingType } from '@/types/building';
import { getBuildingCapacityAtLevel, refreshBuildingFromConfig } from '@/domain/buildingConfigRefresh';

function staleBuilding(type: BuildingType, level = 1, overrides: Partial<Building> = {}): Building {
  return {
    id: `${type}-legacy`,
    type,
    name: '旧名字',
    level,
    maxLevel: 99,
    status: 'active',
    baseOutput: { spiritStones: -1 },
    upgradeCosts: [{ spiritStones: 0 }],
    elderBonus: 7,
    discipleCapacity: 999,
    assignedDisciples: ['d1', 'd2'],
    laborSlots: 4,
    assignedLabor: 2,
    managerId: 'm1',
    managerLocked: true,
    description: '旧描述',
    category: 'special',
    primaryOutput: 'reputation',
    buildCost: { spiritStones: 1 },
    productionTargets: [{ pillType: 'qi_gathering_pill' }],
    contributionSettings: { monthlyGainPerDisciple: 3 },
    ...overrides,
  } as Building;
}

describe('阶段 4a 建筑配置重刷（refreshBuildingFromConfig）', () => {
  it('配置副本字段全部换回当前 BUILDING_CONFIGS，实例状态原样保留', () => {
    const config = BUILDING_CONFIGS.pill_hall;
    const before = staleBuilding('pill_hall');
    const after = refreshBuildingFromConfig(before);

    expect(after.name).toBe(config.name);
    expect(after.maxLevel).toBe(config.maxLevel);
    expect(after.baseOutput).toEqual(config.baseOutput);
    expect(after.baseOutput).not.toBe(config.baseOutput); // 不能把实例直接指向配置对象
    expect(after.upgradeCosts).toBe(config.upgradeCosts);
    expect(after.description).toBe(config.description);
    expect(after.category).toBe(config.category);
    expect(after.primaryOutput).toBe(config.primaryOutput);
    expect(after.buildCost).toBe(config.buildCost);
    expect(after.minDiscipleStatus).toBe(config.minDiscipleStatus);
    expect(after.monthlyContributionCost).toBe(config.monthlyContributionCost);
    expect(after.unlockRequirement).toBe(config.unlockRequirement);

    // 实例状态不动
    expect(after.id).toBe('pill_hall-legacy');
    expect(after.status).toBe('active');
    expect(after.level).toBe(1);
    expect(after.assignedDisciples).toEqual(['d1', 'd2']);
    expect(after.laborSlots).toBe(4);
    expect(after.assignedLabor).toBe(2);
    expect(after.managerId).toBe('m1');
    expect(after.managerLocked).toBe(true);
    expect(after.elderBonus).toBe(7);
    expect(after.productionTargets).toEqual([{ pillType: 'qi_gathering_pill' }]);
    expect(after.contributionSettings).toEqual({ monthlyGainPerDisciple: 3 });
    // 入参不被修改
    expect(before.name).toBe('旧名字');
  });

  it('配置删掉的 discipleEffect 也不会在实例上留旧副本', () => {
    const before = staleBuilding('pill_hall', 1, {
      discipleEffect: { type: 'contribution', description: '旧效果' },
    });
    const config = BUILDING_CONFIGS.pill_hall;
    const after = refreshBuildingFromConfig(before);
    if (config.discipleEffect) expect(after.discipleEffect).toEqual(config.discipleEffect);
    else expect(after.discipleEffect).toBeUndefined();
  });

  it('容量按等级口径重算：居所按等级表、洞府封顶、演武场查表、其余每级 +10', () => {
    expect(getBuildingCapacityAtLevel('outer_residence', 10)).toBe(100);
    expect(getBuildingCapacityAtLevel('inner_residence', 3)).toBe(30);
    expect(getBuildingCapacityAtLevel('core_residence', 1)).toBe(10);
    expect(getBuildingCapacityAtLevel('cave_mansion', 1)).toBe(1);
    expect(getBuildingCapacityAtLevel('cave_mansion', 3)).toBe(5);
    expect(getBuildingCapacityAtLevel('cave_mansion', 9)).toBe(9); // 超出 5 级按 5 级封顶
    expect(getBuildingCapacityAtLevel('training_ground', 1)).toBe(5);
    expect(getBuildingCapacityAtLevel('training_ground', 2)).toBe(8);
    expect(getBuildingCapacityAtLevel('training_ground', 3)).toBe(12);
    expect(getBuildingCapacityAtLevel('pill_hall', 1)).toBe(BUILDING_CONFIGS.pill_hall.discipleCapacity);
    expect(getBuildingCapacityAtLevel('pill_hall', 2)).toBe(BUILDING_CONFIGS.pill_hall.discipleCapacity + 10);

    const lvl5Residence = refreshBuildingFromConfig(staleBuilding('outer_residence', 5));
    expect(lvl5Residence.discipleCapacity).toBe(50);
    const lvl2Pill = refreshBuildingFromConfig(staleBuilding('pill_hall', 2));
    expect(lvl2Pill.discipleCapacity).toBe(BUILDING_CONFIGS.pill_hall.discipleCapacity + 10);
    const lvl3Ground = refreshBuildingFromConfig(staleBuilding('training_ground', 3));
    expect(lvl3Ground.discipleCapacity).toBe(12);
    const lvl0Beast = refreshBuildingFromConfig(staleBuilding('spirit_beast_garden', 1));
    expect(lvl0Beast.discipleCapacity).toBe(BUILDING_CONFIGS.spirit_beast_garden.discipleCapacity);
  });

  it('零容量建筑（不驻守弟子）升级后容量仍为 0', () => {
    const zeroType = (Object.keys(BUILDING_CONFIGS) as BuildingType[])
      .find(t => BUILDING_CONFIGS[t].discipleCapacity === 0 && !['cave_mansion'].includes(t))!;
    expect(zeroType).toBeTruthy();
    expect(getBuildingCapacityAtLevel(zeroType, 3)).toBe(0);
  });

  it('未知建筑类型不抛异常，原样返回', () => {
    const unknown = staleBuilding('pill_hall', 1, { type: 'ghost_hall' as BuildingType, name: '幽灵堂' });
    expect(refreshBuildingFromConfig(unknown)).toBe(unknown);
  });
});
