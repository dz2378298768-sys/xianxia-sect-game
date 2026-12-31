import { describe, it, expect } from 'vitest';
import { createEmptyPoliticalState, grantAuthorization } from './legislation';
import { settleLevyFromStock, applyLevyProgress, buildLevyItems, LEVY_RESOURCES } from './tribute';
import type { PoliticalState, PrivateTributeClause } from '@/types/politics';
import type { GameDate } from '@/domain/reform/types';

const d = (month = 1): GameDate => ({ year: 1, month });

/** 造一份「按需征集灵草」的政治状态：quota 份，price 份折 1 贡献点。 */
function withLevy(
  quota: number,
  price: number,
  overrides: Partial<PrivateTributeClause> = {},
  political: PoliticalState = createEmptyPoliticalState(d()),
): PoliticalState {
  const decrees = political.decrees.map(decree => {
    if (decree.kind !== 'private_tribute') return decree;
    return {
      ...decree,
      clause: {
        kind: 'private_tribute' as const,
        mode: 'on_demand' as const,
        items: [{ resourceId: 'herbs' as const, pricePerContribution: price, quota, collected: 0 }],
        ...overrides,
      },
    };
  });
  return { ...political, decrees };
}

describe('征调 · 以公库为唯一事实源', () => {
  it('默认劳役取功不抽任何物资', () => {
    const result = settleLevyFromStock({
      date: d(), political: createEmptyPoliticalState(d()),
      stock: { herbs: 100 }, discipleIds: ['a', 'b'],
    });
    expect(result.ok).toBe(false);
    expect(result.stock.herbs).toBe(100);
    expect(result.issued).toBe(0);
  });

  it('按需征集：收满配额，按报价折贡献点，库存同步减少', () => {
    const political = withLevy(20, 2);
    const result = settleLevyFromStock({
      date: d(), political, stock: { herbs: 30 }, discipleIds: ['a', 'b', 'c'],
    });
    expect(result.ok).toBe(true);
    expect(result.collected[0]).toEqual({ resourceId: 'herbs', amount: 20, contribution: 10 });
    expect(result.stock.herbs).toBe(10);
    // 贡献点合计等于发行量，且按人分配不丢点
    const granted = Object.values(result.grants).reduce((sum, n) => sum + n, 0);
    expect(granted).toBe(10);
    expect(result.issued).toBe(10);
  });

  it('收满后不再征集，库存不动', () => {
    const political = withLevy(20, 2);
    const first = settleLevyFromStock({ date: d(1), political, stock: { herbs: 30 }, discipleIds: ['a'] });
    const progressed = applyLevyProgress({ ...political, authorizations: first.authorizations }, first.offers);
    const second = settleLevyFromStock({ date: d(2), political: progressed, stock: { herbs: 30 }, discipleIds: ['a'] });
    expect(second.ok).toBe(false);
    expect(second.stock.herbs).toBe(30);
    expect(second.issued).toBe(0);
  });

  it('库存不够就只收现有的，不产生负数', () => {
    const result = settleLevyFromStock({
      date: d(), political: withLevy(20, 2), stock: { herbs: 5 }, discipleIds: ['a'],
    });
    expect(result.collected[0].amount).toBe(4); // 5 份里只有 4 份够折 2 点
    expect(result.stock.herbs).toBe(1);
    expect(result.issued).toBe(2);
  });

  it('开库纳资受发行上限约束，超额部分留在库里', () => {
    const base = withLevy(100, 2, { mode: 'open_treasury', issuanceCap: 3 });
    const auth = grantAuthorization({
      sourceDecreeId: 'decree:private_tribute:default', situation: '药荒',
      resourceIds: ['herbs'], expiresAt: d(12), quota: 100,
    });
    const political: PoliticalState = { ...base, authorizations: [auth] };
    const result = settleLevyFromStock({
      date: d(), political, stock: { herbs: 100 }, discipleIds: ['a'],
    });
    expect(result.issued).toBeLessThanOrEqual(3);
    expect(result.stock.herbs).toBeGreaterThanOrEqual(94);
  });

  it('征集期限已过则停止接受', () => {
    const political = withLevy(20, 2, { deadline: d(1) });
    const result = settleLevyFromStock({
      date: d(3), political, stock: { herbs: 30 }, discipleIds: ['a'],
    });
    expect(result.ok).toBe(false);
    expect(result.stock.herbs).toBe(30);
  });

  it('进度回写后政治面板能读到「已收/额度」', () => {
    const political = withLevy(20, 2);
    const result = settleLevyFromStock({ date: d(), political, stock: { herbs: 30 }, discipleIds: ['a'] });
    const next = applyLevyProgress(political, result.offers);
    const clause = next.decrees.find(x => x.kind === 'private_tribute')!.clause as PrivateTributeClause;
    expect(clause.items[0].collected).toBe(20);
  });
});

