import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore, mergeSavedGame } from './gameStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
import type { Disciple } from '@/types/disciple';
import type { Trial } from '@/types/game';

/**
 * 阶段 2 读档回归：旧存档用中文材料名当键（含灵铁/矿石/符纸旧别名），
 * 经 mergeSavedGame 规整后必须落成 ResourceId、数量一致、不升版本不拒档。
 */
describe('阶段 2 材料读档规整（旧中文键 → ResourceId）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('材料宗');
    useClockStore.getState().reset();
  });

  function buildLegacySnapshot() {
    const state = useGameStore.getState();
    const first = state.disciples[0];
    // 旧档：材料伪装成 artifact + `material:` 前缀（阶段 5d 起升级为 kind='material'）
    const legacyBackpack = [
      { kind: 'artifact', itemType: 'material:寿元花', quantity: 2 },
      { kind: 'artifact', itemType: 'material:灵铁', quantity: 1 },
      { kind: 'artifact', itemType: 'material:spirit_jade', quantity: 1 },
    ] as unknown as Disciple['backpack'];
    const legacyDisciple: Disciple = {
      ...first,
      backpack: legacyBackpack,
    };
    const legacyTrial: Trial = {
      id: 'legacy-trial',
      type: 'explore_ruins',
      name: '旧档试炼',
      description: '旧',
      difficulty: 'normal',
      requiredPower: 10,
      durationMonths: 1,
      rewards: {
        specialMaterials: [{ name: '灵玉', amount: 1 } as unknown as { resourceId: never; amount: number }],
        description: '旧奖励',
      },
      riskRate: 0.1,
      injuryRate: 0.1,
      status: 'available',
      assignedDiscipleId: null,
      startYear: state.year,
      startMonth: state.month,
      progress: 0,
      generatedYear: state.year,
    };
    return {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      // 旧档：中文键 + 旧别名（灵铁/矿石→玄铁、符纸→灵纸）+ 脏数据
      specialMaterials: {
        '寿元花': 3,
        '灵玉': 2,
        '七宝砂': 1,
        '灵铁': 4,
        '矿石': 1,
        '符纸': 2,
        '未知杂物': 9,
        '冰晶': -5,
      } as unknown as Record<string, number>,
      herbInventory: 20,
      ironInventory: 10,
      paperInventory: 10,
      disciples: [legacyDisciple, ...state.disciples.slice(1)],
      trials: [legacyTrial],
    };
  }

  it('旧档中文键映射为 ResourceId，数量一致；基础材料旧别名折算进标量库存；脏键丢弃', () => {
    const state = useGameStore.getState();
    const restored = mergeSavedGame(buildLegacySnapshot(), state);
    expect(restored.unsupportedSaveNotice).toBeFalsy();
    expect(restored.specialMaterials).toEqual({
      longevity_flower: 3,
      spirit_jade: 2,
      seven_treasure_sand: 1,
    });
    // 旧别名 灵铁+矿石 = 5 玄铁，符纸 = 2 灵纸
    expect(restored.ironInventory).toBe(10 + 5);
    expect(restored.paperInventory).toBe(10 + 2);
    expect(restored.herbInventory).toBe(20);
  });

  it('背包 material:<旧名> 条目升级为 kind=material + ResourceId（含新格式条目）', () => {
    const restored = mergeSavedGame(buildLegacySnapshot(), useGameStore.getState());
    const first = restored.disciples[0];
    expect(first.backpack?.map(b => b.kind)).toEqual(['material', 'material', 'material']);
    expect(first.backpack?.map(b => b.itemType)).toEqual([
      'longevity_flower',
      'iron',
      'spirit_jade',
    ]);
    expect(first.backpack?.map(b => b.quantity)).toEqual([2, 1, 1]);
  });

  it('旧档试炼奖励里的材料列表归一成 { resourceId, amount }', () => {
    const restored = mergeSavedGame(buildLegacySnapshot(), useGameStore.getState());
    const trial = restored.trials.find(t => t.id === 'legacy-trial');
    expect(trial?.rewards.specialMaterials).toEqual([{ resourceId: 'spirit_jade', amount: 1 }]);
  });

  it('规整是幂等的：把规整后的状态再读一遍，库存与背包不再变化', () => {
    const state = useGameStore.getState();
    const once = mergeSavedGame(buildLegacySnapshot(), state);
    const twice = mergeSavedGame(
      { ...once, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION },
      state,
    );
    expect(twice.specialMaterials).toEqual(once.specialMaterials);
    expect(twice.ironInventory).toBe(once.ironInventory);
    expect(twice.paperInventory).toBe(once.paperInventory);
    expect(twice.disciples[0].backpack).toEqual(once.disciples[0].backpack);
    expect(twice.trials.find(t => t.id === 'legacy-trial')?.rewards.specialMaterials)
      .toEqual(once.trials.find(t => t.id === 'legacy-trial')?.rewards.specialMaterials);
  });
});
