import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { createInitialBuildings, createInitialDisciple } from '@/utils/gameLogic';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { mergeSavedGame } from '@/store/gameStore';
import type { Disciple } from '@/types/disciple';

function makeDisciple(): Disciple {
  const disciple = createInitialDisciple('outer', 'qi');
  disciple.id = 'bond-disciple';
  disciple.name = '试剑弟子';
  disciple.equippedBeast = 'spirit_fox';
  disciple.beastBonds = {};
  return disciple;
}

describe('探索用符', () => {
  it('玩家明确用符才消耗，库存不足不结算，普通选择仍可用', () => {
    const encounter = {
      id: 'test', trialId: 'test', regionId: 'outer', name: '试符', description: '',
      supportTalisman: 'stealth_talisman' as const,
      choices: [{
        label: '探路', description: '', successChance: 0.5,
        effects: {
          success: { herb: 2, notificationText: '成功' },
          failure: { notificationText: '失败' },
        },
      }],
    };
    useGameStore.setState({
      pendingEncounters: [encounter, encounter, encounter],
      talismanInventory: [{ type: 'stealth_talisman', quantity: 1 }],
      herbInventory: 0,
    });
    const random = Math.random;
    Math.random = () => 0.55;
    try {
      const resolve = useGameStore.getState().resolveExplorationEncounter;
      resolve(0);
      expect(useGameStore.getState().herbInventory).toBe(0);
      expect(useGameStore.getState().talismanInventory[0].quantity).toBe(1);
      resolve(0, true);
      expect(useGameStore.getState().herbInventory).toBe(2);
      expect(useGameStore.getState().talismanInventory[0].quantity).toBe(0);
      resolve(0, true);
      expect(useGameStore.getState().pendingEncounters).toHaveLength(1);
      resolve(0);
      expect(useGameStore.getState().pendingEncounters).toHaveLength(0);
      expect(useGameStore.getState().herbInventory).toBe(2);
    } finally {
      Math.random = random;
    }
  });
});

