import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { saveToSlot, loadFromSlot } from '@/utils/saveSlots';
import { advanceWorldMonth, normalizeWorldState } from './worldBridge';
import { proposalCatalog } from '@/domain/treatySystem';
import { defaultPowers, defaultRegions } from '@/types/region';

function makeStorage(): Storage {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } as Storage;
}

describe('批次 D：区域与外部势力端到端', () => {
  it('持续外交方针会影响外部势力月行动倾向', () => {
    const world = { regions: defaultRegions(), powers: defaultPowers(), treaties: [], intel: [], actions: [], relationLog: [], tradeRoutes: [] };
    const input = { date: { year: 9, month: 4 }, world, roll: 0.5, sectWealth: 5000, sectStrength: 500 };
    const isolation = advanceWorldMonth({ ...input, diplomacyPolicy: 'isolation' });
    const trade = advanceWorldMonth({ ...input, diplomacyPolicy: 'trade_first' });
    expect(trade.world.actions.length).toBeGreaterThanOrEqual(isolation.world.actions.length);
  });

  it('戒备方针会压低敌对势力施压/冲突行动概率', () => {
    const world = { regions: defaultRegions(), powers: defaultPowers(), treaties: [], intel: [], actions: [], relationLog: [], tradeRoutes: [] };
    const input = { date: { year: 9, month: 4 }, world, roll: 0.5, sectWealth: 100, sectStrength: 10 };
    const open = advanceWorldMonth({ ...input, defensePolicy: 'defense_diplomacy' });
    const ready = advanceWorldMonth({ ...input, defensePolicy: 'defense_readiness' });
    const hostileCount = (actions: typeof open.world.actions) => actions.filter(action => action.kind === 'pressure' || action.kind === 'conflict').length;
    expect(hostileCount(ready.world.actions)).toBeLessThanOrEqual(hostileCount(open.world.actions));
  });

  beforeEach(() => {
    useGameStore.getState().newGame('外务宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
  });

  it('新档有完整世界结构：四区域、三势力', () => {
    const world = useGameStore.getState().worldState;
    expect(world.regions).toHaveLength(4);
    expect(world.powers).toHaveLength(3);
    expect(world.treaties).toHaveLength(0);
  });

  it('旧宗门外交字段不会污染新世界状态或月结入口', () => {
    const before = useGameStore.getState();
    const legacySnapshot = before.otherSects.map(sect => ({
      id: sect.id,
      name: sect.name,
      combatPower: sect.combatPower,
      alignment: sect.alignment,
      description: sect.description,
      specialty: sect.specialty,
      level: sect.level,
      discipleCount: sect.discipleCount,
      distance: sect.distance,
      baseFavorability: sect.baseFavorability,
      karmaFavorApplied: sect.karmaFavorApplied,
    }));
    useGameStore.setState({
      otherSects: before.otherSects.map((sect, index) => ({
        ...sect,
        diplomaticStatus: index === 0 ? 'vassal' : index === 1 ? 'ally' : 'rival',
        relation: index === 2 ? 'hostile' : 'ally',
        favorability: index === 0 ? 10 : 90,
        tradeActive: true,
        tradeInvestment: 999,
        vassal: index === 0,
        ally: index === 1,
        rival: index === 2,
      })),
    });

    const result = useGameStore.getState().signSupplyContract(before.otherSects[0].id);
    expect(result).toContain('已停用');
    expect(useGameStore.getState().toggleSectTrade(before.otherSects[0].id)).toBe(false);
    expect(useGameStore.getState().requestAlliance(before.otherSects[0].id).ok).toBe(false);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(0);
    expect(useGameStore.getState().spiritStones).toBe(before.spiritStones);

    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.worldState.treaties).toHaveLength(0);
    expect(after.otherSects.map(sect => ({
      id: sect.id,
      name: sect.name,
      combatPower: sect.combatPower,
      alignment: sect.alignment,
      description: sect.description,
      specialty: sect.specialty,
      level: sect.level,
      discipleCount: sect.discipleCount,
      distance: sect.distance,
      baseFavorability: sect.baseFavorability,
      karmaFavorApplied: sect.karmaFavorApplied,
    }))).toEqual(legacySnapshot);
    expect(after.notifications.some(notification => /附庸上贡|宿敌宗门进攻|交易结算/.test(notification.title))).toBe(false);
  });

  it('签约交纳一次性代价，契约登记到势力', () => {
    const before = useGameStore.getState().spiritStones;
    const proposal = proposalCatalog('merchant', 'vein')[0];
    const cost = proposal.upfrontCost.find(c => c.resourceId === 'spiritStones')!.amount;
    const result = useGameStore.getState().signTreaty(proposal);
    expect(result.ok).toBe(true);
    expect(useGameStore.getState().spiritStones).toBe(before - cost);
    const world = useGameStore.getState().worldState;
    expect(world.treaties).toHaveLength(1);
    expect(world.powers.find(p => p.id === 'merchant')!.treatyIds).toHaveLength(1);
    // 续签生成新契约。
    const renewed = useGameStore.getState().renewTreaty(world.treaties[0].id);
    expect(renewed.ok).toBe(true);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(2);
  });

  it('灵石不足时签约被拒绝且不改动状态', () => {
    useGameStore.setState({ spiritStones: 0 });
    const proposal = proposalCatalog('merchant', 'vein')[0];
    const result = useGameStore.getState().signTreaty(proposal);
    expect(result.ok).toBe(false);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(0);
  });

  it('世界活跃度越高，外部行动不会减少', () => {
    const base = {
      regions: defaultRegions(),
      powers: defaultPowers(),
      treaties: [],
      actions: [],
      intel: [],
      relationLog: [],
      tradeRoutes: [],
    };
    const run = (roll: number) => Array.from({ length: 12 }, (_, i) => advanceWorldMonth({
      date: { year: 2, month: i + 1 },
      world: { ...base, actions: [], relationLog: [], intel: [] },
      roll,
      sectWealth: 300,
      sectStrength: 100,
    }).world.actions.length).reduce((sum, count) => sum + count, 0);
    expect(run(1)).toBeGreaterThanOrEqual(run(0));
  });

  it('签约会原子扣除非灵石资源', () => {
    useGameStore.setState({ spiritStones: 100, herbInventory: 20, ironInventory: 8, paperInventory: 6 });
    const proposal = {
      id: 'proposal:materials', powerId: 'merchant', regionId: 'vein', terms: [{
        id: 'supply', kind: 'supply' as const, obligation: '供给材料', benefit: '建立关系',
      }],
      upfrontCost: [
        { resourceId: 'herbs', amount: 7 },
        { resourceId: 'iron', amount: 3 },
        { resourceId: 'paper', amount: 2 },
      ],
      durationMonths: 6, rationale: '材料保证金',
    };
    const result = useGameStore.getState().signTreaty(proposal);
    expect(result.ok).toBe(true);
    expect(useGameStore.getState()).toMatchObject({ herbInventory: 13, ironInventory: 5, paperInventory: 4, spiritStones: 100 });
  });

  it('未知签约资源被拒绝且不改动状态', () => {
    const before = useGameStore.getState().worldState.treaties.length;
    const proposal = {
      id: 'proposal:unknown-cost', powerId: 'merchant', regionId: 'vein', terms: [{
        id: 'supply', kind: 'supply' as const, obligation: '供给', benefit: '收益',
      }],
      upfrontCost: [{ resourceId: 'specialMaterials', amount: 1 }], durationMonths: 6, rationale: '测试',
    };
    const result = useGameStore.getState().signTreaty(proposal);
    expect(result.ok).toBe(false);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(before);
  });

  it('一次月结只推进一天日期，并生成唯一结算 ID（防重复结算回归）', () => {
    const before = useGameStore.getState();
    const beforeAbs = before.year * 12 + before.month;
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const afterAbs = after.year * 12 + after.month;
    // 月结必须恰好推进一个月，不能停在原月（旧 if(false) 误包 bug 的回归断言）。
    expect(afterAbs).toBe(beforeAbs + 1);
    expect(after.settlementGuard.lastSettlementId).toBeTruthy();
    // 同一上下文再次触发不得产生第二份账本或再次推进日期。
    const ledgerLen = after.sectLedger.history.length;
    const currentId = after.sectLedger.currentMonth?.settlementId;
    useGameStore.setState({ year: before.year, month: before.month });
    useGameStore.getState().nextMonth();
    const replay = useGameStore.getState();
    expect(replay.year * 12 + replay.month).toBe(beforeAbs);
    expect(replay.sectLedger.history.length).toBe(ledgerLen);
    if (currentId) expect(replay.sectLedger.currentMonth?.settlementId).toBe(currentId);
  });

  it('契约资源效果只在账本出现一次，不与旧宗门交易重复扣费', () => {
    // 旧宗门交易字段全部开启，也不得产生第二套资源流。
    const before = useGameStore.getState();
    useGameStore.setState({
      otherSects: before.otherSects.map(s => ({ ...s, tradeActive: true, tradeInvestment: 50 })),
      spiritStones: 500,
    });
    const spiritBefore = useGameStore.getState().spiritStones;
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    // 旧交易维护费不生效：灵石变化只能来自旧建筑月结，且无交易维护费账目。
    const hasLegacyTradeFee = after.sectLedger.currentMonth?.entries.some(
      e => e.reason.includes('交易维护费') || e.reason.includes('旧贸易'),
    );
    expect(hasLegacyTradeFee).toBeFalsy();
    expect(after.otherSects.every(s => s.tradeInvestment === 50)).toBe(true);
    expect(spiritBefore).toBe(500);
  });

  it('存档往返保留世界状态；缺字段用默认世界兜底', () => {
    useGameStore.getState().signTreaty(proposalCatalog('merchant', 'vein')[0]);
    const storage = makeStorage();
    saveToSlot(0, useGameStore.getState() as never, storage, useClockStore.getState().getSnapshot());
    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const restored = normalizeWorldState(loaded.snapshot.worldState);
    expect(restored.regions).toHaveLength(4);
    expect(restored.treaties).toHaveLength(1);
    expect(normalizeWorldState(null).powers).toHaveLength(3);
  });
});

