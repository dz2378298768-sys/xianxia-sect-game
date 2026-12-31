import { getAbsMonth } from '@/types/event';

/**
 * 事件标记（eventFlags）注册表 —— 状态里写入的每个标记都必须在这里声明「活多久、做什么」。
 *
 * 状态里的 `eventFlags[flag]` 记录写入那一刻的绝对月份（`getAbsMonth(year, month)`，与事件冷却同一时间轴）。
 * 判定是否仍在生效期统一走 `isEventFlagActive` / `eventFlagRemainingMonths`，
 * 不允许各消费方各自比较年月（登记守卫见 dataContract.test.ts）。
 */
export const EVENT_FLAG_DURATIONS: Record<string, number> = {
  /** O04 飞升前兆·举宗护法：全宗气运为之一振，24 个月内通天塔渡劫胜率 +15% */
  ascension_buff: 24,
};

/** 飞升护法气运：通天塔挑战（渡劫）胜率加成（绝对值，直接加在基础胜率上） */
export const ASCENSION_BUFF_WIN_RATE_BONUS = 0.15;

/** 标记剩余生效月数（写入当月算第 1 个月；未写入、已过期或未注册均返回 0） */
export function eventFlagRemainingMonths(
  flags: Record<string, number> | undefined,
  flag: string,
  year: number,
  month: number,
): number {
  const since = flags?.[flag];
  const duration = EVENT_FLAG_DURATIONS[flag];
  if (since === undefined || !duration) return 0;
  const elapsed = getAbsMonth(year, month) - since;
  if (elapsed < 0) return 0;
  return Math.max(0, duration - elapsed);
}

/** 标记在给定日期是否仍生效 */
export function isEventFlagActive(
  flags: Record<string, number> | undefined,
  flag: string,
  year: number,
  month: number,
): boolean {
  return eventFlagRemainingMonths(flags, flag, year, month) > 0;
}
