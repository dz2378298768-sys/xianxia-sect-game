import { describe, it, expect } from 'vitest';
import { useGameStore } from './gameStore';
import {
  OPENING_SUBSIDY_MONTHS,
  OPENING_SUBSIDY_TOTAL,
  computeGovernanceIncome,
  openingSubsidyAmount,
  openingSubsidyMonthsLeft,
  openingSubsidyPhase,
} from '@/domain/balance';

describe('开山贺仪（开局经济缓冲）', () => {
  it('档位表：前 6 月 50、后 6 月 25、第 13 月起为 0', () => {
    for (let m = 1; m <= 6; m++) expect(openingSubsidyAmount(1, m)).toBe(50);
    for (let m = 7; m <= 12; m++) expect(openingSubsidyAmount(1, m)).toBe(25);
    expect(openingSubsidyAmount(1, 13)).toBe(0);
    expect(openingSubsidyAmount(2, 1)).toBe(0);
    expect(openingSubsidyAmount(0, 1)).toBe(0);
    expect(OPENING_SUBSIDY_MONTHS).toBe(12);
    expect(OPENING_SUBSIDY_TOTAL).toBe(450);
    expect(openingSubsidyMonthsLeft(1, 1)).toBe(12);
    expect(openingSubsidyMonthsLeft(1, 7)).toBe(6);
    expect(openingSubsidyMonthsLeft(1, 12)).toBe(1);
    expect(openingSubsidyMonthsLeft(2, 1)).toBe(0);
    expect(openingSubsidyPhase(1, 1)).toBe('full');
    expect(openingSubsidyPhase(1, 7)).toBe('half');
    expect(openingSubsidyPhase(2, 1)).toBe('ended');
  });

  it('治理收益口径：内门 6 / 核心 12 / 长老 30', () => {
    expect(computeGovernanceIncome([
      { status: 'mortal' }, { status: 'servant' }, { status: 'outer' },
      { status: 'inner' }, { status: 'core' }, { status: 'elder' },
    ])).toBe(6 + 12 + 30);
  });

  it('新局首月月结计入「开山贺仪」且不再开局即亏空', () => {
    useGameStore.getState().newGame('贺仪测试宗');
    const before = useGameStore.getState();
    before.nextMonth();
    const after = useGameStore.getState();
    const report = after.monthlyReport!;
    const incomeRows = report.spiritStoneIncome;
    const expenseRows = report.spiritStoneExpense;

    expect(incomeRows.find(r => r.source === '开山贺仪')?.amount).toBe(50);
    const income = incomeRows.reduce((sum, e) => sum + e.amount, 0);
    const expense = expenseRows.reduce((sum, e) => sum + e.amount, 0);
    // 月报明细自洽：净变化 = 收入 - 支出 = 余额真实变化
    expect(income - expense).toBeCloseTo(after.spiritStones - before.spiritStones, 5);
    expect(after.spiritStones - before.spiritStones).toBeGreaterThanOrEqual(0);
    // 历史月净与月报一致（顶栏 / 月报 / 余额不再三套口径）
    const lastHistory = after.spiritStoneHistory[after.spiritStoneHistory.length - 1];
    expect(lastHistory.netIncome).toBeCloseTo(after.spiritStones - before.spiritStones, 5);
    // 首月不再触发「入不敷出」，而是收到「开山贺仪」说明
    expect(after.notifications.some(n => n.title === '入不敷出')).toBe(false);
    expect(after.notifications.some(n => n.title === '开山贺仪')).toBe(true);
    expect(after.monthsConsecutiveNegative).toBe(0);
  });

  it('12 个月拨付完毕（6×50 + 6×25 = 450），第 13 个月起停止并给出阶段提示', () => {
    useGameStore.getState().newGame('贺仪全期宗');
    const paid: number[] = [];
    for (let i = 1; i <= 13; i++) {
      useGameStore.getState().nextMonth();
      const st = useGameStore.getState();
      const row = st.monthlyReport!.spiritStoneIncome.find(r => r.source === '开山贺仪');
      paid.push(row?.amount ?? 0);
      if (i === 1) expect(st.notifications.some(n => n.title === '开山贺仪')).toBe(true);
      if (i === 6) expect(st.notifications.some(n => n.title === '开山贺仪减半')).toBe(true);
      if (i === 11) expect(st.notifications.some(n => n.title === '开山贺仪将尽')).toBe(true);
      if (i === 12) expect(st.notifications.some(n => n.title === '开山贺仪礼成')).toBe(true);
    }
    expect(paid).toEqual([50, 50, 50, 50, 50, 50, 25, 25, 25, 25, 25, 25, 0]);
    expect(paid.reduce((sum, n) => sum + n, 0)).toBe(OPENING_SUBSIDY_TOTAL);
  });
});
