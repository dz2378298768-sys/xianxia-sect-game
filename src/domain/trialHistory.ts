import type { Trial, TrialDifficulty } from '@/types/game';

/** 历史试炼的归并条目：同名同难度的历年任务合并为一条。 */
export interface TrialHistoryGroup {
  name: string;
  difficulty: TrialDifficulty;
  completed: number;
  failed: number;
  latestYear: number;
  latestMonth: number;
}

/**
 * 把已完成/失败的历年试炼按「名称 + 难度」归并，避免同名任务逐年重复堆满界面。
 * 每条记录统计成功/失败次数与最近一次发生的年月，按最近时间倒序。
 */
export function groupTrialHistory(trials: Trial[]): TrialHistoryGroup[] {
  const groups: Record<string, TrialHistoryGroup> = {};
  for (const t of trials) {
    if (t.status !== 'completed' && t.status !== 'failed') continue;
    const key = `${t.name}|${t.difficulty}`;
    const g: TrialHistoryGroup = groups[key] ?? {
      name: t.name,
      difficulty: t.difficulty,
      completed: 0,
      failed: 0,
      latestYear: 0,
      latestMonth: 0,
    };
    if (t.status === 'completed') g.completed += 1;
    else g.failed += 1;
    if (t.generatedYear > g.latestYear || (t.generatedYear === g.latestYear && t.startMonth > g.latestMonth)) {
      g.latestYear = t.generatedYear;
      g.latestMonth = t.startMonth;
    }
    groups[key] = g;
  }
  return Object.values(groups).sort((a, b) => (b.latestYear - a.latestYear) || (b.latestMonth - a.latestMonth));
}