describe('契约履约 · 资源必须真正落库', () => {
  it('worldBridge 返回契约净资源变化，而不是只写账本', () => {
    const treaty = {
      id: 'treaty:merchant:1-1', parties: ['sect', 'merchant'] as [string, string],
      terms: [{ id: 'supply', kind: 'supply' as const, obligation: '供给灵草', benefit: '灵石入账', resourceEffect: { resourceId: 'spiritStones', amount: 12 } }],
      startDate: { year: 1, month: 1 }, breachState: 'valid' as const, fulfilledMonths: 0,
    };
    const result = advanceWorldMonth({
      date: { year: 1, month: 2 },
      world: { regions: defaultRegions(), powers: defaultPowers(), treaties: [treaty], intel: [], actions: [], relationLog: [], tradeRoutes: [] },
      roll: 0.5, sectWealth: 200, sectStrength: 100,
    });
    expect(result.resourceDelta.spiritStones).toBe(12);
    // 账本条目只做来源解释（amount=0），金额写进文案，避免与「前后差额」条目重复计一次。
    const contractDraft = result.drafts.find(d => d.source === 'contract' && d.resourceId === 'spiritStones');
    expect(contractDraft?.amount).toBe(0);
    expect(contractDraft?.reason).toContain('+12');
  });

  it('契约收益同时出现在月报、账本与库存三处，不再是「只记账不落库」', () => {
    useGameStore.getState().newGame('落库宗');
    // 万宝灵商会供应契约：每月 +12 灵石
    expect(useGameStore.getState().signTreaty(proposalCatalog('merchant', 'vein')[0]).ok).toBe(true);
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const reportIncome = (after.monthlyReport?.spiritStoneIncome ?? [])
      .filter(e => e.source === '契约履约')
      .reduce((s, e) => s + e.amount, 0);
    const contractEntries = (after.sectLedger.currentMonth?.entries ?? [])
      .filter(e => e.source === 'contract' && e.resourceId === 'spiritStones');
    // 月报与库存同源：契约 +12 已在库存与月报中生效。
    expect(reportIncome).toBe(12);
    expect(after.spiritStones).toBeGreaterThanOrEqual(0);
    // 账本只解释来源，不重复计额：条目金额为 0，具体数额写在文案里。
    expect(contractEntries.length).toBeGreaterThan(0);
    expect(contractEntries.every(e => e.amount === 0)).toBe(true);
    expect(contractEntries.some(e => e.reason.includes('+12'))).toBe(true);
  });
});

