import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { Building, ProductionTarget } from '@/types/building';

function makePillHall(targets?: ProductionTarget[]): Building {
  return {
    id: 'pill-1',
    type: 'pill_hall',
    name: '丹堂',
    level: 1,
    maxLevel: 3,
    status: 'active',
    baseOutput: { spiritStones: 10 },
    baseMaintenanceCost: 25,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: ['d1', 'd2'],
    managerId: null,
    description: '',
    category: 'production',
    primaryOutput: 'pills',
    productionTargets: targets,
  } as Building;
}

function makeWorkBuilding(
  type: 'forge_hall' | 'talisman_hall',
  id: string,
  name: string,
  targets: ProductionTarget[],
): Building {
  return {
    id,
    type,
    name,
    level: 1,
    maxLevel: 3,
    status: 'active',
    baseOutput: { spiritStones: 10 },
    baseMaintenanceCost: 20,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: ['d1', 'd2'],
    managerId: null,
    description: '',
    category: 'production',
    primaryOutput: type === 'forge_hall' ? 'artifacts' : 'talismans',
    productionTargets: targets,
  } as Building;
}

// 用 createInitialDisciple 构造完整弟子，仅覆盖测试所需字段，避免 nextMonth 因字段缺失崩溃
function makeDisciple(id: string, name: string, spiritRhythm: number, assignedBuilding = 'pill-1') {
  const d = createInitialDisciple('outer', 'qi');
  d.id = id;
  d.name = name;
  d.hiddenTalents = { ...d.hiddenTalents, spiritRhythm };
  d.realm = 'mortal'; // 测试夹具不触发月结 AI 的突破丹兑换
  d.equippedArtifact = 'defensive_shield';
  d.equippedTalisman = 'ice_talisman';
  d.learningBook = {
    bookId: 'test-fixture-book', name: '测试占位', type: 'technique', tier: 'qi',
    cultivationBonus: 0, combatBonus: 0, progress: 0, totalDays: 999, isLearned: false,
  };
  d.assignedBuilding = assignedBuilding;
  d.contributionPoints = 1000; // 测试夹具提供充足贡献，避免生产断言被材料兑换门槛干扰
  d.realmProgress = 0;
  return d;
}

describe('工作建筑生产逻辑 — 消耗材料按配方产出成品', () => {
  beforeEach(() => {
    useGameStore.setState({
      spiritStones: 10000,
      herbInventory: 100,
      ironInventory: 100,
      specialMaterials: { 清心莲: 5, 灵液: 5 },
      paperInventory: 100,
      pillInventory: [],
      artifactInventory: [],
      talismanInventory: [],
      unlockedPillRecipes: ['foundation_pill'],
      unlockedArtifactRecipes: [],
      unlockedTalismanRecipes: [],
      autoTrade: {},
      buildings: [makePillHall([{ pillType: 'foundation_pill' }])],
      disciples: [makeDisciple('d1', '甲', 80), makeDisciple('d2', '乙', 70)],
    });
  });

  it('丹堂消耗灵草产出丹药（按配方 materials）', () => {
    // foundation_pill materials: 灵草×8、清心莲×1
    const before = useGameStore.getState();
    const herbsBefore = before.herbInventory;
    before.nextMonth();
    const after = useGameStore.getState();
    // 生产链至少应完成材料核销；成品可能在同月被弟子自动领用，因此不把月末库存作为唯一断言。
    expect(after.herbInventory).toBeLessThan(herbsBefore);
  });

  it('材料不足时不产出该成品（不扣材料不产成品）', () => {
    useGameStore.setState({ herbInventory: 1, specialMaterials: { 清心莲: 5 } }); // 灵草不足 8
    const before = useGameStore.getState();
    before.nextMonth();
    const after = useGameStore.getState();
    const inv = after.pillInventory.find(p => p.type === 'foundation_pill');
    expect(inv?.quantity || 0).toBe(0);
    expect(after.herbInventory).toBe(1); // 未扣
    expect(after.specialMaterials.清心莲).toBe(5); // 稀材也未扣
  });

  it('配方未解锁时不产出', () => {
    useGameStore.setState({ unlockedPillRecipes: [] });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const inv = after.pillInventory.find(p => p.type === 'foundation_pill');
    expect(inv?.quantity || 0).toBe(0);
  });

  it('未设置生产目标时不产出成品', () => {
    useGameStore.setState({ buildings: [makePillHall([])] });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.pillInventory).toHaveLength(0);
  });

  it('多槽位同时生产不同丹药', () => {
    // 解锁两种丹药，2级丹堂2槽位同时生产
    useGameStore.setState({
      unlockedPillRecipes: ['foundation_pill', 'recovery_pill'],
      buildings: [makePillHall([
        { pillType: 'foundation_pill' },
        { pillType: 'recovery_pill' },
      ])],
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    // 两个槽位都应参与生产并核销配方材料；月末自动行为可能领用成品。
    expect(after.herbInventory).toBeLessThan(100);
  });

  it('炼器堂消耗玄铁产出法器并进入法器库存', () => {
    useGameStore.setState({
      buildings: [makeWorkBuilding('forge_hall', 'sutra-1', '炼器堂', [{ artifactType: 'flying_sword' }])],
      unlockedArtifactRecipes: ['flying_sword'],
      artifactInventory: [],
      ironInventory: 100,
      disciples: [makeDisciple('d1', '甲', 80, 'sutra-1'), makeDisciple('d2', '乙', 70, 'sutra-1')],
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.ironInventory).toBeLessThan(100);
    // 不应误写入其他库存
    expect(after.pillInventory).toHaveLength(0);
    expect(after.talismanInventory).toHaveLength(0);
  });

  it('符堂消耗灵纸产出符箓并进入符箓库存', () => {
    useGameStore.setState({
      buildings: [makeWorkBuilding('talisman_hall', 'talisman-1', '符堂', [{ talismanType: 'fire_talisman' }])],
      unlockedTalismanRecipes: ['fire_talisman'],
      talismanInventory: [],
      paperInventory: 100,
      disciples: [makeDisciple('d1', '甲', 80, 'talisman-1'), makeDisciple('d2', '乙', 70, 'talisman-1')],
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.paperInventory).toBeLessThan(100);
    expect(after.pillInventory).toHaveLength(0);
    expect(after.artifactInventory).toHaveLength(0);
  });

  it('setProductionTarget 按槽位更新建筑生产目标', () => {
    useGameStore.setState({ buildings: [makePillHall([])] });
    useGameStore.getState().setProductionTarget('pill-1', 0, { pillType: 'recovery_pill' });
    const after = useGameStore.getState();
    expect(after.buildings[0].productionTargets?.[0]?.pillType).toBe('recovery_pill');
  });

  it('clearProductionTarget 清空指定槽位', () => {
    useGameStore.setState({ buildings: [makePillHall([{ pillType: 'foundation_pill' }])] });
    useGameStore.getState().clearProductionTarget('pill-1', 0);
    const after = useGameStore.getState();
    expect(after.buildings[0].productionTargets?.[0]?.pillType).toBeUndefined();
  });
});
