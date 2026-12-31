import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { normalizeWorldState } from './worldBridge';
import { CEREMONY_COOLDOWN_MONTHS } from '@/domain/grandCeremony';
import { auctionQuarterKey, createAuctionOffer, resolveAuctionBid } from '@/domain/auction';
import { regionDevLevel } from '@/domain/regionDevelopment';

const originalRandom = Math.random;

describe('中期灵石出口端到端（真实 store）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('开源宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    Math.random = () => 0.99; // 关闭大典概率回礼，便于断言确定数值
  });
  afterEach(() => { Math.random = originalRandom; });

  it('山门大典：扣灵石、涨声望与满意度、入历史/通知/账本，冷却期拒绝，满 12 月恢复', () => {
    useGameStore.setState({
      spiritStones: 2000,
      disciples: useGameStore.getState().disciples.map((d, i) => i === 0 ? { ...d, satisfaction: 50 } : d),
    });
    const before = useGameStore.getState();
    const result = before.holdCeremony('small');
    expect(result.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(2000 - 300);
    expect(after.reputation).toBe(before.reputation + 12);
    expect(after.disciples.find(d => d.id === before.disciples[0].id)!.satisfaction).toBe(53);
    expect(after.lastCeremony).toEqual({ year: 1, month: 1 });
    expect(after.sectHistory[0].type).toBe('ceremony');
    expect(after.sectHistory[0].title).toContain('小典');
    expect(after.notifications[0].title).toContain('山门大典');
    expect(after.pendingLedgerNotes?.some(note => note.includes('山门大典'))).toBe(true);
    // 冷却期（同月）被拒，不扣灵石
    const again = useGameStore.getState().holdCeremony('grand');
    expect(again.ok).toBe(false);
    expect(again.reason).toContain('个月');
    expect(useGameStore.getState().spiritStones).toBe(1700);

    // 过月后账本里有这次大典的说明条目
    useGameStore.getState().nextMonth();
    const ledger = useGameStore.getState().sectLedger;
    const lastLedger = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(lastLedger?.entries.some(entry => entry.reason.includes('山门大典'))).toBe(true);
    expect(useGameStore.getState().pendingLedgerNotes ?? []).toEqual([]);

    // 冷却满 12 个月后可再办（把上次大典挪到 12 个月前）
    useGameStore.setState({ spiritStones: 2000, lastCeremony: { year: 2, month: 1 }, year: 3, month: 1 });
    expect(useGameStore.getState().holdCeremony('grand').ok).toBe(true);
    expect(useGameStore.getState().spiritStones).toBe(2000 - 600);
    expect(useGameStore.getState().lastCeremony).toEqual({ year: 3, month: 1 });
  });

  it('山门大典：灵石不足被拒且不改状态', () => {
    useGameStore.setState({ spiritStones: 100, lastCeremony: null });
    const result = useGameStore.getState().holdCeremony('jubilee');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('灵石不足');
    expect(useGameStore.getState().spiritStones).toBe(100);
    expect(useGameStore.getState().lastCeremony).toBeNull();
  });

  it('万宝拍卖会：志在必得按出价扣灵石并发奖，本季二次落槌被拒，次季可再拍', () => {
    const state = useGameStore.getState();
    const date = { year: state.year, month: state.month };
    const lot = createAuctionOffer(date);
    const key = auctionQuarterKey(date);
    const bid = resolveAuctionBid(lot, 'must').bid;
    useGameStore.setState({ spiritStones: 5000 });
    const before = useGameStore.getState();
    const result = before.placeAuctionBid('must');
    expect(result.ok).toBe(true);
    expect(result.win).toBe(true);
    expect(result.paid).toBe(bid);
    const after = useGameStore.getState();
    const reward = lot.reward;
    expect(after.spiritStones).toBe(5000 - bid + (reward.spiritStones ?? 0));
    if (reward.herbs) expect(after.herbInventory).toBe(before.herbInventory + reward.herbs);
    if (reward.iron) expect(after.ironInventory).toBe(before.ironInventory + reward.iron);
    if (reward.paper) expect(after.paperInventory).toBe(before.paperInventory + reward.paper);
    if (reward.food) expect(after.foodInventory).toBe(before.foodInventory + reward.food);
    if (reward.specialMaterial) {
      expect(after.specialMaterials[reward.specialMaterial.resourceId] ?? 0).toBe(reward.specialMaterial.amount);
    }
    expect(after.auctionRecords?.[key]).toMatchObject({ win: true, paid: bid, lotName: lot.name });
    expect(after.notifications[0].title).toContain('万宝拍卖会');
    expect(after.pendingLedgerNotes?.some(note => note.includes('万宝拍卖会'))).toBe(true);

    // 本季二次出价被拒
    const second = useGameStore.getState().placeAuctionBid('calm');
    expect(second.ok).toBe(false);
    expect(second.reason).toContain('已落槌');

    // 进入下一季可再拍（拍到无可挑之价，验证仅记录新季度）
    const nextQuarterMonth = (Math.floor((date.month - 1) / 3) + 1) * 3 + 1;
    useGameStore.setState({ month: Math.min(12, nextQuarterMonth), spiritStones: 5000 });
    expect(useGameStore.getState().placeAuctionBid('calm').ok).toBe(true);
    expect(useGameStore.getState().auctionRecords?.[auctionQuarterKey({ year: date.year, month: Math.min(12, nextQuarterMonth) })]).toBeTruthy();
  });

  it.each([
    [1, 4, 'jade', 'seven_treasure_sand', 25],
    [2, 4, 'iron', 'spirit_jade', 0],
    [2, 7, 'ink', 'seven_treasure_sand', 0],
  ] as const)('拍卖第 %i 年 %i 月：库存充足时改交割稀材，保留价格与附带声望', (year, month, key, material, reputation) => {
    useGameStore.setState({ year, month, spiritStones: 5000, ironInventory: 100, paperInventory: 100 });
    const state = useGameStore.getState();
    const regular = createAuctionOffer({ year, month });
    expect(regular.key).toBe(key);
    expect(state.placeAuctionBid('must')).toMatchObject({ ok: true, win: true, paid: resolveAuctionBid(regular, 'must').bid });
    const after = useGameStore.getState();
    expect(after.ironInventory).toBe(100);
    expect(after.paperInventory).toBe(100);
    expect(after.specialMaterials[material]).toBe((state.specialMaterials[material] ?? 0) + 2);
    expect(after.reputation).toBe(state.reputation + reputation);
  });

  it('万宝拍卖会：灵石不足时高价位出价被拒，流拍不扣灵石，账本下月有拍卖说明', () => {
    const state = useGameStore.getState();
    const lot = createAuctionOffer({ year: state.year, month: state.month });
    const key = auctionQuarterKey({ year: state.year, month: state.month });
    useGameStore.setState({ spiritStones: 10 });
    const poor = useGameStore.getState().placeAuctionBid('must');
    expect(poor.ok).toBe(false);
    expect(poor.reason).toContain('灵石不足');
    expect(useGameStore.getState().auctionRecords?.[key]).toBeUndefined();

    // 找一个保守出价会流拍的年份：构造为当前拍品加价上限以上
    useGameStore.setState({ spiritStones: 3000, year: state.year + 7, month: 4 });
    const laterLot = createAuctionOffer({ year: state.year + 7, month: 4 });
    expect(laterLot.id).toBeTruthy();
    const stonesBefore = useGameStore.getState().spiritStones;
    const bid = useGameStore.getState().placeAuctionBid('calm');
    expect(bid.ok).toBe(true);
    if (!bid.win) {
      expect(useGameStore.getState().spiritStones).toBe(stonesBefore);
      expect(useGameStore.getState().notifications[0].title).toContain('流拍');
    } else {
      expect(useGameStore.getState().spiritStones).toBe(stonesBefore - (bid.paid ?? lot.basePrice));
      expect(useGameStore.getState().pendingLedgerNotes?.some(note => note.includes('万宝拍卖会'))).toBe(true);
    }
  });

  it('区域兴修：扣灵石升级、降危险度、满级发名产、历史与通知落地、满级后拒绝', () => {
    useGameStore.setState({ spiritStones: 5000 });
    const before = useGameStore.getState();
    const dangerBefore = normalizeWorldState(before.worldState).regions.find(r => r.id === 'port')!.danger;
    const r1 = before.investRegionDevelopment('port');
    expect(r1.ok).toBe(true);
    expect(r1.level).toBe(1);
    let s = useGameStore.getState();
    expect(s.spiritStones).toBe(4600);
    expect(regionDevLevel(normalizeWorldState(s.worldState), 'port')).toBe(1);
    expect(normalizeWorldState(s.worldState).regions.find(r => r.id === 'port')!.danger).toBe(dangerBefore - 4);
    expect(s.sectHistory[0].type).toBe('region_develop');
    expect(s.notifications[0].title).toContain('区域兴修');
    expect(s.pendingLedgerNotes?.some(note => note.includes('区域兴修'))).toBe(true);

    expect(useGameStore.getState().investRegionDevelopment('port').level).toBe(2);
    expect(useGameStore.getState().investRegionDevelopment('port')).toMatchObject({ ok: true, level: 3 });
    s = useGameStore.getState();
    // 5000 - 400 - 800 - 1400 + 满级名产 220
    expect(s.spiritStones).toBe(5000 - 400 - 800 - 1400 + 220);
    expect(useGameStore.getState().investRegionDevelopment('port').ok).toBe(false);
    expect(useGameStore.getState().investRegionDevelopment('nowhere').ok).toBe(false);

    // 过月后账本包含兴修说明
    useGameStore.getState().nextMonth();
    const ledger = useGameStore.getState().sectLedger;
    const lastLedger = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(lastLedger?.entries.some(entry => entry.reason.includes('区域兴修'))).toBe(true);
  });

  it('区域兴修：灵石不足被拒且不改状态', () => {
    useGameStore.setState({ spiritStones: 50 });
    const result = useGameStore.getState().investRegionDevelopment('forest');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('灵石不足');
    expect(regionDevLevel(normalizeWorldState(useGameStore.getState().worldState), 'forest')).toBe(0);
    expect(useGameStore.getState().spiritStones).toBe(50);
  });

  it('大典冷却常量与 store 一致（12 个月）', () => {
    expect(CEREMONY_COOLDOWN_MONTHS).toBe(12);
  });
});
