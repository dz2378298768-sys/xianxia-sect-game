import { describe, it, expect } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { createInitialDisciple } from '@/utils/gameLogic';

function makeDisciple() {
  const disciple = createInitialDisciple('outer', 'qi');
  disciple.id = 'polish-disciple';
  disciple.breakthroughBonus = 0;
  return disciple;
}

describe('开光加工与上品效果', () => {
  it('开光消耗一件普通丹药与灵玉×2，产出一件上品', () => {
    useGameStore.setState({
      pillInventory: [{ type: 'foundation_pill', quantity: 2 }],
      specialMaterials: { spirit_jade: 3 },
      refinedItems: {},
    });
    const result = useGameStore.getState().polishItem('pill', 'foundation_pill');
    expect(result.ok).toBe(true);
    const state = useGameStore.getState();
    expect(state.pillInventory.find(i => i.type === 'foundation_pill')?.quantity).toBe(1);
    expect(state.specialMaterials.spirit_jade).toBe(1);
    expect(state.refinedItems['pill:foundation_pill']).toBe(1);
  });

  it('材料不足时拒绝开光且不改动库存', () => {
    useGameStore.setState({
      talismanInventory: [{ type: 'fire_talisman', quantity: 1 }],
      specialMaterials: { seven_treasure_sand: 1 },
      refinedItems: {},
    });
    const result = useGameStore.getState().polishItem('talisman', 'fire_talisman');
    expect(result.ok).toBe(false);
    expect(useGameStore.getState().refinedItems['talisman:fire_talisman'] ?? 0).toBe(0);
  });

  it('赠送上品丹药时优先消耗上品，突破加成为普通的 1.2 倍', () => {
    const disciple = makeDisciple();
    useGameStore.setState({
      disciples: [disciple],
      pillInventory: [{ type: 'foundation_pill', quantity: 1 }],
      refinedItems: { 'pill:foundation_pill': 1 },
      specialMaterials: {},
    });
    const result = useGameStore.getState().giftItemToDisciple(disciple.id, 'pill', 'foundation_pill', 0);
    expect(result.ok).toBe(true);
    const state = useGameStore.getState();
    expect(state.disciples[0].breakthroughBonus).toBeCloseTo(36);
    expect(state.refinedItems['pill:foundation_pill']).toBe(0);
    expect(state.pillInventory.find(i => i.type === 'foundation_pill')?.quantity).toBe(1);
  });
});