describe('灵契合练', () => {
  beforeEach(() => {
    useGameStore.setState({
      disciples: [makeDisciple()],
      pillInventory: [{ type: 'recovery_pill', quantity: 2 }],
      buildings: [
        ...createInitialBuildings(),
        {
          ...BUILDING_CONFIGS.spirit_beast_garden,
          id: 'spirit-beast-garden-test',
          level: 1,
          status: 'active',
          elderBonus: 0,
          assignedDisciples: [],
          managerId: null,
        },
      ],
      herbInventory: 12,
      notifications: [],
      year: 1,
      month: 1,
    });
  });

  it('消耗灵草并提升当前灵兽灵契等级', () => {
    const result = useGameStore.getState().trainBeastBond('bond-disciple');
    const state = useGameStore.getState();
    expect(result).toEqual({ ok: true, level: 1 });
    expect(state.herbInventory).toBe(9);
    expect(state.pillInventory).toEqual([{ type: 'recovery_pill', quantity: 2 }]);
    expect(state.disciples[0].beastBonds?.spirit_fox).toBe(1);
    expect(state.notifications[0].title).toBe('灵契精进');
  });

  it('按明确品种购买灵兽并使用配置价格', () => {
    useGameStore.setState({ spiritStones: 1000, beastInventory: [] });
    const result = useGameStore.getState().buyBeast('spirit_fox');
    const state = useGameStore.getState();
    expect(result.ok).toBe(true);
    expect(state.spiritStones).toBe(200);
    expect(state.beastInventory).toEqual([{ type: 'spirit_fox', quantity: 1 }]);
    expect(state.notifications[0].content).toContain('灵狐');
  });

  it('按指定栖地捕捉灵兽并扣除诱饵', () => {
    useGameStore.setState({ herbInventory: 10, beastInventory: [] });
    const random = Math.random;
    Math.random = () => 0;
    try {
      const result = useGameStore.getState().captureBeast('bond-disciple', 'spirit_fox');
      expect(result.ok).toBe(true);
      expect(useGameStore.getState().herbInventory).toBe(8);
      expect(useGameStore.getState().beastInventory).toEqual([{ type: 'spirit_fox', quantity: 1 }]);
    } finally {
      Math.random = random;
    }
  });

  it('未解锁栖地时拒绝寻兽，不扣诱饵', () => {
    useGameStore.setState({ unlockedExplorationRegions: ['outer'] });
    const result = useGameStore.getState().captureBeast('bond-disciple', 'golden_roc');
    expect(result).toEqual({ ok: false, reason: '尚未解锁天外秘境，无法前往天风崖' });
    expect(useGameStore.getState().herbInventory).toBe(12);
  });

  it('旧存档缺少灵契字段时规整为零级', () => {
    const current = useGameStore.getState();
    const legacyDisciple = { ...makeDisciple() } as Partial<Disciple>;
    delete legacyDisciple.beastBonds;
    delete legacyDisciple.artifactRefinements;
    delete legacyDisciple.talismanInsights;
    const restored = mergeSavedGame({
      ...current,
      saveFormatVersion: current.saveFormatVersion,
      settlementGuard: current.settlementGuard,
      disciples: [legacyDisciple],
      buildings: current.buildings,
    }, current);
    expect(restored.disciples[0].beastBonds).toEqual({});
    expect(restored.disciples[0].artifactRefinements).toEqual({});
    expect(restored.disciples[0].talismanInsights).toEqual({});
  });

  it('灵兽苑关闭时拒绝合练且不扣除灵草', () => {
    useGameStore.setState({ buildings: [] });
    const before = useGameStore.getState().disciples[0];
    const result = useGameStore.getState().trainBeastBond('bond-disciple');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('灵兽苑');
    expect(useGameStore.getState().herbInventory).toBe(12);
    expect(useGameStore.getState().disciples[0]).toEqual(before);
  });

  it('未装备灵兽或灵契已满时拒绝合练', () => {
    useGameStore.setState({ disciples: [{ ...makeDisciple(), equippedBeast: null }] });
    expect(useGameStore.getState().trainBeastBond('bond-disciple').reason).toContain('装备灵兽');
    useGameStore.setState({ disciples: [{ ...makeDisciple(), beastBonds: { spirit_fox: 5 } }] });
    expect(useGameStore.getState().trainBeastBond('bond-disciple').reason).toContain('5 级');
    expect(useGameStore.getState().pillInventory[0].quantity).toBe(2);
  });

  it('法器淬炼消耗同类法器与玄铁，并按种类保存等级', () => {
    useGameStore.setState({
      disciples: [{ ...makeDisciple(), equippedArtifact: 'flying_sword' }],
      artifactInventory: [{ type: 'flying_sword', quantity: 2 }],
      ironInventory: 20,
    });
    expect(useGameStore.getState().refineEquippedArtifact('bond-disciple')).toEqual({ ok: true, level: 1 });
    const state = useGameStore.getState();
    expect(state.artifactInventory).toEqual([{ type: 'flying_sword', quantity: 1 }]);
    expect(state.ironInventory).toBe(10);
    expect(state.disciples[0].artifactRefinements).toEqual({ flying_sword: 1 });
  });

  it('符箓参悟消耗同类符箓与灵纸，并按种类保存等级', () => {
    useGameStore.setState({
      disciples: [{ ...makeDisciple(), equippedTalisman: 'fire_talisman' }],
      talismanInventory: [{ type: 'fire_talisman', quantity: 2 }],
      paperInventory: 20,
    });
    expect(useGameStore.getState().studyEquippedTalisman('bond-disciple')).toEqual({ ok: true, level: 1 });
    const state = useGameStore.getState();
    expect(state.talismanInventory).toEqual([{ type: 'fire_talisman', quantity: 1 }]);
    expect(state.paperInventory).toBe(10);
    expect(state.disciples[0].talismanInsights).toEqual({ fire_talisman: 1 });
  });

  it('没有备品或原料时拒绝精进且不消耗任何资源', () => {
    useGameStore.setState({
      disciples: [{ ...makeDisciple(), equippedArtifact: 'flying_sword', equippedTalisman: 'fire_talisman' }],
      artifactInventory: [],
      talismanInventory: [],
      ironInventory: 100,
      paperInventory: 100,
    });
    expect(useGameStore.getState().refineEquippedArtifact('bond-disciple').ok).toBe(false);
    expect(useGameStore.getState().studyEquippedTalisman('bond-disciple').ok).toBe(false);
    expect(useGameStore.getState().ironInventory).toBe(100);
    expect(useGameStore.getState().paperInventory).toBe(100);
  });
});
