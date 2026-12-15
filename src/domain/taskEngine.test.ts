import { describe, it, expect } from 'vitest';
import { TASKS, TASK_MAP, MONTHLY_TASK_POOL } from '@/data/tasks';
import {
  canClaimTask, getTaskProgress, isTaskUnlocked, selectMonthlyTaskIds,
} from '@/domain/taskEngine';
import type { TaskStateView } from '@/types/task';
import { createInitialBuildings, createInitialDisciple } from '@/utils/gameLogic';

function makeState(overrides: Partial<TaskStateView> = {}): TaskStateView {
  return {
    sectLevel: 'founding',
    reputation: 10,
    spiritStones: 500,
    disciples: [createInitialDisciple('servant', 'qi')],
    buildings: createInitialBuildings(),
    otherSects: [],
    treaties: [],
    beastInventory: [],
    gameWon: false,
    taskCounters: {},
    monthlyTaskCounters: {},
    claimedTasks: {},
    monthlyTaskIds: [],
    ...overrides,
  };
}

describe('taskEngine · 进度', () => {
  it('已学成的三项秘籍在弟子离宗后仍算入主线', () => {
    expect(getTaskProgress(TASK_MAP.M13, makeState({ disciples: [], taskCounters: { booksCompleted: 3 } })).completed).toBe(true);
  });

  it('派生指标：弟子数、建筑等级、境界人数', () => {
    const state = makeState();
    const disciples = [
      createInitialDisciple('servant', 'qi'),
      createInitialDisciple('servant', 'qi'),
      createInitialDisciple('servant', 'golden'),
    ];
    state.disciples = disciples;
    expect(getTaskProgress(TASK_MAP.M01, state).current).toBe(3);
    const hall = state.buildings.find(b => b.type === 'servant_hall')!;
    hall.level = 2;
    expect(getTaskProgress(TASK_MAP.M02, state).current).toBe(2);
    expect(getTaskProgress({ ...TASK_MAP.M07, metric: 'discipleRealmCount', params: { realm: 'golden' } }, state).current).toBe(1);
    expect(getTaskProgress(TASK_MAP.M07, state).current).toBe(0);
  });

  it('计数指标读取正确（含境界细分）', () => {
    const state = makeState({ taskCounters: { breakthroughCount: 2, breakthrough_foundation: 1 } });
    expect(getTaskProgress(TASK_MAP.M03, state).current).toBe(1);
    state.taskCounters.pillCraftCount = 3;
    expect(getTaskProgress(TASK_MAP.M06, state).completed).toBe(true);
  });

  it('宗门等级用序号比较', () => {
    const state = makeState({ sectLevel: 'known' });
    expect(getTaskProgress(TASK_MAP.M04, state).completed).toBe(true);
    expect(getTaskProgress(TASK_MAP.M08, state).completed).toBe(false);
  });

  it('月度计数独立读取', () => {
    const state = makeState({ monthlyTaskCounters: { monthlyTrial: 1 } });
    expect(getTaskProgress(TASK_MAP.MT2, state).completed).toBe(true);
  });
});

describe('taskEngine · 领奖校验', () => {
  it('前置任务未完成时不可领奖', () => {
    const state = makeState({ disciples: Array.from({ length: 5 }, () => createInitialDisciple('servant', 'qi')) });
    expect(isTaskUnlocked(TASK_MAP.M02, state)).toBe(false);
    expect(canClaimTask(TASK_MAP.M02, state)).toMatchObject({ ok: false });
  });

  it('未达标不可领奖', () => {
    const state = makeState();
    expect(canClaimTask(TASK_MAP.M01, state).ok).toBe(false);
  });

  it('达标且未领取可领奖，重复领取失败', () => {
    const state = makeState({
      disciples: Array.from({ length: 5 }, () => createInitialDisciple('servant', 'qi')),
    });
    expect(canClaimTask(TASK_MAP.M01, state).ok).toBe(true);
    state.claimedTasks = { M01: { year: 1, month: 1 } };
    expect(canClaimTask(TASK_MAP.M01, state).ok).toBe(false);
  });
});

describe('taskEngine · 月度任务', () => {
  it('从 6 个月度任务中抽取 3 个且不重复', () => {
    const ids = selectMonthlyTaskIds(MONTHLY_TASK_POOL, () => 0.42);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('任务池共 39 个且 ID 唯一', () => {
    expect(TASKS).toHaveLength(39);
    expect(new Set(TASKS.map(t => t.id)).size).toBe(39);
  });
});

describe('taskEngine · 外交契约口径', () => {
  const makeTreaty = (over: Partial<import('@/types/treaty').Treaty> = {}): import('@/types/treaty').Treaty => ({
    id: 't1', parties: ['sect', 'martial'], terms: [{ id: 'supply', kind: 'supply', obligation: 'x', benefit: 'y' }],
    startDate: { year: 1, month: 1 }, breachState: 'valid', fulfilledMonths: 0, ...over,
  });

  it('主线 M11 靠任意有效契约达成，不再依赖永不更新的 otherSects.diplomaticStatus', () => {
    expect(getTaskProgress(TASK_MAP.M11, makeState()).completed).toBe(false);
    const withTreaty = makeState({ treaties: [makeTreaty()] });
    expect(getTaskProgress(TASK_MAP.M11, withTreaty).completed).toBe(true);
  });

  it('同盟 S09 只认 protection 条款；附庸认纳贡（流入我方）的 tribute 条款', () => {
    const supplyOnly = makeState({ treaties: [makeTreaty()] });
    expect(getTaskProgress(TASK_MAP.S09, supplyOnly).completed).toBe(false);
    expect(getTaskProgress(TASK_MAP.M11, supplyOnly).completed).toBe(true);

    const alliance = makeState({ treaties: [makeTreaty({ terms: [{ id: 'p', kind: 'protection', obligation: 'a', benefit: 'b' }] })] });
    expect(getTaskProgress(TASK_MAP.S09, alliance).completed).toBe(true);
  });

  it('成就 A04 目标 3 份契约，与外部势力总数一致，可达', () => {
    const three = makeState({ treaties: [
      makeTreaty({ id: 'a' }), makeTreaty({ id: 'b' }), makeTreaty({ id: 'c' }),
    ] });
    expect(getTaskProgress(TASK_MAP.A04, three).completed).toBe(true);
    expect(TASK_MAP.A04.target).toBeLessThanOrEqual(3);
  });

  it('已过期或破裂的契约不计入', () => {
    const expired = makeState({ treaties: [makeTreaty({ breachState: 'expired' })] });
    expect(getTaskProgress(TASK_MAP.M11, expired).completed).toBe(false);
  });
});
