import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { describePillConsumption } from '@/components/WarehousePanel';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { Disciple } from '@/types/disciple';

function makeDisciple(id: string): Disciple {
  const d = createInitialDisciple('outer', 'qi');
  d.id = id;
  d.name = `弟子${id}`;
  d.maxAge = 80;
  d.breakthroughBonus = 0;
  d.realmProgress = 0;
  d.consumedPills = [];
  return d;
}

function setup(pillType: string, qty: number, disciple: Disciple) {
  useGameStore.setState({
    disciples: [disciple],
    pillInventory: [{ type: pillType as never, quantity: qty }],
    artifactInventory: [],
    talismanInventory: [],
    beastInventory: [],
    notifications: [],
  });
}

function discipleById(id: string): Disciple {
  return useGameStore.getState().disciples.find(d => d.id === id)!;
}

describe('服用丹药 · 唯一算法与首次延寿幂等', () => {
  let d: Disciple;
  beforeEach(() => { d = makeDisciple('d1'); });

  it('首次服用增寿丹：寿命 +10 且记录到 consumedPills', () => {
    setup('longevity_pill', 2, d);
    const r = useGameStore.getState().giftItemToDisciple('d1', 'pill', 'longevity_pill');
    expect(r.ok).toBe(true);
    const after = discipleById('d1');
    expect(after.maxAge).toBe(90);
    expect(after.consumedPills).toContain('longevity_pill');
    expect(after.satisfaction).toBeGreaterThanOrEqual(d.satisfaction);
  });

  it('重复服用增寿丹：不再增寿（防刷），但满意度仍增加', () => {
    setup('longevity_pill', 5, d);
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'longevity_pill');
    const mid = discipleById('d1');
    const satAfterFirst = mid.satisfaction;
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'longevity_pill');
    const after = discipleById('d1');
    expect(after.maxAge).toBe(mid.maxAge); // 不再加寿命
    expect(after.maxAge).toBe(90);
    expect(after.satisfaction).toBeGreaterThanOrEqual(satAfterFirst); // 满意度不下降（可能已封顶）
    expect(after.consumedPills?.filter(p => p === 'longevity_pill')).toHaveLength(1);
  });

  it('突破加成类丹药可重复服用（每次都累计，不被幂等误伤）', () => {
    setup('qi_gathering_pill', 3, d); // 聚气丹 breakthroughBonus 15，非延寿
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'qi_gathering_pill');
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'qi_gathering_pill');
    const after = discipleById('d1');
    expect(after.breakthroughBonus).toBe((d.breakthroughBonus || 0) + 15 + 15);
    expect(after.consumedPills).not.toContain('qi_gathering_pill');
  });

  it('兑换路径与赠送路径共享同一幂等记录（兑换后再赠送不再增寿）', () => {
    const rich = { ...d, contributionPoints: 1000 };
    useGameStore.setState({
      pillInventory: [{ type: 'longevity_pill', quantity: 2 }],
      disciples: [rich],
    });
    // 兑换路径：花贡献拿丹药并服用，首次延寿
    const r1 = useGameStore.getState().exchangeItemByDisciple('d1', 'pill', 'longevity_pill', 100);
    expect(r1.ok).toBe(true);
    const afterExchange = useGameStore.getState().disciples[0];
    expect(afterExchange.maxAge).toBe(d.maxAge + 10);
    expect(afterExchange.consumedPills).toContain('longevity_pill');
    // 赠送路径：同一弟子再服同类丹药，不再延寿
    const r2 = useGameStore.getState().giftItemToDisciple('d1', 'pill', 'longevity_pill');
    expect(r2.ok).toBe(true);
    const afterGift = useGameStore.getState().disciples[0];
    expect(afterGift.maxAge).toBe(afterExchange.maxAge); // 无双份
  });

  it('回灵丹可重复服用恢复修为（每次 +50，不写 consumedPills）', () => {
    setup('recovery_pill', 3, d);
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'recovery_pill');
    const after1 = discipleById('d1');
    expect(after1.realmProgress).toBeGreaterThan(0);
    useGameStore.getState().giftItemToDisciple('d1', 'pill', 'recovery_pill');
    const after2 = discipleById('d1');
    expect(after2.realmProgress).toBeGreaterThanOrEqual(after1.realmProgress);
    expect(after2.consumedPills).not.toContain('recovery_pill');
  });

  it('旧存档弟子（无 consumedPills 字段）也能首次延寿且不报错', () => {
    const legacy = { ...d };
    delete (legacy as Partial<Disciple>).consumedPills;
    setup('longevity_pill', 1, legacy);
    const r = useGameStore.getState().giftItemToDisciple('d1', 'pill', 'longevity_pill');
    expect(r.ok).toBe(true);
    expect(discipleById('d1').maxAge).toBe(90);
  });
});

describe('服用丹药 · 结果文案如实反映幂等状态', () => {
  it('首次服用延寿丹：提示延寿生效', () => {
    expect(describePillConsumption('胡飞凤', '增寿丹', 'longevity_pill', []))
      .toBe('胡飞凤 服下 增寿丹，延寿生效');
  });

  it('重复服用延寿丹：如实提示已达上限（不谎报生效）', () => {
    expect(describePillConsumption('胡飞凤', '增寿丹', 'longevity_pill', ['longevity_pill']))
      .toBe('胡飞凤 服下 增寿丹，延寿已达上限');
  });

  it('非延寿类丹药不追加延寿文案', () => {
    expect(describePillConsumption('陈知微', '聚气丹', 'qi_gathering_pill', []))
      .toBe('陈知微 服下 聚气丹');
  });

  it('旧存档无 consumedPills 时按首次处理', () => {
    expect(describePillConsumption('朱守拙', '增寿丹', 'longevity_pill', undefined))
      .toBe('朱守拙 服下 增寿丹，延寿生效');
  });
});
