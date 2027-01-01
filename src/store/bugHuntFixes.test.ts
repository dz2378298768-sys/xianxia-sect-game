import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { useClockStore } from '@/store/clockStore';
import { orderProgressPerMonth } from '@/domain/productionOrders';
import { getBuildEligibility } from '@/domain/buildEligibility';
import { buildingCapacity } from '@/domain/buildingLookup';
import { TASKS } from '@/data/tasks';
import { SPECIAL_MATERIALS } from '@/data/specialMaterials';
import { getMaterialName } from '@/types/resource';
import { BEAST_CONFIGS } from '@/data/beasts';
import type { Building } from '@/types/building';
import type { Disciple } from '@/types/disciple';

/**
 * 寻 Bug 专项（docs/BUG_HUNTING_STANDARD.md）修复后的永久回归测试。
 * 每个用例对应一条曾真实复现的缺陷，防止回潮。
 */

const RESIDENCE_TYPES = ['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion'];

function homesOf(buildings: Building[], discipleId: string): Building[] {
  return buildings.filter(b => RESIDENCE_TYPES.includes(b.type) && b.assignedDisciples.includes(discipleId));
}

function makeElder(d: Disciple, patch: Partial<Disciple> = {}): Disciple {
  return {
    ...d,
    status: 'elder',
    realm: 'nascent',
    contributionPoints: 5000,
    assignedBuilding: null,
    managingBuilding: null,
    ...patch,
  };
}

