import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { Building, ProductionTarget } from '@/types/building';

function makeCraftHall(
  type: 'pill_hall' | 'forge_hall' | 'talisman_hall',
  targets: ProductionTarget[],
  status: 'active' | 'inactive' = 'active',
): Building {
  const primary = type === 'pill_hall' ? 'pills' : type === 'forge_hall' ? 'artifacts' : 'talismans';
  return {
    id: 'hall-1',
    type,
    name: type === 'pill_hall' ? '丹堂' : type === 'forge_hall' ? '炼器堂' : '符堂',
    level: 2,
    maxLevel: 3,
    status,
    baseOutput: { spiritStones: 10 },
    baseMaintenanceCost: 20,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: ['d1', 'd2'],
    managerId: null,
    description: '',
    category: 'production',
    primaryOutput: primary,
    productionTargets: targets,
  } as Building;
}

function makeDisciple(id: string, assignedBuilding = 'hall-1') {
  const d = createInitialDisciple('outer', 'qi');
  d.id = id;
  d.realm = 'mortal';
  d.assignedBuilding = assignedBuilding;
  d.contributionPoints = 1000;
  return d;
}

describe('craftNow — 手动开炉立即炼制一次', () => {
  beforeEach(() => {
    useGameStore.setState({
      spiritStones: 10000,
      herbInventory: 100,
      ironInventory: 100,
      paperInventory: 100,
      specialMaterials: { 清心莲: 5 },
      pillInventory: [],
      artifactInventory: [],
      talismanInventory: [],
      unlockedPillRecipes: ['foundation_pill', 'recovery_pill'],
      unlockedArtifactRecipes: ['flying_sword'],
      unlockedTalismanRecipes: ['fire_talisman'],
      autoTrade: {},
      buildings: [makeCraftHall('pill_hall', [{ pillType: 'foundation_pill' }])],
      disciples: [makeDisciple('d1'), makeDisciple('d2')],
      notifications: [],
      year: 1,
      month: 1,
    });
  });

  it('成功开炉：产出入库、扣减原料、给出成功反馈', () => {
    const before = useGameStore.getState();
    const herbsBefore = before.herbInventory;
    const result = before.craftNow('hall-1');
    const after = useGameStore.getState();

    expect(result.ok).toBe(true);
    expect(result.produced?.length).toBeGreaterThan(0);
    expect(after.herbInventory).toBeLessThan(herbsBefore);
    expect(after.specialMaterials.清心莲).toBeLessThan(5);
    const inv = after.pillInventory.find(p => p.type === 'foundation_pill');
    expect(inv?.quantity).toBeGreaterThan(0);
    expect(result.produced?.[0].name).toBe('筑基丹');
    expect(after.notifications.some(n => n.title === '开炉成')).toBe(true);
  });

  it('炼器堂开炉产出法器进入法器库存，不误写丹药', () => {
    useGameStore.setState({
      buildings: [makeCraftHall('forge_hall', [{ artifactType: 'flying_sword' }])],
      ironInventory: 100,
      artifactInventory: [],
    });
    const result = useGameStore.getState().craftNow('hall-1');
    const after = useGameStore.getState();
    expect(result.ok).toBe(true);
    expect(after.ironInventory).toBeLessThan(100);
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity).toBeGreaterThan(0);
    expect(after.pillInventory).toHaveLength(0);
  });

  it('符堂开炉产出符箓进入符箓库存，不误写法器', () => {
    useGameStore.setState({
      buildings: [makeCraftHall('talisman_hall', [{ talismanType: 'fire_talisman' }])],
      paperInventory: 100,
      talismanInventory: [],
    });
    const result = useGameStore.getState().craftNow('hall-1');
    const after = useGameStore.getState();
    expect(result.ok).toBe(true);
    expect(after.paperInventory).toBeLessThan(100);
    expect(after.talismanInventory.find(t => t.type === 'fire_talisman')?.quantity).toBeGreaterThan(0);
    expect(after.artifactInventory).toHaveLength(0);
  });

  it('未设置生产目标时失败并给出原因', () => {
    useGameStore.setState({ buildings: [makeCraftHall('pill_hall', [])] });
    const before = useGameStore.getState();
    const result = before.craftNow('hall-1');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('生产目标');
    expect(useGameStore.getState().herbInventory).toBe(before.herbInventory);
  });

  it('没有在岗弟子时失败并给出原因', () => {
    useGameStore.setState({
      buildings: [{ ...makeCraftHall('pill_hall', [{ pillType: 'foundation_pill' }]), assignedDisciples: [] }],
    });
    const result = useGameStore.getState().craftNow('hall-1');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('在岗弟子');
  });

  it('停运的堂口不能开炉', () => {
    useGameStore.setState({ buildings: [makeCraftHall('pill_hall', [{ pillType: 'foundation_pill' }], 'inactive')] });
    const result = useGameStore.getState().craftNow('hall-1');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('停运');
  });

  it('原料不足时失败、不扣库存、给出原因', () => {
    useGameStore.setState({ herbInventory: 0 });
    const before = useGameStore.getState();
    const result = before.craftNow('hall-1');
    const after = useGameStore.getState();
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('未能开炉');
    expect(after.herbInventory).toBe(before.herbInventory);
    expect(after.pillInventory).toHaveLength(0);
  });

  it('非加工建筑拒绝开炉', () => {
    useGameStore.setState({
      buildings: [{ ...makeCraftHall('pill_hall', [{ pillType: 'foundation_pill' }]), type: 'herb_garden', name: '灵田' } as Building],
    });
    const result = useGameStore.getState().craftNow('hall-1');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('只有丹堂');
  });

  it('配方未解锁时失败', () => {
    useGameStore.setState({
      unlockedPillRecipes: [],
      buildings: [makeCraftHall('pill_hall', [{ pillType: 'foundation_pill' }])],
    });
    const before = useGameStore.getState();
    const result = before.craftNow('hall-1');
    const after = useGameStore.getState();
    expect(result.ok).toBe(false);
    expect(after.herbInventory).toBe(before.herbInventory);
  });
});
