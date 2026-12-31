import { describe, it, expect, beforeEach } from 'vitest';
import type { Building } from '@/types/building';
import {
  LEGACY_BUILDING_COPY_KEYS,
  stripLegacyBuildingCopies,
  buildingCapacity,
} from './buildingLookup';
import { createInitialBuildings } from '@/utils/gameLogic';
import { useGameStore } from '@/store/gameStore';
import { recommendPlots } from './spacePlanning';
import { BUILDING_CONFIGS } from '@/data/buildings';

/**
 * 「Building 真瘦身」守卫测试：
 * 1) 类型层：Building 的键与 14 个配置副本键交集为 never（若有人把字段加回 Building，tsc 直接报错）；
 * 2) 运行时：开局创建、地图建造、升级/降级均只写实例状态字段，不产生配置副本；
 * 3) 工具函数：stripLegacyBuildingCopies 幂等、不改入参、只剥 14 键不动实例状态。
 */

type AssertNever<T extends never> = T;
type _BuildingHasNoConfigCopies = AssertNever<
  Extract<keyof Building, (typeof LEGACY_BUILDING_COPY_KEYS)[number]>
>;

const FORBIDDEN_COUNT = 14;

function assertPureInstance(b: Building) {
  for (const key of LEGACY_BUILDING_COPY_KEYS) {
    expect(Object.prototype.hasOwnProperty.call(b, key), `${b.id} 含已删除配置副本键 ${key}`).toBe(false);
  }
  // 核心实例字段齐全
  expect(typeof b.id).toBe('string');
  expect(typeof b.type).toBe('string');
  expect(typeof b.level).toBe('number');
  expect(Array.isArray(b.assignedDisciples)).toBe(true);
}

describe('Building 真瘦身守卫', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('守卫宗');
  });

  it('14 个副本字段清单完整且与类型层对齐', () => {
    expect(LEGACY_BUILDING_COPY_KEYS).toHaveLength(FORBIDDEN_COUNT);
    expect(new Set(LEGACY_BUILDING_COPY_KEYS).size).toBe(FORBIDDEN_COUNT);
  });

  it('createInitialBuildings 只创建纯实例字段，容量由 type+level 派生', () => {
    const initial = createInitialBuildings();
    expect(initial.length).toBeGreaterThan(0);
    initial.forEach(assertPureInstance);
    const outer = initial.find(b => b.type === 'outer_residence')!;
    expect(outer.level).toBe(10);
    expect(buildingCapacity(outer)).toBe(100);
  });

  it('placeSectFacility / upgradeBuilding / downgradeBuilding 全程不写入配置副本', () => {
    const state = useGameStore.getState();
    const plots = recommendPlots(state.sectSpace, 'spirit_mine', 1)[0];
    const placed = state.placeSectFacility({
      facilityId: 'mine:slim-guard',
      blueprintId: 'spirit_mine',
      plotIds: plots,
    });
    expect(placed.ok).toBe(true);

    let mine = useGameStore.getState().buildings.find(b => b.id === 'mine:slim-guard')!;
    assertPureInstance(mine);

    useGameStore.setState({ spiritStones: 999999, reputation: 9999 });
    expect(useGameStore.getState().upgradeBuilding('mine:slim-guard')).toBe(true);
    mine = useGameStore.getState().buildings.find(b => b.id === 'mine:slim-guard')!;
    expect(mine.level).toBe(2);
    assertPureInstance(mine);
    expect(buildingCapacity(mine)).toBe(BUILDING_CONFIGS.spirit_mine.discipleCapacity + 10);

    const down = useGameStore.getState().downgradeBuilding('mine:slim-guard');
    expect(down.success).toBe(true);
    mine = useGameStore.getState().buildings.find(b => b.id === 'mine:slim-guard')!;
    expect(mine.level).toBe(1);
    assertPureInstance(mine);
  });

  it('stripLegacyBuildingCopies：幂等剥离全部 14 键、不改入参、保留实例状态', () => {
    const base = createInitialBuildings()[0];
    const legacy = {
      ...base,
      name: '旧名', maxLevel: 99, baseOutput: { spiritStones: 1 }, upgradeCosts: [{ spiritStones: 1 }],
      discipleCapacity: 888, description: '旧', category: 'special', primaryOutput: 'iron',
      buildCost: { spiritStones: 1 }, minDiscipleStatus: 'core', monthlyContributionCost: 5,
      unlockRequirement: { sectLevel: 'known' }, discipleEffect: { mood: 1 },
      facilityRule: { capacity: 1, laborSlots: 1, inputRequirements: {}, outputProfile: {}, maintenance: 0, influenceRadius: 1 },
    } as unknown as Building;

    const stripped = stripLegacyBuildingCopies(legacy);
    assertPureInstance(stripped);
    expect(stripped).toEqual(base);
    // 不改入参
    const rawLegacy = legacy as unknown as Record<string, unknown>;
    expect(rawLegacy.name).toBe('旧名');
    expect(rawLegacy.discipleCapacity).toBe(888);
    // 幂等
    expect(stripLegacyBuildingCopies(stripped)).toEqual(stripped);
  });
});
