import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useGameStore } from './gameStore';
import { getSectDebtLimit } from '@/utils/gameLogic';
import type { ChainEvent, PendingChainEvent, Trial } from '@/types/game';

const chainEvent = (id: string, spiritStoneChange: number): ChainEvent => ({
  id,
  triggerEventId: 'ledger-test',
  triggerChoice: '测试',
  delayMonths: 0,
  title: `守恒测试-${id}`,
  description: '账本守恒测试注入',
  type: spiritStoneChange >= 0 ? 'auspicious' : 'disaster',
  effects: { spiritStoneChange, notificationText: id },
});

const chainDue = (id: string, spiritStoneChange: number, scheduledMonth: number): PendingChainEvent => ({
  chainId: id,
  scheduledMonth,
  event: chainEvent(id, spiritStoneChange),
});

describe('月结账本单一入账与逐月守恒（契约 2 正向防线）', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('连续 6 个月注入订单 + 试炼 + 正负连锁事件，余额变动 === 月报净额 === 历史净额，且连续赤字计数同源', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.37);
    useGameStore.getState().newGame('账本守恒宗');
    useGameStore.setState({ year: 2, month: 1, pendingEvents: [], activeCalamity: null, calamityWarnings: [] });

    for (let step = 0; step < 6; step++) {
      const before = useGameStore.getState();
      const activeB = before.buildings.find(b => b.status === 'active')!;
      const worker = before.disciples.find(d => d.status !== 'mortal')!;
      const chainDelta = step % 2 === 0 ? -180 : 240;
      const trial: Trial = {
        id: `lc-trial-${step}`,
        type: 'monster',
        name: `守恒试炼${step}`,
        description: '',
        difficulty: 'easy',
        requiredPower: 1,
        durationMonths: 1,
        rewards: { spiritStones: 73 + step, description: '' },
        riskRate: 0,
        injuryRate: 0,
        status: 'in_progress',
        assignedDiscipleId: worker.id,
        startYear: before.year,
        startMonth: before.month,
        progress: 0,
        generatedYear: before.year,
      };

      useGameStore.setState({
        productionOrders: [{
          id: `lc-order-${step}`,
          title: `守恒订单${step}`,
          description: '',
          buildingType: activeB.type,
          requiredUnits: 1,
          progress: 1,
          materials: {},
          rewardSpiritStones: 321 + step * 11,
          rewardReputation: 0,
          offeredAt: { year: before.year, month: before.month },
          deadline: { year: before.year + 1, month: before.month },
          status: 'active',
          buildingId: activeB.id,
          acceptedAt: { year: before.year, month: before.month },
        }],
        trials: [trial, ...before.trials.filter(t => t.status !== 'available')],
        pendingChainEvents: [chainDue(`lc-chain-${step}`, chainDelta, before.year * 12 + before.month + 1)],
        pendingEvents: [],
        activeEventId: null,
      });
      useGameStore.getState().nextMonth();

      const after = useGameStore.getState();
      const rep = after.monthlyReport!;
      const income = rep.spiritStoneIncome.reduce((sum, e) => sum + e.amount, 0);
      const expense = rep.spiritStoneExpense.reduce((sum, e) => sum + e.amount, 0);
      const reportNet = income - expense;
      const balanceDelta = after.spiritStones - before.spiritStones;
      const lastHistory = after.spiritStoneHistory[after.spiritStoneHistory.length - 1];

      expect(rep.spiritStoneIncome.some(e => e.source.startsWith('订单：守恒订单')), '订单收入明细须入账').toBe(true);
      expect(rep.spiritStoneIncome.some(e => e.source.startsWith('试炼：守恒试炼')), '试炼灵石奖励须入收入明细').toBe(true);
      expect(balanceDelta, `第 ${step + 1} 月余额变动 ${balanceDelta} 应等于月报净额 ${reportNet}`).toBe(reportNet);
      expect(lastHistory.netIncome).toBe(reportNet);
      expect(lastHistory.spiritStones).toBe(after.spiritStones);
      expect(after.monthsConsecutiveNegative).toBe(reportNet < 0 ? before.monthsConsecutiveNegative + 1 : 0);
    }
  });

  it('月报数组为独立快照：后续月份流水不会改写 reportHistory 与季报聚合', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.41);
    useGameStore.getState().newGame('快照守恒宗');
    useGameStore.setState({ year: 2, month: 2, pendingEvents: [], activeCalamity: null, calamityWarnings: [] });

    const snapshots: { label: string; income: number; expense: number }[] = [];
    for (let m = 0; m < 4; m++) {
      const before = useGameStore.getState();
      const activeB = before.buildings.find(b => b.status === 'active')!;
      useGameStore.setState({
        productionOrders: [{
          id: `snap-order-${m}`, title: `快照订单${m}`, description: '',
          buildingType: activeB.type, requiredUnits: 1, progress: 1, materials: {},
          rewardSpiritStones: 555 + m * 100, rewardReputation: 0,
          offeredAt: { year: before.year, month: before.month },
          deadline: { year: before.year + 1, month: before.month },
          status: 'active', buildingId: activeB.id, acceptedAt: { year: before.year, month: before.month },
        }],
        pendingEvents: [],
      });
      useGameStore.getState().nextMonth();
      const rep = useGameStore.getState().monthlyReport!;
      expect(rep.spiritStoneIncome).toEqual(useGameStore.getState().reportHistory.at(-1)!.spiritStoneIncome);
      snapshots.push({
        label: `${rep.date.year}-${rep.date.month}`,
        income: rep.spiritStoneIncome.reduce((s, e) => s + e.amount, 0),
        expense: rep.spiritStoneExpense.reduce((s, e) => s + e.amount, 0),
      });
    }

    const end = useGameStore.getState();
    const historyTail = end.reportHistory.slice(-4);
    expect(historyTail.map(r => `${r.date.year}-${r.date.month}`)).toEqual(snapshots.map(s => s.label));
    for (let i = 0; i < 4; i++) {
      const inc = historyTail[i].spiritStoneIncome.reduce((s, e) => s + e.amount, 0);
      const exp = historyTail[i].spiritStoneExpense.reduce((s, e) => s + e.amount, 0);
      expect(inc).toBe(snapshots[i].income);
      expect(exp).toBe(snapshots[i].expense);
      if (i > 0) expect(historyTail[i].spiritStoneIncome).not.toBe(historyTail[i - 1].spiritStoneIncome);
    }
    // 最后一个月为季末（2月起跑4个月：3、4、5月... 直接取当前季末是否命中来校验 buildPeriodicReport 与 history 同源）
    if (end.quarterlyReport) {
      expect(end.quarterlyReport.totalIncome).toBe(
        end.quarterlyReport.months.reduce((n, r) => n + r.spiritStoneIncome.reduce((s, e) => s + e.amount, 0), 0),
      );
    }
  });

  it('破产判定与 monthsConsecutiveNegative 同口径：第 6 个赤字月一次性判死，不提前也不滞后', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    useGameStore.getState().newGame('破产口径宗');
    const start = useGameStore.getState();
    const debtLimit = getSectDebtLimit(start.sectLevel);
    useGameStore.setState({
      year: 2,
      month: 1,
      spiritStones: -debtLimit - 100,
      monthsConsecutiveNegative: 0,
      pendingEvents: [],
      activeCalamity: null,
      calamityWarnings: [],
    });

    for (let i = 1; i <= 6; i++) {
      const cur = useGameStore.getState();
      useGameStore.setState({
        pendingChainEvents: [chainDue(`bk-${i}`, -5000, cur.year * 12 + cur.month + 1)],
        pendingEvents: [],
      });
      useGameStore.getState().nextMonth();
      const after = useGameStore.getState();
      expect(after.monthsConsecutiveNegative).toBe(i);
      expect(after.sectCollapsed).toBe(i >= 6);
      expect(after.monthlyReport!.spiritStoneExpense.reduce((s, e) => s + e.amount, 0)).toBeGreaterThan(0);
    }
  });

  it('源码守卫：月结内不再直改局部 spiritStones 加减订单/叛逃/契约，破产判定只跑一次', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/store/gameStore.ts'), 'utf8');
    expect(src).not.toContain('spiritStones += order.rewardSpiritStones');
    expect(src).not.toContain('spiritStones -= depResult.stoneLossFromDefection');
    expect(src).not.toContain('spiritStones += totalSpiritStoneIncome - totalMaintenance');
    const nextMonthStart = src.indexOf('nextMonth: () => {');
    const nextMonthEnd = src.indexOf('acknowledgeUnsupportedSave:', nextMonthStart);
    const body = src.slice(nextMonthStart, nextMonthEnd > 0 ? nextMonthEnd : undefined);
    expect(body.split('checkSectCollapse(').length - 1).toBe(1);
  });
});
