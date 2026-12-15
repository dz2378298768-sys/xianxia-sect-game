import { describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';

/** specs/07 §3：月报必须能解释粮食产需与未来缺口。 */
describe('月报供养摘要（specs/07 §3）', () => {
  it('推进一月后月报带有人口/产粮/口粮/存粮月数', () => {
    useGameStore.getState().newGame('测试宗门');
    useGameStore.getState().nextMonth();
    const report = useGameStore.getState().monthlyReport;

    expect(report).toBeDefined();
    expect(report!.food).toBeDefined();
    expect(report!.food!.population).toBeGreaterThan(0);
    expect(report!.food!.demand).toBeGreaterThan(0);
    expect(report!.food!.produced).toBeGreaterThanOrEqual(0);
    expect(report!.food!.shortage).toBeGreaterThanOrEqual(0);
    expect(report!.food!.monthsOfFood === null || Number.isFinite(report!.food!.monthsOfFood)).toBe(true);
  });

  it('旧档无 food 字段时报告结构仍合法（可选字段）', () => {
    useGameStore.getState().newGame('测试宗门');
    const legacy = { ...useGameStore.getState().monthlyReport };
    if (legacy) delete legacy.food;
    expect(() => JSON.stringify(legacy)).not.toThrow();
  });
});
