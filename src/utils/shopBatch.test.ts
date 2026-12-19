import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { SHOP_ITEMS } from '@/data/shop';

describe('仓库整理批量买卖', () => {
  beforeEach(() => {
    useGameStore.setState({
      spiritStones: 100000,
      pillInventory: [],
      artifactInventory: [],
      talismanInventory: [],
      beastInventory: [],
      herbInventory: 0,
      ironInventory: 0,
      paperInventory: 0,
      specialMaterials: {},
      unlockedPillRecipes: [],
      unlockedArtifactRecipes: [],
      unlockedTalismanRecipes: [],
    });
  });

  it('批量买入成品：一次扣 N 件灵石，库存 +N', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'pill:foundation_pill')!;
    const r = useGameStore.getState().buyShopItemBatch(item.id, 5);
    expect(r.success).toBe(true);
    expect(r.bought).toBe(5);
    expect(r.cost).toBe(item.price * 5);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(100000 - item.price * 5);
    expect(after.pillInventory.find(p => p.type === 'foundation_pill')?.quantity).toBe(5);
  });

  it('批量买入基础材料：走专用库存字段', () => {
    const item = SHOP_ITEMS.find(i => i.materialName === '灵草' && i.category === 'material')!;
    const r = useGameStore.getState().buyShopItemBatch(item.id, 8);
    expect(r.success).toBe(true);
    expect(r.bought).toBe(8);
    expect(useGameStore.getState().herbInventory).toBe(8);
  });

  it('灵石不足时按可承担数量部分成交，不透支', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'pill:foundation_pill')!;
    useGameStore.setState({ spiritStones: item.price * 2 + 1 });
    const r = useGameStore.getState().buyShopItemBatch(item.id, 100);
    expect(r.success).toBe(true);
    expect(r.bought).toBe(2);
    expect(r.cost).toBe(item.price * 2);
    expect(useGameStore.getState().spiritStones).toBe(1);
  });

  it('灵石连一件都买不起：失败且不改库存', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'beast:golden_roc')!;
    useGameStore.setState({ spiritStones: 0 });
    const r = useGameStore.getState().buyShopItemBatch(item.id, 10);
    expect(r.success).toBe(false);
    expect(r.bought).toBe(0);
    expect(r.reason).toContain('灵石不足');
    expect(useGameStore.getState().beastInventory).toHaveLength(0);
  });

  it('批量卖出成品：一次加 N 件回收价，库存 -N', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'pill:foundation_pill')!;
    useGameStore.setState({ pillInventory: [{ type: 'foundation_pill', quantity: 6 }] });
    const r = useGameStore.getState().sellShopItemBatch(item.id, 4);
    expect(r.success).toBe(true);
    expect(r.sold).toBe(4);
    expect(r.gain).toBe((item.sellPrice ?? Math.floor(item.price * 0.5)) * 4);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(100000 + r.gain);
    expect(after.pillInventory.find(p => p.type === 'foundation_pill')?.quantity).toBe(2);
  });

  it('卖出超过库存：按实际库存成交，全部卖光后条目移除', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'talisman:fire_talisman')!;
    useGameStore.setState({ talismanInventory: [{ type: 'fire_talisman', quantity: 3 }] });
    const r = useGameStore.getState().sellShopItemBatch(item.id, 99);
    expect(r.success).toBe(true);
    expect(r.sold).toBe(3);
    expect(useGameStore.getState().talismanInventory.find(t => t.type === 'fire_talisman')).toBeUndefined();
  });

  it('库存为零时卖出失败', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'artifact:flying_sword')!;
    const r = useGameStore.getState().sellShopItemBatch(item.id, 5);
    expect(r.success).toBe(false);
    expect(r.sold).toBe(0);
    expect(r.reason).toContain('库存');
  });

  it('配方批量买入降级为单次解锁，不重复扣费', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'pill_recipe:golden_pill')!;
    const r = useGameStore.getState().buyShopItemBatch(item.id, 50);
    expect(r.success).toBe(true);
    expect(r.bought).toBe(1);
    expect(r.cost).toBe(item.price);
    expect(useGameStore.getState().spiritStones).toBe(100000 - item.price);
    expect(useGameStore.getState().unlockedPillRecipes).toContain('golden_pill');
  });

  it('非法数量：失败且不改状态', () => {
    const item = SHOP_ITEMS.find(i => i.id === 'pill:foundation_pill')!;
    expect(useGameStore.getState().buyShopItemBatch(item.id, 0).success).toBe(false);
    expect(useGameStore.getState().sellShopItemBatch(item.id, -3).success).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(100000);
  });
});