describe('征调 · 月结端到端', () => {
  it('月结真的收物发贡献，并把进度写回法令', async () => {
    const { useGameStore } = await import('@/store/gameStore');
    useGameStore.getState().newGame('征调宗');
    useGameStore.setState({ herbInventory: 50 });
    const base = useGameStore.getState().politicalState;
    const decrees = base.decrees.map(decree => (decree.kind === 'private_tribute'
      ? {
        ...decree,
        clause: {
          kind: 'private_tribute' as const,
          mode: 'on_demand' as const,
          items: [{ resourceId: 'herbs' as const, pricePerContribution: 2, quota: 20, collected: 0 }],
        },
      }
      : decree));
    useGameStore.setState({ politicalState: { ...base, decrees } });

    const contributionBefore = useGameStore.getState().disciples
      .reduce((sum, disciple) => sum + (disciple.contributionPoints ?? 0), 0);
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();

    const entries = after.sectLedger.currentMonth?.entries ?? [];
    expect(entries.some(entry => entry.reason.includes('征调灵草'))).toBe(true);

    const clause = after.politicalState.decrees
      .find(decree => decree.kind === 'private_tribute')!.clause as PrivateTributeClause;
    expect(clause.items[0].collected).toBeGreaterThan(0);

    const contributionAfter = after.disciples
      .reduce((sum, disciple) => sum + (disciple.contributionPoints ?? 0), 0);
    expect(contributionAfter).toBeGreaterThan(contributionBefore);
  });
});

describe('buildLevyItems：面板品类事实源与条款规整', () => {
  it('可征品类恰为公库真实入库的三种，杜绝空选项', () => {
    expect(LEVY_RESOURCES.map(r => r.resourceId).sort()).toEqual(['herbs', 'iron', 'paper']);
  });

  it('保留合法品类并按输入顺序输出', () => {
    const items = buildLevyItems([
      { resourceId: 'herbs', pricePerContribution: 2, quota: 60 },
      { resourceId: 'iron', pricePerContribution: 3, quota: 20 },
    ]);
    expect(items).toHaveLength(2);
    expect(items.map(i => i.resourceId)).toEqual(['herbs', 'iron']);
    expect(items.every(i => i.collected === 0)).toBe(true);
  });

  it('过滤非法品类与重复品类（重复仅保留首条）', () => {
    const items = buildLevyItems([
      { resourceId: 'herbs', pricePerContribution: 2, quota: 60 },
      { resourceId: 'herbs', pricePerContribution: 9, quota: 99 },
      { resourceId: 'spiritStones', pricePerContribution: 1, quota: 100 },
      { resourceId: 'paper', pricePerContribution: 2, quota: 10 },
    ]);
    expect(items.map(i => i.resourceId)).toEqual(['herbs', 'paper']);
    expect(items[0].pricePerContribution).toBe(2);
  });

  it('过滤非正配额，并对报价/配额做下限保护', () => {
    const items = buildLevyItems([
      { resourceId: 'herbs', pricePerContribution: 0, quota: 60 },
      { resourceId: 'iron', pricePerContribution: 2, quota: 0 },
      { resourceId: 'paper', pricePerContribution: Number.NaN, quota: -5 },
    ]);
    // iron 配额 0 与 paper 配额负 → 被过滤；herbs 报价 0 → 抬到下限。
    expect(items).toHaveLength(1);
    expect(items[0].resourceId).toBe('herbs');
    expect(items[0].pricePerContribution).toBeGreaterThan(0);
  });

  it('空草稿返回空数组，面板据此禁止提交', () => {
    expect(buildLevyItems([])).toEqual([]);
    expect(buildLevyItems([{ resourceId: 'herbs', pricePerContribution: 2, quota: 0 }])).toEqual([]);
  });
});
