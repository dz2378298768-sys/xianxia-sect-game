import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { getDefaultProductionTargets } from '@/domain/productionDefaults';
import type { Building, ProductionTarget } from '@/types/building';
import type { Disciple } from '@/types/disciple';

const RESIDENCE_TYPES = ['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion'];

function makeHall(type: 'pill_hall' | 'forge_hall' | 'talisman_hall', id: string, targets: ProductionTarget[]): Building {
  const cfg = BUILDING_CONFIGS[type];
  return {
    id,
    type,
    name: cfg.name,
    level: 1,
    maxLevel: cfg.maxLevel,
    status: 'active',
    baseOutput: { ...cfg.baseOutput },
    baseMaintenanceCost: cfg.baseMaintenanceCost,
    upgradeCosts: cfg.upgradeCosts,
    elderBonus: 0,
    discipleCapacity: cfg.discipleCapacity,
    assignedDisciples: [],
    laborSlots: 0,
    assignedLabor: 0,
    managerId: null,
    description: cfg.description,
    category: cfg.category,
    primaryOutput: cfg.primaryOutput,
    buildCost: cfg.buildCost,
    minDiscipleStatus: cfg.minDiscipleStatus,
    monthlyContributionCost: cfg.monthlyContributionCost,
    unlockRequirement: cfg.unlockRequirement,
    productionTargets: targets,
  } as Building;
}

describe('居所与生产修复 · 新局与月结回归', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('审查宗');
  });

  it('开局 10 名弟子住进外门居所，assignedBuilding 不再指向不存在的 servant_hall 或居所 id', () => {
    const s = useGameStore.getState();
    const outer = s.buildings.find(b => b.type === 'outer_residence')!;
    const residenceIds = new Set(s.buildings.filter(b => RESIDENCE_TYPES.includes(b.type)).map(b => b.id));

    expect(outer.assignedDisciples).toHaveLength(10);
    for (const d of s.disciples) {
      expect(d.assignedBuilding).toBeNull();
      expect(d.assignedBuilding && residenceIds.has(d.assignedBuilding)).toBeFalsy();
    }
  });

  it('内门弟子迁入内门居所：只在外门/内门居所中出现一次，不写入 assignedBuilding', () => {
    const s = useGameStore.getState();
    const outer = s.buildings.find(b => b.type === 'outer_residence')!;
    const inner: Building = {
      ...outer,
      id: 'inner:test',
      type: 'inner_residence',
      name: '内门居所',
      level: 1,
      discipleCapacity: 10,
      minDiscipleStatus: 'inner',
      assignedDisciples: [],
    } as Building;
    const target = s.disciples[0];
    useGameStore.setState({
      buildings: [...s.buildings, inner],
      disciples: s.disciples.map(d => (d.id === target.id ? { ...d, status: 'inner' as const } : d)),
    });

    useGameStore.getState().assignDiscipleToBuilding(target.id, 'inner:test');
    let after = useGameStore.getState();
    expect(after.buildings.find(b => b.id === outer.id)!.assignedDisciples).not.toContain(target.id);
    expect(after.buildings.find(b => b.id === 'inner:test')!.assignedDisciples).toContain(target.id);
    expect(after.disciples.find(d => d.id === target.id)!.assignedBuilding).toBeNull();

    // 退宿后两处居所都不再登记该弟子
    useGameStore.getState().removeDiscipleFromResidence(target.id, 'inner:test');
    after = useGameStore.getState();
    const residencesWithTarget = after.buildings.filter(
      b => RESIDENCE_TYPES.includes(b.type) && b.assignedDisciples.includes(target.id),
    );
    expect(residencesWithTarget).toHaveLength(0);
  });

  it('新局三堂按默认目标（回气丹 / 飞剑 / 火符）月结都能自动生产', () => {
    const s = useGameStore.getState();
    const unlocked = {
      pills: s.unlockedPillRecipes,
      artifacts: s.unlockedArtifactRecipes,
      talismans: s.unlockedTalismanRecipes,
    };
    const pill = makeHall('pill_hall', 'test_pill', getDefaultProductionTargets('pill_hall', unlocked));
    const forge = makeHall('forge_hall', 'test_forge', getDefaultProductionTargets('forge_hall', unlocked));
    const talisman = makeHall('talisman_hall', 'test_talisman', getDefaultProductionTargets('talisman_hall', unlocked));
    expect(pill.productionTargets?.[0]).toEqual({ pillType: 'recovery_pill' });
    expect(forge.productionTargets?.[0]).toEqual({ artifactType: 'flying_sword' });
    expect(talisman.productionTargets?.[0]).toEqual({ talismanType: 'fire_talisman' });

    const workers = s.disciples.map((d, i): Disciple => {
      const base = {
        ...d,
        status: 'servant' as const,
        realm: 'mortal' as const,
        realmProgress: 0,
        contributionPoints: 100000,
        assignedBuilding: null as string | null,
      };
      if (i === 0) return { ...base, assignedBuilding: 'test_pill' };
      if (i === 1) return { ...base, assignedBuilding: 'test_pill' };
      if (i === 2) return { ...base, assignedBuilding: 'test_forge' };
      if (i === 3) return { ...base, assignedBuilding: 'test_forge' };
      if (i === 4) return { ...base, assignedBuilding: 'test_talisman' };
      if (i === 5) return { ...base, assignedBuilding: 'test_talisman' };
      return { ...base, status: 'mortal' as const };
    });
    pill.assignedDisciples = [workers[0].id, workers[1].id];
    forge.assignedDisciples = [workers[2].id, workers[3].id];
    talisman.assignedDisciples = [workers[4].id, workers[5].id];

    useGameStore.setState({
      buildings: [...s.buildings, pill, forge, talisman],
      disciples: workers,
      herbInventory: 200,
      ironInventory: 200,
      paperInventory: 200,
      specialMaterials: { ...s.specialMaterials, 灵液: 20 },
      pillInventory: [],
      artifactInventory: [],
      talismanInventory: [],
      taskCounters: {},
    });

    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.taskCounters.pillCraftCount ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.taskCounters.artifactCraftCount ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.taskCounters.talismanCraftCount ?? 0).toBeGreaterThanOrEqual(1);
    const skipMsgs = after.notifications.filter(n => n.title === '生产跳过').map(n => n.content);
    expect(skipMsgs.some(m => m.includes('尚未解锁'))).toBe(false);
  });

  it('缺料时不再静默：发出生产跳过通知并写明缺哪种材料', () => {
    const s = useGameStore.getState();
    const unlocked = {
      pills: s.unlockedPillRecipes,
      artifacts: s.unlockedArtifactRecipes,
      talismans: s.unlockedTalismanRecipes,
    };
    const pill = makeHall('pill_hall', 'test_pill', getDefaultProductionTargets('pill_hall', unlocked));
    const workers = s.disciples.map((d, i): Disciple => ({
      ...d,
      status: 'servant' as const,
      realm: 'mortal' as const,
      realmProgress: 0,
      contributionPoints: 100000,
      assignedBuilding: i < 2 ? 'test_pill' : null,
    }));
    pill.assignedDisciples = [workers[0].id, workers[1].id];

    useGameStore.setState({
      buildings: [...s.buildings, pill],
      disciples: workers,
      herbInventory: 200,
      specialMaterials: {},
      pillInventory: [],
      notifications: [],
    });

    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const skipMsgs = after.notifications.filter(n => n.title === '生产跳过').map(n => n.content);
    expect(skipMsgs.some(m => m.includes('原料不足') && m.includes('灵液'))).toBe(true);
    expect(after.taskCounters.pillCraftCount ?? 0).toBe(0);
  });
});
