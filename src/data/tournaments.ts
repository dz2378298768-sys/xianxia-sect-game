/**
 * 大比频率间隔与举办月份表。
 * 第三册契约：数值表属于 L1 配置，住 src/data/；src/types 只留类型与名称映射。
 */
import type { TournamentFrequency } from '@/types/tournament';

export const TournamentFrequencyIntervals: Record<TournamentFrequency, number> = {
  yearly: 1,
  every5years: 5,
  every10years: 10,
};

/** 自动举办月份：三种频率错开，避免同月连办数场 */
export const TournamentFrequencyMonths: Record<TournamentFrequency, number> = {
  yearly: 1,
  every5years: 7,
  every10years: 10,
};
