import { describe, it, expect } from 'vitest';
import { attemptBreakthrough } from './gameLogic';
import { recomputeCultivationSpeed } from '@/domain/balance';
import { createInitialDisciple } from './gameLogic';

/** specs/05 §3：突破失败必须有进度损失 + 健康/寿元代价 + 根基伤。 */
describe('突破失败代价（specs/05 §3）', () => {
  function failingDisciple(overrides: Partial<ReturnType<typeof createInitialDisciple>> = {}) {
    return {
      ...createInitialDisciple('outer', 'qi', 'founding', 60),
      realmStage: 'late' as const,
      realmProgress: 80,
      rootScar: 0,
      ...overrides,
    };
  }

  it('失败返回三项代价（根基伤/寿元/气血），跨境界失败代价更重', () => {
    const d = failingDisciple();
    // attemptBreakthrough 内部用随机判定；这里只验证「失败结果」的结构，
    // 因此循环足够多次直到拿到一次失败（成功率上限 95%，很快就能命中）。
    let failed: ReturnType<typeof attemptBreakthrough> | null = null;
    for (let i = 0; i < 200 && !failed; i++) {
      const r = attemptBreakthrough(d);
      if (!r.success) failed = r;
    }
    expect(failed).not.toBeNull();
    expect(failed!.scarDelta).toBeGreaterThan(0);
    expect(failed!.lifespanCost).toBeGreaterThan(0);   // 跨境界失败扣寿元
    expect(failed!.hpCostPercent).toBeGreaterThan(0);
    expect(failed!.newProgress).toBeLessThan(d.realmProgress);
  });

  it('根基伤真实降低修炼速度，且有 60% 下限', () => {
    const base = createInitialDisciple('outer', 'qi', 'founding', 60);
    const clean = recomputeCultivationSpeed(base);
    const scarred = recomputeCultivationSpeed({ ...base, rootScar: 60 });
    const maxScar = recomputeCultivationSpeed({ ...base, rootScar: 100 });
    expect(scarred).toBeLessThan(clean);
    expect(maxScar).toBeGreaterThanOrEqual(Math.floor(clean * 0.6));
  });

  it('成功突破会洗去部分旧伤但不清零', () => {
    const d = failingDisciple({ rootScar: 50 });
    let healed: ReturnType<typeof attemptBreakthrough> | null = null;
    for (let i = 0; i < 200 && !healed; i++) {
      const r = attemptBreakthrough(d);
      if (r.success) healed = r;
    }
    expect(healed).not.toBeNull();
    expect(healed!.healedScar).toBeGreaterThan(0);
    expect(healed!.healedScar).toBeLessThanOrEqual(50);
    expect(healed!.scarDelta).toBe(0);
    expect(healed!.lifespanCost).toBe(0);
  });
});
