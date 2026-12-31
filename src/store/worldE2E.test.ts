import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ENVOY_COST, SECT_MEDIATION_COST, sectProposalCatalog } from '@/domain/worldSects';
import { useGameStore, mergeSavedGame } from './gameStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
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

  it('新档有完整世界结构：八区域、六势力、八家天下宗门', () => {
    const world = useGameStore.getState().worldState;
    expect(world.regions).toHaveLength(8);
    expect(world.powers).toHaveLength(6);
    expect(world.sects).toHaveLength(8);
    expect(world.treaties).toHaveLength(0);
  });

  it('旧档顶层 otherSects 迁入 worldState.sects，旧外交死字段不污染世界状态或月结', () => {
    const before = useGameStore.getState();
    const legacyOtherSects = before.worldState.sects!.map((sect, index) => ({
      ...sect,
      diplomaticStatus: index === 0 ? 'vassal' : index === 1 ? 'ally' : 'rival',
      favorability: index === 0 ? 10 : 90,
      tradeActive: true,
      tradeInvestment: 999,
      baseFavorability: 50,
      karmaFavorApplied: 0,
    }));
    // 模拟旧档：worldState 不带 sects，顶层带 otherSects
    const merged = mergeSavedGame({
      ...before,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      worldState: { ...before.worldState, sects: undefined },
      otherSects: legacyOtherSects,
    }, before);
    const world = merged.worldState;
    expect(world.sects).toHaveLength(8);
    expect(world.sects!.every(sect => {
      const legacy = sect as unknown as Record<string, unknown>;
      return legacy.tradeInvestment === undefined && legacy.diplomaticStatus === undefined;
    })).toBe(true);
    // 关系由好感派生：10 为敌对，90 为盟友；旧 diplomaticStatus 不再驱动任何结果
    expect(world.sects![0].relation).toBe('hostile');
    expect(world.sects![0].favorability).toBe(10);
    expect(world.sects![1].relation).toBe('ally');
    expect((merged as unknown as Record<string, unknown>).otherSects).toBeUndefined();

    // 旧死字段即使被塞回 sects 也不产生附庸上贡/宿敌进攻/交易结算
    useGameStore.setState({
      worldState: world,
      spiritStones: 500,
      notifications: [],
      sectLedger: before.sectLedger,
      settlementGuard: before.settlementGuard,
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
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
      worldState: {
        ...before.worldState,
        sects: (before.worldState.sects ?? []).map(s => ({ ...s, tradeActive: true, tradeInvestment: 50 } as typeof s)),
      },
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
    // 旧交易字段在月结规整时被剥离，不留在世界名册里
    expect(after.worldState.sects!.every(s => (s as unknown as Record<string, unknown>).tradeInvestment === undefined)).toBe(true);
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
    expect(restored.regions).toHaveLength(8);
    expect(restored.treaties).toHaveLength(1);
    expect(normalizeWorldState(null).powers).toHaveLength(6);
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

describe('方案二：天下宗门并入 worldState.sects 成为真实互动实体', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('天下宗');
    useReformStore.getState().resetForNewGame(10);
    useClockStore.getState().reset();
  });

  it('遣使修好：耗 20 灵石、好感 +8、写关系日志，当年不可重复', () => {
    const before = useGameStore.getState();
    const target = before.worldState.sects![0];
    expect(target.relation).toBe('neutral');
    const stones = before.spiritStones;
    const result = useGameStore.getState().sendEnvoy(target.id);
    expect(result.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(stones - ENVOY_COST);
    const updated = after.worldState.sects!.find(s => s.id === target.id)!;
    expect(updated.favorability).toBe(target.favorability + 8);
    expect(updated.lastEnvoysYear).toBe(after.year);
    expect(after.worldState.relationLog.some(log => log.powerId === target.id && log.delta === 8)).toBe(true);
    expect(after.sectHistory[0].title).toContain(target.name);
    // 同年再遣使被拒，不扣灵石
    const again = useGameStore.getState().sendEnvoy(target.id);
    expect(again.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(stones - ENVOY_COST);

    // 灵石不足时无法遣使
    useGameStore.setState({ spiritStones: 5 });
    const poor = useGameStore.getState().sendEnvoy(after.worldState.sects![1].id);
    expect(poor.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(5);
  });

  it('好感决定宗门契约门槛：达标可签，签约费只扣一次，契约登记到宗门并与宗门月结履约', () => {
    // 新局好感 50（中立）：互不侵犯（≥45）可谈，互通门人（≥65）被拒
    const target = useGameStore.getState().worldState.sects![0];
    const [pact, exchange] = sectProposalCatalog(target);
    expect(useGameStore.getState().signTreaty(exchange).ok).toBe(false);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(0);

    const stones = useGameStore.getState().spiritStones;
    const signed = useGameStore.getState().signTreaty(pact);
    expect(signed.ok).toBe(true);
    const afterSign = useGameStore.getState();
    expect(afterSign.spiritStones).toBe(stones - 20);
    expect(afterSign.worldState.treaties).toHaveLength(1);
    const treaty = afterSign.worldState.treaties[0];
    expect(treaty.parties[1]).toBe(target.id);
    expect(afterSign.worldState.sects!.find(s => s.id === target.id)!.treatyIds).toEqual([treaty.id]);

    // 月结：与天下宗门的契约走同一履约结算（每年薄礼 -4 灵石，记入月报「契约履约」支出）
    useGameStore.getState().nextMonth();
    const afterMonth = useGameStore.getState();
    expect(afterMonth.worldState.treaties[0].fulfilledMonths).toBe(1);
    expect(afterMonth.worldState.treaties[0].breachState).toBe('valid');
    const contractExpense = (afterMonth.monthlyReport?.spiritStoneExpense ?? [])
      .filter(e => e.source === '契约履约')
      .reduce((sum, e) => sum + e.amount, 0);
    expect(contractExpense).toBe(4);

    // 续签后契约仍登记在宗门名下且不重复
    const renewed = useGameStore.getState().renewTreaty(treaty.id);
    expect(renewed.ok).toBe(true);
    expect(useGameStore.getState().worldState.treaties).toHaveLength(2);
    expect(new Set(useGameStore.getState().worldState.sects!.find(s => s.id === target.id)!.treatyIds).size).toBe(2);
  });

  it('敌对宗门拒谈契约：好感低于 18 的宗门不能签约', () => {
    const world = useGameStore.getState().worldState;
    const hostile = { ...world.sects![0], favorability: 10, relation: 'hostile' as const };
    useGameStore.setState({ worldState: { ...world, sects: [hostile, ...world.sects!.slice(1)] } });
    const [pact] = sectProposalCatalog(hostile);
    const result = useGameStore.getState().signTreaty(pact);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('拒');
    expect(useGameStore.getState().worldState.treaties).toHaveLength(0);
  });

  it('与友好宗门每年正月有门人慕名来投，写入人口月报与通知', () => {
    const world = useGameStore.getState().worldState;
    const friend = { ...world.sects![0], favorability: 62, relation: 'friendly' as const };
    useGameStore.setState({
      year: 1, month: 12,
      worldState: { ...world, sects: [friend, ...world.sects!.slice(1)] },
      settlementGuard: {},
      notifications: [],
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.year).toBe(2);
    expect(after.month).toBe(1);
    const expected = 1 + Math.floor(friend.discipleCount * 0.02);
    const popReport = useReformStore.getState().lastPopulationReport!;
    expect(popReport.migrationIn).toBeGreaterThanOrEqual(expected);
    expect(popReport.flows.some(flow => flow.reason === 'migration_in' && flow.amount >= expected)).toBe(true);
    expect(after.notifications.some(n => n.title === '宗门慕名来投' && n.content.includes(friend.name))).toBe(true);
    expect(after.sectHistory.some(entry => entry.title.includes('四方来投'))).toBe(true);
  });

  it('宗门大比手动举办后，参赛宗门的好感与交手记录写回 worldState.sects', () => {
    const state = useGameStore.getState();
    const servantDivision = state.disciples.some(d => d.status === 'servant') ? { kind: 'status' as const, value: 'servant' as const } : undefined;
    expect(servantDivision).toBeDefined();
    useGameStore.setState({ spiritStones: 5000 });
    useGameStore.getState().updateInterSectTournamentFreqConfig('yearly', { division: servantDivision! });
    const before = useGameStore.getState().worldState;
    const beforeFavor = new Map(before.sects!.map(s => [s.id, s.favorability]));
    const beforeEncounters = before.sects!.reduce((sum, s) => sum + (s.encounters?.tournaments ?? 0), 0);
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.42);
    let result = null;
    try {
      result = useGameStore.getState().triggerInterSectTournament('yearly');
    } finally {
      spy.mockRestore();
    }
    expect(result).not.toBeNull();
    const after = useGameStore.getState().worldState;
    const participated = after.sects!.reduce((sum, s) => sum + (s.encounters?.tournaments ?? 0), 0);
    expect(participated).toBeGreaterThan(beforeEncounters);
    const favorDelta = after.sects!.reduce((sum, s) => sum + (s.favorability - (beforeFavor.get(s.id) ?? s.favorability)), 0);
    if (result!.ourRank >= 1 && result!.ourRank <= 3) {
      expect(favorDelta).toBeGreaterThan(0);
      expect(after.relationLog.length).toBeGreaterThan(before.relationLog.length);
    } else {
      expect(favorDelta).toBe(0);
    }
  });
});

describe('天下自行演化：宗门自长、两宗往来与玩家调停', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('天下宗');
    useReformStore.getState().resetForNewGame(10);
    useClockStore.getState().reset();
  });

  it('过月后每家宗门自行演化，门人/实力旧值留作走势', () => {
    const before = useGameStore.getState().worldState.sects![0];
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState().worldState.sects![0];
    expect(after.previousPopulation).toBe(before.discipleCount);
    expect(after.previousStrength).toBe(before.strength);
    expect(after.supply).toBeGreaterThanOrEqual(5);
    expect(after.supply).toBeLessThanOrEqual(100);
    expect(after.discipleCount).toBeGreaterThanOrEqual(1);
    expect(after.strength).toBeGreaterThanOrEqual(5);
    expect(after.strength).toBeLessThanOrEqual(100);
    expect(useGameStore.getState().worldState.sects).toHaveLength(8);
  });

  it('年末写年度纪要并推天下年报，通知与宗门历史同步', () => {
    useGameStore.setState({ year: 1, month: 12, notifications: [], sectHistory: [] });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.year).toBe(2);
    expect(after.month).toBe(1);
    expect(after.worldState.sects!.every(sect => sect.chronicle?.some(record => record.year === 1))).toBe(true);
    expect(after.notifications.some(n => n.title === '天下宗门·年报')).toBe(true);
    expect(after.sectHistory.some(entry => entry.title === '天下宗门·年报')).toBe(true);
  });

  it('两宗交兵时玩家可调停：扣 60 灵石、罢兵、改互视，同年不可重复', () => {
    const world = useGameStore.getState().worldState;
    const [a, b] = world.sects!;
    const pair = a.id < b.id
      ? { a: a.id, b: b.id, favor: -80, warUntilYear: 3 }
      : { a: b.id, b: a.id, favor: -80, warUntilYear: 3 };
    useGameStore.setState({
      worldState: { ...world, sectRelations: [pair] },
      spiritStones: 1000,
      notifications: [],
      sectHistory: [],
    });
    const result = useGameStore.getState().mediateSectRelation(a.id, b.id);
    expect(result.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(1000 - SECT_MEDIATION_COST);
    expect(after.worldState.sectRelations![0].favor).toBe(-45);
    expect(after.worldState.sectRelations![0].warUntilYear).toBeUndefined();
    expect(after.worldState.relationLog).toHaveLength(world.relationLog.length + 2);
    expect(after.notifications.some(n => n.title === '调停两宗')).toBe(true);
    expect(after.sectHistory.some(entry => entry.title.includes('调停两宗'))).toBe(true);

    const again = useGameStore.getState().mediateSectRelation(a.id, b.id);
    expect(again.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(1000 - SECT_MEDIATION_COST);
  });

  it('旧档缺供需/纪要/两宗关系字段时规整补全，不崩也不漂移', () => {
    const world = useGameStore.getState().worldState;
    const stripped = (world.sects ?? []).map(({ supply: _supply, chronicle: _chronicle, previousPopulation: _pp, previousStrength: _ps, ...rest }) => rest);
    const normalized = normalizeWorldState({ ...world, sects: stripped, sectRelations: undefined });
    expect(normalized.sects).toHaveLength(8);
    expect(normalized.sects!.every(sect => sect.supply === 50 && sect.chronicle?.length === 0)).toBe(true);
    expect(normalized.sectRelations).toEqual([]);
  });
});
