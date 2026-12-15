import type { GameDate } from '@/domain/reform/types';

/** 契约条款：每个条款都有可执行的收益或义务。 */
export interface TreatyTerm {
  id: string;
  /** 条款类型决定它影响哪个真实系统。 */
  kind: 'supply' | 'protection' | 'intel' | 'tribute' | 'access' | 'non_aggression';
  /** 本宗提供的义务描述。 */
  obligation: string;
  /** 对方提供的收益描述。 */
  benefit: string;
  /** 资源型条款：每月流入/流出的资源。 */
  resourceEffect?: { resourceId: string; amount: number };
  /** 型条款对安全/探索的影响。 */
  securityEffect?: number;
  explorationEffect?: number;
}

export type TreatyBreachState = 'valid' | 'strained' | 'breached' | 'expired';

/** 外交契约：期限、义务、收益、违约与续签状态。 */
export interface Treaty {
  id: string;
  parties: [string, string];
  terms: TreatyTerm[];
  startDate: GameDate;
  endDate?: GameDate;
  breachState: TreatyBreachState;
  /** 已履约月数，用于续签谈判。 */
  fulfilledMonths: number;
  /** 上次履约结果说明。 */
  lastFulfillmentNote?: string;
}

/** 契约提案：谈判入口产物，签署后成为 Treaty。 */
export interface TreatyProposal {
  id: string;
  powerId: string;
  regionId?: string;
  terms: TreatyTerm[];
  /** 提案要求的签约代价（一次性）。 */
  upfrontCost: { resourceId: string; amount: number }[];
  /** 期限（月），undefined 为长期。 */
  durationMonths?: number;
  rationale: string;
}

/** 单次履约结果，写入账本并可解释。 */
export interface TreatyFulfillment {
  treatyId: string;
  date: GameDate;
  state: TreatyBreachState;
  effects: { resourceId?: string; amount?: number; security?: number; exploration?: number }[];
  note: string;
}

export function createEmptyTreatyState(): { treaties: Treaty[] } {
  return { treaties: [] };
}

/** 判断契约在给定日期是否仍有效。 */
export function treatyActive(treaty: Treaty, date: GameDate): boolean {
  if (treaty.breachState === 'breached' || treaty.breachState === 'expired') return false;
  if (!treaty.endDate) return true;
  return !dateAfter(date, treaty.endDate);
}

function dateAfter(a: GameDate, b: GameDate): boolean {
  return a.year > b.year || (a.year === b.year && a.month > b.month);
}

/** 读档兜底契约。违规契约会被丢弃，避免损坏状态污染月结。 */
export function normalizeTreaties(value: unknown): Treaty[] {
  if (!Array.isArray(value)) return [];
  return value.filter((t): t is Treaty => {
    if (!t || typeof t !== 'object') return false;
    const x = t as Partial<Treaty>;
    return typeof x.id === 'string' && Array.isArray(x.terms) && !!x.startDate && Array.isArray(x.parties);
  });
}
