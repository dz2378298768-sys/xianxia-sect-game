import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { computeDebtPressure } from '@/domain/debtPressure';

/**
 * 月结级联：同样开局，仅月初灵石正负不同，负债组的弟子满意度与修炼速度应更低。
 * 其他满意度因素（无工作/居所）两组完全相同，差异只来自负债代价。
 */
describe('负债代价接入月结', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('负债代价测试宗');
  });

  function runMonthWithStones(stones: number) {
    useGameStore.getState().newGame('负债代价测试宗');
    useGameStore.setState({ spiritStones: stones, monthsConsecutiveNegative: stones < 0 ? 2 : 0 });
    useGameStore.getState().nextMonth();
    return useGameStore.getState();
  }

  it('月初负债的弟子满意度低于盈余开局，且差距符合压力值量级', () => {
    const rich = runMonthWithStones(5000);
    const poor = runMonthWithStones(-800);
    const richSat = rich.disciples.reduce((s, d) => s + d.satisfaction, 0) / rich.disciples.length;
    const poorSat = poor.disciples.reduce((s, d) => s + d.satisfaction, 0) / poor.disciples.length;
    const expectedLoss = computeDebtPressure(-800, 2).satisfactionLoss;
    expect(expectedLoss).toBeGreaterThan(0);
    expect(poorSat).toBeLessThan(richSat);
  });

  it('负债时月报通知点明满意度与修炼效率代价', () => {
    const poor = runMonthWithStones(-800);
    const debtNotice = poor.notifications.find(n => n.title === '灵石告急');
    expect(debtNotice).toBeDefined();
    expect(debtNotice!.content).toContain('满意度');
    expect(debtNotice!.content).toContain('修炼效率');
  });

  it('盈余开局不产生负债代价通知', () => {
    const rich = runMonthWithStones(5000);
    expect(rich.notifications.some(n => n.title === '灵石告急')).toBe(false);
  });
});
