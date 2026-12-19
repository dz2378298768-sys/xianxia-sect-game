import { describe, it, expect } from 'vitest';
import { groupTrialHistory } from './trialHistory';
import type { Trial, TrialStatus, TrialDifficulty } from '@/types/game';

function mkTrial(name: string, status: TrialStatus, year: number, month: number, difficulty: TrialDifficulty = 'normal'): Trial {
  return {
    id: `${name}-${status}-${year}-${month}-${difficulty}`,
    type: 'town',
    name,
    description: '测试试炼',
    difficulty,
    requiredPower: 50,
    durationMonths: 1,
    rewards: { description: '奖励' },
    riskRate: 0.1,
    injuryRate: 0.05,
    status,
    assignedDiscipleId: null,
    startYear: year,
    startMonth: month,
    progress: 100,
    generatedYear: year,
  };
}

describe('groupTrialHistory 历史试炼归并', () => {
  it('同名同难度按成功/失败分别计数，合并为一条', () => {
    const groups = groupTrialHistory([
      mkTrial('碧水镇除患', 'completed', 1, 6),
      mkTrial('碧水镇除患', 'completed', 2, 6),
      mkTrial('碧水镇除患', 'failed', 3, 6),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ name: '碧水镇除患', difficulty: 'normal', completed: 2, failed: 1 });
  });

  it('最近一次年月取最大值', () => {
    const groups = groupTrialHistory([
      mkTrial('归元镇布防', 'completed', 1, 3),
      mkTrial('归元镇布防', 'completed', 3, 11),
      mkTrial('归元镇布防', 'completed', 2, 9),
    ]);
    expect(groups[0]).toMatchObject({ latestYear: 3, latestMonth: 11 });
  });

  it('同名不同难度不合并', () => {
    const groups = groupTrialHistory([
      mkTrial('上古遗迹探险', 'completed', 1, 6, 'normal'),
      mkTrial('上古遗迹探险', 'completed', 2, 6, 'hard'),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.map(g => g.difficulty).sort()).toEqual(['hard', 'normal']);
  });

  it('可接取 / 进行中的试炼不纳入历史归并', () => {
    const groups = groupTrialHistory([
      mkTrial('碧水镇除患', 'available', 1, 6),
      mkTrial('碧水镇除患', 'in_progress', 1, 6),
      mkTrial('碧水镇除患', 'failed', 1, 6),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ completed: 0, failed: 1 });
  });

  it('按最近年月倒序排列', () => {
    const groups = groupTrialHistory([
      mkTrial('旧任务', 'completed', 1, 6),
      mkTrial('新任务', 'completed', 5, 6),
    ]);
    expect(groups.map(g => g.name)).toEqual(['新任务', '旧任务']);
  });

  it('空输入返回空数组', () => {
    expect(groupTrialHistory([])).toEqual([]);
  });
});