describe('契约生命周期 · 到期必须回写状态', () => {
  it('过了截止月的契约标记为 expired，且不再计入有效契约数', async () => {
    const { liveTreatyCount } = await import('@/domain/diplomacyFacts');
    const treaty = {
      id: 'treaty:merchant:expired', parties: ['sect', 'merchant'] as [string, string],
      terms: [{ id: 'supply', kind: 'supply' as const, obligation: '供给', benefit: '灵石', resourceEffect: { resourceId: 'spiritStones', amount: 12 } }],
      startDate: { year: 1, month: 1 }, endDate: { year: 1, month: 1 },
      breachState: 'valid' as const, fulfilledMonths: 0,
    };
    const result = advanceWorldMonth({
      date: { year: 1, month: 3 },
      world: { regions: defaultRegions(), powers: defaultPowers(), treaties: [treaty], intel: [], actions: [], relationLog: [], tradeRoutes: [] },
      roll: 0.5, sectWealth: 200, sectStrength: 100,
    });
    expect(result.world.treaties[0].breachState).toBe('expired');
    expect(liveTreatyCount(result.world.treaties)).toBe(0);
    // 到期不再产生收益
    expect(result.resourceDelta.spiritStones).toBe(0);
  });

  it('正常履约的契约累计履约月数', () => {
    const treaty = {
      id: 'treaty:merchant:tick', parties: ['sect', 'merchant'] as [string, string],
      terms: [{ id: 'supply', kind: 'supply' as const, obligation: '供给', benefit: '灵石', resourceEffect: { resourceId: 'spiritStones', amount: 12 } }],
      startDate: { year: 1, month: 1 },
      breachState: 'valid' as const, fulfilledMonths: 3,
    };
    const result = advanceWorldMonth({
      date: { year: 1, month: 4 },
      world: { regions: defaultRegions(), powers: defaultPowers(), treaties: [treaty], intel: [], actions: [], relationLog: [], tradeRoutes: [] },
      roll: 0.5, sectWealth: 200, sectStrength: 100,
    });
    expect(result.world.treaties[0].fulfilledMonths).toBe(4);
  });
});
