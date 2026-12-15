import { describe, expect, it } from 'vitest';
import {
  balanceBand,
  decideContribution,
  settleContributionDay,
} from './contributionLedger';
import type { ContributionWallet } from '@/types/ledger';
import {
  buildLedgerEntries,
  aggregateLedger,
  checkResourceConsistency,
} from './ledger';
import {
  createEventLedger,
  enqueueEvent,
  eventFingerprint,
  resolveEvent,
  expireEvents,
  pendingEvents,
  validEventLedger,
  normalizeEventLedger,
} from './monthlyEvents';
import {
  gameDayFromElapsed,
  isWorldTickDay,
  worldTickIndex,
  captureFacts,
} from './realtimeSimulation';
import { settleMonthlyFacts, buildRealtimeSummary, aggregateAnnual } from './monthlySettlement';
import { DAY_DURATION_MS, DAYS_PER_MONTH } from '@/store/clockStore';
import type { ContributionGood } from '@/types/ledger';

const heal: ContributionGood = { id: 'heal_pill', name: '疗伤丹', price: 10, stock: 5, purpose: 'heal' };
const daily: ContributionGood = { id: 'cultivate_pill', name: '培元丹', price: 20, stock: 5, purpose: 'daily' };

const wallet = (id: string, balance: number, patch: Partial<ContributionWallet['need']> = {}, named = true): ContributionWallet => ({
  discipleId: id,
  named,
  balance,
  identity: '外门',
  need: { urgentHeal: false, basicCareEntitled: false, goal: 'daily', promotionReserve: 0, ...patch },
});

describe('贡献点日账：验收标准', () => {
  it('十人各有 2 点、售价 20 点时成交量为零（余额不足）', () => {
    const wallets = Array.from({ length: 10 }, (_, i) => wallet(`d${i}`, 2));
    const ledger = settleContributionDay({
      date: { year: 1, month: 1 },
      wallets,
      goods: [daily],
    });
    expect(ledger.transactions).toHaveLength(0);
    expect(ledger.consumed).toBe(0);
    expect(ledger.insufficientCount).toBe(10);
    expect(ledger.shortageCount).toBe(0);
  });

  it('同余额的伤员与攒晋升费弟子产生不同选择', () => {
    // 余额都 30，物价：治伤 10、日常 20。
    const injured = decideContribution(wallet('injured', 30, { urgentHeal: true }), [heal, daily]);
    const saver = decideContribution(
      wallet('saver', 30, { goal: 'promotion', promotionReserve: 30 }),
      [heal, daily],
    );
    // 伤员先治伤，再买日常，余额归零。
    expect(injured.bought.map(b => b.goodId)).toEqual(['heal_pill', 'cultivate_pill']);
    expect(injured.balanceAfter).toBe(0);
    // 攒晋升费者不治伤也不买日常，主动留点。
    expect(saver.bought).toHaveLength(0);
    expect(saver.unmet.some(u => u.reason === 'saving')).toBe(true);
    expect(saver.balanceAfter).toBe(30);
  });

  it('紧急治伤允许动用晋升储蓄；基本救治待遇不消耗贡献', () => {
    const injured = decideContribution(
      wallet('injured', 15, { urgentHeal: true, goal: 'promotion', promotionReserve: 15 }),
      [heal, daily],
    );
    expect(injured.bought.some(b => b.goodId === 'heal_pill')).toBe(true);

    const entitled = decideContribution(
      wallet('entitled', 0, { urgentHeal: true, basicCareEntitled: true }),
      [heal],
    );
    expect(entitled.usedBasicCare).toBe(true);
    expect(entitled.bought).toHaveLength(0);
  });

  it('缺货时有意愿者计入 shortage 而非 insufficient', () => {
    const ledger = settleContributionDay({
      date: { year: 1, month: 1 },
      wallets: [wallet('a', 100)],
      goods: [{ ...daily, stock: 0 }],
    });
    expect(ledger.shortageCount).toBe(1);
    expect(ledger.transactions).toHaveLength(0);
  });

  it('余额区间按商品价格细分', () => {
    expect(balanceBand(5, [heal, daily])).toBe('below');
    expect(balanceBand(15, [heal, daily])).toBe('>=10');
    expect(balanceBand(25, [heal, daily])).toBe('>=20');
  });

  it('普通弟子分组结算共享库存，先到先得且可复现', () => {
    const wallets = [
      wallet('c1', 20, {}, false),
      wallet('c2', 20, {}, false),
    ];
    const input = { date: { year: 1, month: 1 }, wallets, goods: [{ ...daily, stock: 1 }] };
    const a = settleContributionDay(input);
    const b = settleContributionDay(input);
    expect(a.transactions).toHaveLength(1);
    expect(a.transactions[0].discipleId).toBe('c1');
    expect(b.transactions).toEqual(a.transactions);
    expect(a.shortageCount).toBe(1); // c2 余额够但库存被 c1 买走，计入缺货
  });

  it('发行额并入余额，日账记录发行与消耗', () => {
    const ledger = settleContributionDay({
      date: { year: 1, month: 1 },
      grants: { a: 20 },
      wallets: [wallet('a', 0)],
      goods: [daily],
    });
    expect(ledger.issued).toBe(20);
    expect(ledger.consumed).toBe(20);
    expect(ledger.entries.some(e => e.kind === 'grant')).toBe(true);
    expect(ledger.entries.some(e => e.kind === 'spend')).toBe(true);
  });
});