describe('寻 Bug 修复回归', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('寻虫宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
  });

  // —— 1. 生产订单：在岗弟子必须计入进度 ——
  it('orderProgressPerMonth：按 Lv1 设计容量归一，无无名劳力时按在岗弟子数计进度', () => {
    // 药园 Lv1 设计容量 8：2 人 = 0.25/月，5 名旧档无名劳力 = 0.625/月，上限 2/月
    const base = { type: 'herb_garden', level: 1, laborSlots: 16, assignedLabor: 0, assignedDisciples: [] as string[] } as unknown as Building;
    expect(orderProgressPerMonth({ ...base, assignedLabor: 0, assignedDisciples: ['a', 'b'] } as Building)).toBeCloseTo(0.25);
    expect(orderProgressPerMonth({ ...base, assignedLabor: 5, assignedDisciples: [] } as Building)).toBeCloseTo(0.625);
    expect(orderProgressPerMonth({ ...base, assignedDisciples: Array.from({ length: 30 }, (_, i) => `d${i}`) } as Building)).toBeLessThanOrEqual(2);
  });

  it('接单后由在岗弟子推进：月结进度大于 0', () => {
    const s = useGameStore.getState();
    const garden = s.buildings.find(b => b.type === 'herb_garden')!;
    const offer = s.productionOrders.find(o => o.status === 'offered' && o.buildingType === 'herb_garden')!;
    expect(offer).toBeTruthy();

    const workers = s.disciples.slice(0, 2).map(d => ({ ...d, status: 'outer' as const, assignedBuilding: null as string | null }));
    useGameStore.setState({
      disciples: s.disciples.map((d, i) => (i < 2 ? workers[i] : d)),
      herbInventory: 500,
      ironInventory: 500,
      paperInventory: 500,
    });
    useGameStore.getState().assignDiscipleToBuilding(workers[0].id, garden.id);
    useGameStore.getState().assignDiscipleToBuilding(workers[1].id, garden.id);
    expect(useGameStore.getState().buildings.find(b => b.id === garden.id)!.assignedDisciples).toEqual(
      expect.arrayContaining([workers[0].id, workers[1].id]),
    );

    const acc = useGameStore.getState().acceptProductionOrder(offer.id, garden.id);
    expect(acc.ok).toBe(true);

    useGameStore.getState().nextMonth();
    const after = useGameStore.getState().productionOrders.find(o => o.id === offer.id)!;
    expect(after.status).toBe('active');
    expect(after.progress).toBeGreaterThan(0);
  });

  // —— 2. 任务奖励不得引用未定义的幽灵材料 ——
  it('所有任务奖励的 specialMaterials 都在 SPECIAL_MATERIALS 中定义', () => {
    const ghosts: string[] = [];
    for (const t of TASKS) {
      for (const m of t.rewards.specialMaterials ?? []) {
        if (!SPECIAL_MATERIALS[m.resourceId]) ghosts.push(`${t.id}:${getMaterialName(m.resourceId)}`);
      }
    }
    expect(ghosts).toEqual([]);
  });

  // —— 3. 洞府入住 / 洞府挑战：一人一床 ——
  it('buyCaveMansion：长老入住洞府后退出原居所', () => {
    const s = useGameStore.getState();
    const gate = s.buildings.find(b => b.type === 'mountain_gate')!;
    const target = makeElder(s.disciples[0]);
    useGameStore.setState({
      spiritStones: 99999,
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      buildings: s.buildings.map(b => (b.id === gate.id ? { ...b, level: 2 } : b)),
    });
    expect(homesOf(useGameStore.getState().buildings, target.id).length).toBe(1);

    expect(useGameStore.getState().buyCaveMansion(target.id)).toBe(true);
    const homes = homesOf(useGameStore.getState().buildings, target.id);
    expect(homes).toHaveLength(1);
    expect(homes[0].type).toBe('cave_mansion');
  });

  it('challengeCaveMansion：胜者入住洞府后不再同时占着原居所床位', () => {
    const s = useGameStore.getState();
    const gate = s.buildings.find(b => b.type === 'mountain_gate')!;
    const defender = makeElder(s.disciples[0], { contributionPoints: 5000 });
    const challenger = makeElder(s.disciples[1], { contributionPoints: 5000 });
    useGameStore.setState({
      spiritStones: 99999,
      disciples: s.disciples.map(d => (d.id === defender.id ? defender : d.id === challenger.id ? challenger : d)),
      buildings: s.buildings.map(b => (b.id === gate.id ? { ...b, level: 2 } : b)),
    });
    expect(useGameStore.getState().buyCaveMansion(defender.id)).toBe(true);
    const cave = useGameStore.getState().buildings.find(b => b.type === 'cave_mansion')!;
    expect(homesOf(useGameStore.getState().buildings, challenger.id).map(b => b.type)).not.toContain('cave_mansion');

    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const res = useGameStore.getState().challengeCaveMansion(challenger.id, defender.id);
      expect(res.success).toBe(true);
      expect(res.winnerId).toBe(challenger.id);
    } finally {
      spy.mockRestore();
    }

    const buildings = useGameStore.getState().buildings;
    const challengerHomes = homesOf(buildings, challenger.id);
    const defenderHomes = homesOf(buildings, defender.id);
    expect(challengerHomes.map(b => b.id)).toEqual([cave.id]);
    expect(defenderHomes).toHaveLength(1);
    expect(defenderHomes[0].id).not.toBe(cave.id);
  });

  // —— 4. 赠礼 / 贡献兑换装备：旧装归还、新装扣 1、灵兽同步寿元 ——
  it('giftItemToDisciple 赠法器：旧法器归还仓库而不是凭空消失', () => {
    const s = useGameStore.getState();
    const target = { ...s.disciples[0], equippedArtifact: 'flying_sword' as const };
    useGameStore.setState({
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      artifactInventory: [
        { type: 'flying_sword', quantity: 1 },
        { type: 'defensive_shield', quantity: 1 },
      ],
    });
    expect(useGameStore.getState().giftItemToDisciple(target.id, 'artifact', 'defensive_shield', 15).ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.find(d => d.id === target.id)!.equippedArtifact).toBe('defensive_shield');
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity).toBe(2);
    expect(after.artifactInventory.find(a => a.type === 'defensive_shield')).toBeUndefined();
  });

  it('giftItemToDisciple 赠灵兽：换上新灵兽同步加寿元上限，旧灵兽归还仓库', () => {
    const s = useGameStore.getState();
    const base = { ...s.disciples[0], equippedBeast: 'spirit_fox' as const, maxAge: 80 };
    useGameStore.setState({
      disciples: s.disciples.map(d => (d.id === base.id ? base : d)),
      beastInventory: [
        { type: 'spirit_fox', quantity: 1 },
        { type: 'jade_rabbit', quantity: 1 },
      ],
    });
    expect(useGameStore.getState().giftItemToDisciple(base.id, 'beast', 'jade_rabbit', 20).ok).toBe(true);
    const after = useGameStore.getState();
    const d = after.disciples.find(x => x.id === base.id)!;
    expect(d.equippedBeast).toBe('jade_rabbit');
    expect(d.maxAge).toBe(80 + (BEAST_CONFIGS.jade_rabbit.lifespanBonus ?? 0));
    expect(after.beastInventory.find(b => b.type === 'spirit_fox')?.quantity).toBe(2);
    expect(after.beastInventory.find(b => b.type === 'jade_rabbit')).toBeUndefined();
  });

  it('exchangeItemByDisciple 兑换法器：扣贡献并等比归还旧法器', () => {
    const s = useGameStore.getState();
    const target = { ...s.disciples[0], equippedArtifact: 'flying_sword' as const, contributionPoints: 500 };
    useGameStore.setState({
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      artifactInventory: [
        { type: 'flying_sword', quantity: 1 },
        { type: 'defensive_shield', quantity: 1 },
      ],
    });
    expect(useGameStore.getState().exchangeItemByDisciple(target.id, 'artifact', 'defensive_shield', 100).ok).toBe(true);
    const after = useGameStore.getState();
    const d = after.disciples.find(x => x.id === target.id)!;
    // 固定标准单价：defensive_shield 配置 contributionCost = 350（调用方传 100 不影响定价）
    expect(d.contributionPoints).toBe(500 - 350);
    expect(d.equippedArtifact).toBe('defensive_shield');
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity).toBe(2);
    expect(after.artifactInventory.find(a => a.type === 'defensive_shield')).toBeUndefined();
  });

  // —— 5. 长老任命 / 卸任 / 逐出：岗位与堂主锁定不残留 ——
  it('appointElder：晋升长老后清岗位与堂主锁定、退出工作堂、只住一处', () => {
    const s = useGameStore.getState();
    const farm = s.buildings.find(b => b.type === 'spirit_farm')!;
    const rule = s.promotionRules.coreToElder;
    const target: Disciple = {
      ...s.disciples[0],
      status: 'core',
      realm: rule.minRealm,
      contributionPoints: rule.minContribution + 100,
    };
    useGameStore.setState({ disciples: s.disciples.map(d => (d.id === target.id ? target : d)) });
    useGameStore.getState().setBuildingManager(farm.id, target.id);
    expect(useGameStore.getState().buildings.find(b => b.id === farm.id)!.managerLocked).toBe(true);

    const res = useGameStore.getState().appointElder(target.id);
    expect(res.success).toBe(true);
    const after = useGameStore.getState();
    const d = after.disciples.find(x => x.id === target.id)!;
    const f = after.buildings.find(b => b.id === farm.id)!;
    expect(d.status).toBe('elder');
    expect(d.assignedBuilding).toBeNull();
    expect(d.managingBuilding).toBeNull();
    expect(f.managerId).toBeNull();
    expect(f.managerLocked).toBe(false);
    expect(f.assignedDisciples).not.toContain(target.id);
    expect(homesOf(after.buildings, target.id)).toHaveLength(1);
  });

  it('resignElder：卸任后解除堂主锁定、清管理建筑，并搬离洞府按核心身份重排居所', () => {
    const s = useGameStore.getState();
    const gate = s.buildings.find(b => b.type === 'mountain_gate')!;
    const farm = s.buildings.find(b => b.type === 'spirit_farm')!;
    const target = makeElder(s.disciples[0]);
    useGameStore.setState({
      spiritStones: 99999,
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      buildings: s.buildings.map(b => (b.id === gate.id ? { ...b, level: 2 } : b)),
    });
    expect(useGameStore.getState().buyCaveMansion(target.id)).toBe(true);
    useGameStore.getState().setBuildingManager(farm.id, target.id);
    expect(useGameStore.getState().buildings.find(b => b.id === farm.id)!.managerLocked).toBe(true);

    const res = useGameStore.getState().resignElder(target.id);
    expect(res.success).toBe(true);
    const after = useGameStore.getState();
    const d = after.disciples.find(x => x.id === target.id)!;
    const f = after.buildings.find(b => b.id === farm.id)!;
    expect(d.status).toBe('core');
    expect(d.assignedBuilding).toBeNull();
    expect(d.managingBuilding).toBeNull();
    expect(f.managerId).toBeNull();
    expect(f.managerLocked).toBe(false);
    const homes = homesOf(after.buildings, target.id);
    expect(homes).toHaveLength(1);
    expect(homes[0].type).not.toBe('cave_mansion');
  });

  it('kickDisciple：逐出被锁定的堂主后该堂 managerLocked 一并解除', () => {
    const s = useGameStore.getState();
    const farm = s.buildings.find(b => b.type === 'spirit_farm')!;
    const target = { ...s.disciples[0], status: 'core' as const, realm: 'golden' as const, contributionPoints: 500 };
    useGameStore.setState({ disciples: s.disciples.map(d => (d.id === target.id ? target : d)) });
    useGameStore.getState().setBuildingManager(farm.id, target.id);
    useGameStore.getState().kickDisciple(target.id);
    const f = useGameStore.getState().buildings.find(b => b.id === farm.id)!;
    expect(f.managerId).toBeNull();
    expect(f.managerLocked).toBe(false);
  });

  // —— 6. 招募：不得把新弟子派进已停用的杂役堂 ——
  it('recruitConfirmDisciple：杂役堂停用后招收的新弟子不写入该堂', () => {
    const s = useGameStore.getState();
    const hall = s.buildings.find(b => b.type === 'servant_hall')!;
    useGameStore.setState({ spiritStones: 999999 });
    useGameStore.getState().toggleBuilding(hall.id);
    expect(useGameStore.getState().buildings.find(b => b.id === hall.id)!.status).toBe('closed');

    const { candidates } = useGameStore.getState().recruitDisciple();
    expect(candidates.length).toBeGreaterThan(0);
    const candidate = candidates[0];
    const beforeCount = useGameStore.getState().disciples.length;
    const res = useGameStore.getState().recruitConfirmDisciple(candidate, candidate.name);
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.length).toBe(beforeCount + 1);
    const newbie = after.disciples.find(d => d.id === `character:${candidate.id}`)!;
    expect(newbie).toBeTruthy();
    expect(newbie.assignedBuilding).toBeNull();
    expect(after.buildings.find(b => b.id === hall.id)!.assignedDisciples).not.toContain(newbie.id);
  });

  // —— 7. 居所降级：不能产生超编，也不能把弟子赶成无床可睡 ——
  it('downgradeBuilding：降级后超出的住户迁往其他有空位的居所', () => {
    const s = useGameStore.getState();
    const outer = s.buildings.find(b => b.id === 'outer_residence_0')!;
    const extra: Building = {
      ...outer,
      id: 'outer:extra',
      level: 2,
      discipleCapacity: 20,
      assignedDisciples: [],
      starterBedsGranted: true,
    } as Building;
    const base = s.disciples[0];
    const extraDisciples: Disciple[] = Array.from({ length: 15 }, (_, i) => ({
      ...base,
      id: `extra:${i}`,
      name: `外门弟子${i}`,
      status: 'outer' as const,
      assignedBuilding: null,
      managingBuilding: null,
    }));
    extra.assignedDisciples = extraDisciples.map(d => d.id);
    useGameStore.setState({
      disciples: extraDisciples,
      buildings: [{ ...outer, assignedDisciples: [] }, extra],
    });

    const res = useGameStore.getState().downgradeBuilding(extra.id);
    expect(res.success).toBe(true);
    const after = useGameStore.getState();
    const extraAfter = after.buildings.find(b => b.id === extra.id)!;
    const outerAfter = after.buildings.find(b => b.id === outer.id)!;
    expect(extraAfter.level).toBe(1);
    expect(buildingCapacity(extraAfter)).toBe(10);
    expect(extraAfter.assignedDisciples).toHaveLength(10);
    expect(outerAfter.assignedDisciples).toHaveLength(5);
    for (const b of after.buildings.filter(x => RESIDENCE_TYPES.includes(x.type))) {
      expect(b.assignedDisciples.length).toBeLessThanOrEqual(buildingCapacity(b));
    }
    for (const d of extraDisciples) {
      expect(homesOf(after.buildings, d.id)).toHaveLength(1);
    }
  });

  it('downgradeBuilding：其他居所无空位时拒绝降级，状态保持原样', () => {
    const s = useGameStore.getState();
    const outer = s.buildings.find(b => b.id === 'outer_residence_0')!;
    const extra: Building = {
      ...outer,
      id: 'outer:extra',
      level: 2,
      discipleCapacity: 20,
      assignedDisciples: [],
      starterBedsGranted: true,
    } as Building;
    const base = s.disciples[0];
    const extraDisciples: Disciple[] = Array.from({ length: 15 }, (_, i) => ({
      ...base,
      id: `extra:${i}`,
      name: `外门弟子${i}`,
      status: 'outer' as const,
      assignedBuilding: null,
      managingBuilding: null,
    }));
    extra.assignedDisciples = extraDisciples.map(d => d.id);
    useGameStore.setState({ disciples: extraDisciples, buildings: [extra] });

    const res = useGameStore.getState().downgradeBuilding(extra.id);
    expect(res.success).toBe(false);
    expect(res.reason).toContain('床位不足');
    const after = useGameStore.getState();
    const extraAfter = after.buildings.find(b => b.id === extra.id)!;
    expect(extraAfter.level).toBe(2);
    expect(buildingCapacity(extraAfter)).toBe(20);
    expect(extraAfter.assignedDisciples).toHaveLength(15);
  });

  // —— B0-2：唯一设施与多座演武场聚合 ——
  it('B0-2：阵堂/英灵祠/灵兽原/洞府全宗唯一，建造资格入口同源拦截', () => {
    const s = useGameStore.getState();
    for (const t of ['array_hall', 'enshrinement_hall', 'spirit_beast_garden', 'cave_mansion'] as const) {
      const ctx = {
        sectLevel: s.sectLevel, reputation: 99999,
        buildings: [{ type: t, level: 1 }], spiritStones: 99999,
      };
      const res = getBuildEligibility(t, ctx);
      expect(res.ok, `${t} 第二座应被拦截`).toBe(false);
      expect(res.reason).toContain('仅可建造一座');
    }
  });

  it('B0-2：两座演武场各训各的，同一弟子跨座只参训一次', () => {
    const s = useGameStore.getState();
    const base = s.disciples[0];
    const mkDisciple = (id: string, name: string, assignedBuilding: string | null): Disciple => ({
      ...base, id, name, status: 'outer' as const, age: 25,
      assignedBuilding, managingBuilding: null,
      contributionPoints: 1000, combatExperience: 0,
    });
    const mkGround = (id: string, level: number, assigned: string[]): Building => ({
      id, type: 'training_ground', level, status: 'active', elderBonus: 0,
      assignedDisciples: assigned, laborSlots: 0, assignedLabor: 0, managerId: null,
    });
    useGameStore.setState({
      disciples: [
        mkDisciple('tg:d1', '甲', 'tg:1'),
        mkDisciple('tg:d2', '乙', 'tg:2'),
        mkDisciple('tg:d3', '丙', 'tg:1'),
      ],
      buildings: [
        mkGround('tg:1', 1, ['tg:d1', 'tg:d3']),
        mkGround('tg:2', 2, ['tg:d2', 'tg:d3']),
      ],
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const a1 = after.disciples.find(d => d.id === 'tg:d1')!;
    const a2 = after.disciples.find(d => d.id === 'tg:d2')!;
    const a3 = after.disciples.find(d => d.id === 'tg:d3')!;
    // Lv1 耗 20 贡 +5 经验；Lv2 耗 18 贡 +7 经验；d3 只在 id 较小的 tg:1 参训一次
    expect(a1.combatExperience).toBe(5);
    expect(a2.combatExperience).toBe(7);
    expect(a3.combatExperience).toBe(5);
    expect(a1.contributionPoints - a3.contributionPoints).toBe(0);
    expect(a2.contributionPoints - a3.contributionPoints).toBe(2);
  });

  it('B0-2：英灵祠首座停用、次座运转时供奉仍走 active 那座', () => {
    const mkHall = (id: string, status: Building['status']): Building => ({
      id, type: 'enshrinement_hall', level: 2, status, elderBonus: 0,
      assignedDisciples: [], laborSlots: 0, assignedLabor: 0, managerId: null,
    });
    const fallen: import('@/types/enshrinement').FallenDisciple = {
      id: 'fallen:b0', name: '故弟子', status: 'outer', realm: 'qi',
      contribution: 5000, age: 60, avatarSeed: 1,
      deathYear: 1, deathMonth: 1, enshrined: false,
    };
    useGameStore.setState({
      buildings: [mkHall('eh:closed', 'closed'), mkHall('eh:active', 'active')],
      fallenDisciples: [fallen],
    });
    expect(useGameStore.getState().enshrineDisciple('fallen:b0')).toBe(true);
    expect(useGameStore.getState().fallenDisciples[0].enshrined).toBe(true);
  });
});
