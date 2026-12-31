import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { useClockStore } from '@/store/clockStore';
import { GAME_EVENTS } from '@/data/events';
import { EXPLORATION_ENCOUNTERS } from '@/data/exploration';
import { TASKS } from '@/data/tasks';
import { SHOP_ITEMS } from '@/data/shop';
import { SPECIAL_MATERIALS } from '@/data/specialMaterials';
import { getMaterialName, isBasicResourceId } from '@/types/resource';
import type { ResourceId } from '@/types/resource';
import { getMaterialCount } from '@/domain/resources';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS } from '@/data/beasts';
import type { EventEffect } from '@/types/event';
import type { ShopItem } from '@/types/shop';
import type { ExplorationEncounter } from '@/types/game';

/**
 * 物品与引用路径审计（docs/PATH_LOGIC_STANDARD.md）修复后的永久回归测试。
 * 每条用例对应一条曾真实复现的路径断裂 / 幽灵引用 / 配置冲突缺陷。
 */

function qtyOf(item: ShopItem): number {
  const s = useGameStore.getState();
  if (item.pillType) return s.pillInventory.find(p => p.type === item.pillType)?.quantity ?? 0;
  if (item.artifactType) return s.artifactInventory.find(a => a.type === item.artifactType)?.quantity ?? 0;
  if (item.talismanType) return s.talismanInventory.find(t => t.type === item.talismanType)?.quantity ?? 0;
  if (item.beastType) return s.beastInventory.find(b => b.type === item.beastType)?.quantity ?? 0;
  if (item.materialId) return getMaterialCount(s, item.materialId);
  return 0;
}