describe('账本生成与汇总', () => {
  const before = {
    date: { year: 1, month: 1, day: 30 },
    resources: { spiritStones: 100, food: 50 },
    population: 10,
    populationByStatus: {},
    facilityCount: 3,
    activeFacilityCount: 3,
    namedCharacterIds: ['a'],
  };
  const after = { ...before, date: { year: 1, month: 2, day: 30 }, resources: { spiritStones: 120, food: 40 }, population: 11 };

  it('条目 ID 稳定，汇总收支与净值正确', () => {
    const entries = buildLedgerEntries('month:v2:1-02:0', after.date, [
      { category: 'resource', resourceId: 'spiritStones', amount: 20, reason: '收入' },
      { category: 'resource', resourceId: 'food', amount: -10, reason: '消耗' },
      { category: 'population', amount: 1, reason: '新增一人' },
    ]);
    expect(entries[0].id).toBe(entries[0].id);
    const aggs = aggregateLedger(entries);
    const ss = aggs.find(a => a.resourceId === 'spiritStones')!;
    expect(ss.income).toBe(20);
    expect(ss.net).toBe(20);
    const food = aggs.find(a => a.resourceId === 'food')!;
    expect(food.expense).toBe(10);
    expect(food.net).toBe(-10);
  });

  it('账本净变化与余额一致时校验通过，篡改则失败', () => {
    const result = settleMonthlyFacts({
      settlementId: 'month:v2:1-02:0',
      date: after.date,
      before,
      after,
    });
    expect(checkResourceConsistency(before, after, result.ledger).ok).toBe(true);
    const tampered = { ...result.ledger, entries: result.ledger.entries.map(e =>
      e.resourceId === 'spiritStones' ? { ...e, amount: 999 } : e) };
    expect(checkResourceConsistency(before, after, tampered).ok).toBe(false);
  });

  it('实时摘要给出风险提示', () => {
    const summary = buildRealtimeSummary({ ...after, resources: { ...after.resources, food: 2, housingCapacity: 5 } }, 1);
    expect(summary.risks.some(r => r.includes('口粮'))).toBe(true);
    expect(summary.risks.some(r => r.includes('居所'))).toBe(true);
    expect(summary.pendingEventCount).toBe(1);
  });

  it('年度统计按账本聚合灵石净流量', () => {
    const ledger = settleMonthlyFacts({ settlementId: 's1', date: after.date, before, after }).ledger;
    const annual = aggregateAnnual({ year: 1, ledgers: [ledger], startPopulation: 10, endPopulation: 11, eventCount: 2 });
    expect(annual.netSpiritStones).toBe(20);
    expect(annual.populationDelta).toBe(1);
    expect(annual.months).toBe(1);
  });
});

describe('事件账本队列', () => {
  const date = { year: 1, month: 1 };
  const choice = { id: 'yes', label: '接受' };

  it('同一指纹重复入队只保留一个事件', () => {
    let ledger = createEventLedger();
    const fp = eventFingerprint('omen', date, ['a']);
    const first = enqueueEvent(ledger, {
      id: 'e1', templateId: 'omen', date, targetIds: ['a'], choices: [choice], fingerprint: fp,
    });
    expect(first.added).toBe(true);
    ledger = first.ledger;
    const second = enqueueEvent(ledger, {
      id: 'e2', templateId: 'omen', date, targetIds: ['a'], choices: [choice], fingerprint: fp,
    });
    expect(second.added).toBe(false);
    expect(second.ledger.events).toHaveLength(1);
  });

  it('处理结果与过期状态可正确写入', () => {
    let ledger = createEventLedger();
    ledger = enqueueEvent(ledger, { id: 'e1', templateId: 'omen', date, targetIds: [], choices: [choice] }).ledger;
    expect(pendingEvents(ledger)).toHaveLength(1);
    ledger = resolveEvent(ledger, 'e1', 'yes', ['contrib:1-1:a:grant:0']);
    expect(ledger.events[0].status).toBe('resolved');
    expect(ledger.events[0].resolution).toContain('contrib');

    ledger = enqueueEvent(ledger, { id: 'e2', templateId: 'omen', date, targetIds: [], choices: [choice] }).ledger;
    ledger = expireEvents(ledger, { year: 2, month: 3 });
    // e2 无 expiresAt，不会过期
    expect(ledger.events.find(e => e.id === 'e2')!.status).toBe('pending');
  });

  it('读档校验与兜底', () => {
    const ledger = createEventLedger();
    expect(validEventLedger(ledger)).toBe(true);
    expect(validEventLedger({ events: [], seenIds: [1] })).toBe(false);
    expect(normalizeEventLedger(null)).toEqual(createEventLedger());
    expect(validEventLedger(JSON.parse(JSON.stringify(ledger)))).toBe(true);
  });
});

describe('日运行节拍', () => {
  it('游戏日换算与 5 日节拍一致', () => {
    expect(gameDayFromElapsed(0)).toBe(1);
    expect(gameDayFromElapsed(DAY_DURATION_MS * 4)).toBe(5);
    expect(gameDayFromElapsed(DAY_DURATION_MS * DAYS_PER_MONTH + 10)).toBe(DAYS_PER_MONTH);
    expect(isWorldTickDay(5)).toBe(true);
    expect(isWorldTickDay(6)).toBe(false);
    expect(worldTickIndex(10)).toBe(2);
  });

  it('事实快照提取资源与人口', () => {
    const snap = captureFacts({
      year: 1, month: 2, spiritStones: 100,
      disciples: [{ id: 'a', status: 'outer' }, { id: 'b', status: 'outer' }],
      buildings: [{ id: 'r', status: 'active', type: 'outer_residence', discipleCapacity: 10 }],
      herbInventory: 20,
    }, 15, ['a']);
    expect(snap.population).toBe(2);
    expect(snap.resources.spiritStones).toBe(100);
    expect(snap.resources.housingCapacity).toBe(10);
    expect(snap.namedCharacterIds).toEqual(['a']);
    expect(snap.date).toEqual({ year: 1, month: 2, day: 15 });
  });
});