describe('物品与引用路径审计回归', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('寻虫宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
  });

  // —— 1. 幽灵材料：事件 / 探索 / 任务 / 事件效果授予的材料必须有定义 ——
  it('事件、探索、任务授予或引用的物品与材料全部已在配置中定义', () => {
    const ghosts: string[] = [];
    const checkEffect = (src: string, e: EventEffect) => {
      if (e.specialMaterial && !SPECIAL_MATERIALS[e.specialMaterial.resourceId]) ghosts.push(`${src}:${getMaterialName(e.specialMaterial.resourceId)}`);
      if (e.addPill && !PILL_CONFIGS[e.addPill.type]) ghosts.push(`${src}:addPill:${e.addPill.type}`);
      if (e.addArtifact && !ARTIFACT_CONFIGS[e.addArtifact.type]) ghosts.push(`${src}:addArtifact:${e.addArtifact.type}`);
      if (e.addTalisman && !TALISMAN_CONFIGS[e.addTalisman.type]) ghosts.push(`${src}:addTalisman:${e.addTalisman.type}`);
      if (e.addBeast && !BEAST_CONFIGS[e.addBeast.type]) ghosts.push(`${src}:addBeast:${e.addBeast.type}`);
      if (e.unlockRecipe) {
        const { kind, type } = e.unlockRecipe;
        const ok = kind === 'pill' ? !!PILL_CONFIGS[type as keyof typeof PILL_CONFIGS]
          : kind === 'artifact' ? !!ARTIFACT_CONFIGS[type as keyof typeof ARTIFACT_CONFIGS]
            : !!TALISMAN_CONFIGS[type as keyof typeof TALISMAN_CONFIGS];
        if (!ok) ghosts.push(`${src}:unlockRecipe:${kind}:${type}`);
      }
    };
    for (const ev of GAME_EVENTS) {
      for (const c of ev.choices) {
        c.effects.forEach(e => checkEffect(ev.id, e));
        c.gamble?.successEffects.forEach(e => checkEffect(`${ev.id}:gamble-ok`, e));
        c.gamble?.failureEffects.forEach(e => checkEffect(`${ev.id}:gamble-fail`, e));
      }
    }
    for (const enc of EXPLORATION_ENCOUNTERS) {
      for (const c of enc.choices) {
        for (const m of c.effects.success.specialMaterials ?? []) {
          if (!SPECIAL_MATERIALS[m.resourceId]) ghosts.push(`explore:${enc.id}:${getMaterialName(m.resourceId)}`);
        }
      }
    }
    for (const t of TASKS) {
      for (const m of t.rewards.specialMaterials ?? []) {
        if (!SPECIAL_MATERIALS[m.resourceId]) ghosts.push(`task:${t.id}:${getMaterialName(m.resourceId)}`);
      }
      for (const type of t.rewards.unlockPillRecipes ?? []) {
        if (!PILL_CONFIGS[type as keyof typeof PILL_CONFIGS]) ghosts.push(`task:${t.id}:unlockPill:${type}`);
      }
      for (const type of t.rewards.unlockArtifactRecipes ?? []) {
        if (!ARTIFACT_CONFIGS[type as keyof typeof ARTIFACT_CONFIGS]) ghosts.push(`task:${t.id}:unlockArtifact:${type}`);
      }
      for (const type of t.rewards.unlockTalismanRecipes ?? []) {
        if (!TALISMAN_CONFIGS[type as keyof typeof TALISMAN_CONFIGS]) ghosts.push(`task:${t.id}:unlockTalisman:${type}`);
      }
    }
    expect(ghosts).toEqual([]);
  });

  // —— 2. 商店买卖往返：买 1 件库存 +1 扣价正确，卖 1 件库存 -1 得价正确 ——
  it('商店每件可售商品都能完成“买入 → 卖出”往返，库存与灵石逐项对得上', () => {
    useGameStore.setState({ spiritStones: 100_000_000 });
    const problems: string[] = [];
    const sellable = SHOP_ITEMS.filter(i => !!(i.pillType || i.artifactType || i.talismanType || i.beastType || i.materialId));
    expect(sellable.length).toBeGreaterThan(0);
    for (const item of sellable) {
      const beforeQty = qtyOf(item);
      const beforeStones = useGameStore.getState().spiritStones;
      const buy = useGameStore.getState().buyShopItem(item.id);
      if (!buy.success) { problems.push(`BUY_FAIL ${item.id} ${buy.reason}`); continue; }
      if (useGameStore.getState().spiritStones !== beforeStones - item.price) problems.push(`BUY_PRICE ${item.id}`);
      if (qtyOf(item) !== beforeQty + 1) problems.push(`BUY_QTY ${item.id} ${beforeQty}->${qtyOf(item)}`);
      const midQty = qtyOf(item);
      const midStones = useGameStore.getState().spiritStones;
      const sell = useGameStore.getState().sellShopItem(item.id);
      if (!sell.success) { problems.push(`SELL_FAIL ${item.id} ${sell.reason}`); continue; }
      const expectedGain = item.sellPrice ?? Math.floor(item.price * 0.5);
      if (sell.gain !== expectedGain) problems.push(`SELL_GAIN ${item.id} ${sell.gain}!=${expectedGain}`);
      if (useGameStore.getState().spiritStones !== midStones + expectedGain) problems.push(`SELL_PRICE ${item.id}`);
      if (qtyOf(item) !== midQty - 1) problems.push(`SELL_QTY ${item.id} ${midQty}->${qtyOf(item)}`);
    }
    expect(problems).toEqual([]);
  });

  // —— 3. 物品五段路径：每一类物品都必须有商品条目、配方与材料定义 ——
  it('每件丹药/法器/符箓/灵兽都有商品条目，且配方材料全部有定义可购买', () => {
    const problems: string[] = [];
    for (const p of Object.values(PILL_CONFIGS)) {
      if (!SHOP_ITEMS.some(i => i.id === `pill_recipe:${p.type}`)) problems.push(`pill_recipe:${p.type}`);
      if (!SHOP_ITEMS.some(i => i.id === `pill:${p.type}`)) problems.push(`pill:${p.type}`);
    }
    for (const a of Object.values(ARTIFACT_CONFIGS)) {
      if (!SHOP_ITEMS.some(i => i.id === `artifact_recipe:${a.type}`)) problems.push(`artifact_recipe:${a.type}`);
      if (!SHOP_ITEMS.some(i => i.id === `artifact:${a.type}`)) problems.push(`artifact:${a.type}`);
    }
    for (const t of Object.values(TALISMAN_CONFIGS)) {
      if (!SHOP_ITEMS.some(i => i.id === `talisman_recipe:${t.type}`)) problems.push(`talisman_recipe:${t.type}`);
      if (!SHOP_ITEMS.some(i => i.id === `talisman:${t.type}`)) problems.push(`talisman:${t.type}`);
    }
    for (const b of Object.values(BEAST_CONFIGS)) {
      if (!SHOP_ITEMS.some(i => i.id === `beast:${b.type}`)) problems.push(`beast:${b.type}`);
    }
    const allMaterials = new Set<ResourceId>();
    for (const cfg of [...Object.values(PILL_CONFIGS), ...Object.values(ARTIFACT_CONFIGS), ...Object.values(TALISMAN_CONFIGS)]) {
      for (const m of cfg.materials) allMaterials.add(m.resourceId);
    }
    for (const id of allMaterials) {
      if (!isBasicResourceId(id) && !SPECIAL_MATERIALS[id]) problems.push(`material_undefined:${id}`);
      if (!SHOP_ITEMS.some(i => i.id === `material:${id}`)) problems.push(`material_shop_missing:${id}`);
    }
    expect(problems).toEqual([]);
  });

  // —— 4. 配置声明：unlocked 标志必须与开局解锁表一致 ——
  it('PILL/ARTIFACT/TALISMAN 配置的 unlocked 标志与开局已解锁配方逐一一致', () => {
    const s = useGameStore.getState();
    const problems: string[] = [];
    for (const p of Object.values(PILL_CONFIGS)) {
      if (p.unlocked !== s.unlockedPillRecipes.includes(p.type)) problems.push(`pill:${p.type}`);
    }
    for (const a of Object.values(ARTIFACT_CONFIGS)) {
      if (a.unlocked !== s.unlockedArtifactRecipes.includes(a.type)) problems.push(`artifact:${a.type}`);
    }
    for (const t of Object.values(TALISMAN_CONFIGS)) {
      if (t.unlocked !== s.unlockedTalismanRecipes.includes(t.type)) problems.push(`talisman:${t.type}`);
    }
    expect(problems).toEqual([]);
  });

  // —— 5. 事件放行堂主弟子：managerId / managerLocked 一并清理 ——
  it('事件 D06 放行正担任堂主的弟子后，该堂口不留悬挂 managerId 与锁定', () => {
    const s = useGameStore.getState();
    const farm = s.buildings.find(b => b.type === 'spirit_farm')!;
    const target = { ...s.disciples[0], status: 'core' as const, realm: 'golden' as const, contributionPoints: 500 };
    useGameStore.setState({
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      pendingEvents: [{ eventId: 'D06', triggeredAt: { year: s.year, month: s.month }, targetDiscipleId: target.id, expiresAt: s.year * 12 + s.month + 1 }],
    });
    useGameStore.getState().setBuildingManager(farm.id, target.id);
    expect(useGameStore.getState().buildings.find(b => b.id === farm.id)!.managerLocked).toBe(true);

    const res = useGameStore.getState().resolveEvent('D06', 'b');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.some(d => d.id === target.id)).toBe(false);
    const f = after.buildings.find(b => b.id === farm.id)!;
    expect(f.managerId).toBeNull();
    expect(f.managerLocked).toBe(false);
  });

  // —— 6. 上品符箓：开光后必须仍有“可用”路径（探索遭遇消耗），不能变成死物品 ——
  it('开光后的上品符箓可在探索遭遇中被选择并消耗', () => {
    const s = useGameStore.getState();
    const disciple = s.disciples[0];
    useGameStore.setState({
      talismanInventory: [{ type: 'fire_talisman', quantity: 1 }],
      specialMaterials: { seven_treasure_sand: 2 },
      disciples: s.disciples.map(d => (d.id === disciple.id ? { ...d, onTrialId: 'trial:x' } : d)),
    });
    expect(useGameStore.getState().polishItem('talisman', 'fire_talisman').ok).toBe(true);
    expect(useGameStore.getState().refinedItems['talisman:fire_talisman']).toBe(1);

    const encounter: ExplorationEncounter = {
      id: 'enc_refined_test',
      trialId: 'trial:x',
      regionId: 'outer',
      name: '试炼遭遇',
      description: '……',
      choices: [{
        label: '上前',
        description: '……',
        successChance: 0.5,
        effects: { success: { notificationText: '成' }, failure: { notificationText: '败' } },
      }],
    };
    useGameStore.setState({ pendingEncounters: [encounter] });
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      useGameStore.getState().resolveExplorationEncounter(0, 'fire_talisman');
    } finally {
      spy.mockRestore();
    }
    const after = useGameStore.getState();
    expect(after.refinedItems['talisman:fire_talisman'] ?? 0).toBe(0);
    expect(after.pendingEncounters).toHaveLength(0);
    // 普通库存不会被反向扣成负数
    expect(after.talismanInventory.every(t => t.quantity >= 0)).toBe(true);
  });

  it('只有上品符箓、没有普通符箓时，赠予/兑换不会误通过校验或扣成负数', () => {
    const s = useGameStore.getState();
    const target = { ...s.disciples[0], equippedTalisman: null as null, contributionPoints: 500 };
    useGameStore.setState({
      disciples: s.disciples.map(d => (d.id === target.id ? target : d)),
      talismanInventory: [{ type: 'fire_talisman', quantity: 0 }],
      refinedItems: { 'talisman:fire_talisman': 1 },
    });
    const gift = useGameStore.getState().giftItemToDisciple(target.id, 'talisman', 'fire_talisman', 10);
    expect(gift.ok).toBe(false);
    const ex = useGameStore.getState().exchangeItemByDisciple(target.id, 'talisman', 'fire_talisman', 10);
    expect(ex.ok).toBe(false);
    expect(useGameStore.getState().refinedItems['talisman:fire_talisman']).toBe(1);
    expect(useGameStore.getState().talismanInventory.every(t => t.quantity >= 0)).toBe(true);
  });
});
